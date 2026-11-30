import asyncio
import base64
import io
import json
import re
from typing import Any, Dict, List, Optional, Tuple
from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
import httpx
from fastapi import HTTPException, status

from app.core.config import get_settings
from app.security.sanitizer import contains_secret_pattern, sanitize_text

_RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}
_KEY_REDACTION_PATTERNS = (
    re.compile(r"AIza[0-9A-Za-z\-_]{16,}"),
    re.compile(r"sk-[0-9A-Za-z\-_]{12,}"),
    re.compile(r"([?&]key=)[^&\s\"']+"),
    re.compile(r"(Bearer\s+)[A-Za-z0-9\-_\.]+", re.IGNORECASE),
)


def _sanitize_upstream_error(raw: str, max_len: int = 180) -> str:
    text = sanitize_text(raw or "", max_len * 2)
    for pattern in _KEY_REDACTION_PATTERNS:
        if pattern.groups:
            text = pattern.sub(r"\1[REDACTED]", text)
        else:
            text = pattern.sub("[REDACTED]", text)
    return text[:max_len]


def create_gemini_client(api_key: str, timeout_seconds: float) -> genai.Client:
    timeout_ms = int(max(timeout_seconds, 1.0) * 1000)
    return genai.Client(
        api_key=api_key.strip(),
        http_options=genai_types.HttpOptions(timeout=timeout_ms),
    )


def extract_gemini_finish_reason(response: Any) -> str:
    candidates = getattr(response, "candidates", None) or []
    if not candidates:
        return ""
    reason = getattr(candidates[0], "finish_reason", None)
    return str(reason).strip() if reason is not None else ""


def extract_gemini_text_and_usage(response: Any) -> Tuple[str, int, int, int]:
    text = (getattr(response, "text", None) or "").strip()
    if not text:
        candidates = getattr(response, "candidates", None) or []
        if candidates:
            content_obj = getattr(candidates[0], "content", None)
            parts = getattr(content_obj, "parts", None) or []
            text = "".join(str(getattr(p, "text", None) or "") for p in parts).strip()

    usage = getattr(response, "usage_metadata", None)
    prompt_tokens = int(getattr(usage, "prompt_token_count", 0) or 0)
    completion_tokens = int(getattr(usage, "candidates_token_count", 0) or 0)
    total_tokens = int(
        getattr(usage, "total_token_count", 0) or (prompt_tokens + completion_tokens)
    )
    return text, prompt_tokens, completion_tokens, total_tokens


async def generate_gemini_content_with_retry(
    *,
    api_key: str,
    model: str,
    contents: Any,
    config: genai_types.GenerateContentConfig,
    timeout_seconds: float,
    service_label: str = "Gemini API",
    max_retries: int = 2,
) -> Any:
    client = create_gemini_client(api_key=api_key, timeout_seconds=timeout_seconds)
    last_exc: Optional[Exception] = None

    for attempt in range(max_retries + 1):
        try:
            return await client.aio.models.generate_content(
                model=model,
                contents=contents,
                config=config,
            )
        except genai_errors.APIError as exc:
            last_exc = exc
            code = int(getattr(exc, "code", 0) or 502)
            if code in _RETRYABLE_STATUS_CODES and attempt < max_retries:
                await asyncio.sleep(0.5 * (2**attempt))
                continue
            if code == 429:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"{service_label} rate limit exceeded. Please retry shortly.",
                ) from exc
            if code in (401, 403):
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"{service_label} authentication failed. Verify GEMINI_API_KEY on the server.",
                ) from exc
            if code == 404:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"{service_label} model '{model}' was not found (HTTP 404). Verify GEMINI_MODEL on the server.",
                ) from exc
            if code == 400:
                safe_msg = _sanitize_upstream_error(getattr(exc, "message", "") or str(exc))
                detail = (
                    f"{service_label} rejected request (HTTP 400): {safe_msg}"
                    if safe_msg
                    else f"{service_label} rejected request (HTTP 400)."
                )
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=detail,
                ) from exc
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"{service_label} returned HTTP {code}.",
            ) from exc
        except (asyncio.TimeoutError, TimeoutError, httpx.TimeoutException) as exc:
            last_exc = exc
            if attempt < max_retries:
                await asyncio.sleep(0.5 * (2**attempt))
                continue
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail=f"{service_label} request timed out.",
            ) from exc
        except httpx.RequestError as exc:
            last_exc = exc
            if attempt < max_retries:
                await asyncio.sleep(0.5 * (2**attempt))
                continue
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"{service_label} connection error: {type(exc).__name__}",
            ) from exc
        except Exception as exc:
            last_exc = exc
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"{service_label} call failed: {type(exc).__name__}",
            ) from exc

    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=f"{service_label} failed: {type(last_exc).__name__ if last_exc else 'unknown'}",
    )


async def post_openai_with_retry(
    url: str,
    headers: Dict[str, str],
    payload: Dict[str, Any],
    timeout_seconds: float,
    service_label: str,
    max_retries: int = 2,
) -> httpx.Response:
    last_exc: Optional[Exception] = None
    last_resp: Optional[httpx.Response] = None

    for attempt in range(max_retries + 1):
        try:
            async with httpx.AsyncClient(timeout=timeout_seconds) as client:
                resp = await client.post(url, headers=headers, json=payload)
            if resp.status_code not in _RETRYABLE_STATUS_CODES or attempt == max_retries:
                return resp
            last_resp = resp
        except httpx.TimeoutException as exc:
            last_exc = exc
            if attempt == max_retries:
                raise HTTPException(
                    status_code=504,
                    detail=f"{service_label} request timed out.",
                ) from exc
        except httpx.RequestError as exc:
            last_exc = exc
            if attempt == max_retries:
                raise HTTPException(
                    status_code=502,
                    detail=f"{service_label} connection error: {type(exc).__name__}",
                ) from exc

        await asyncio.sleep(0.5 * (2**attempt))

    if last_resp is not None:
        return last_resp
    raise HTTPException(
        status_code=502,
        detail=f"{service_label} failed: {type(last_exc).__name__ if last_exc else 'unknown'}",
    )


# Backward-compatible alias for any external caller
_openai_post_with_retry = post_openai_with_retry


async def call_gemini_chat_with_retry(
    *,
    api_key: str,
    model: str,
    system_prompt: str,
    history: List[Dict[str, str]],
    message: str,
    timeout_seconds: float,
    max_tokens: int = 650,
    temperature: float = 0.7,
) -> Tuple[str, int, int, int]:
    contents: List[genai_types.Content] = []
    for turn in history:
        role = "model" if turn.get("role") == "assistant" else "user"
        text = (turn.get("content") or "").strip()
        if text:
            contents.append(
                genai_types.Content(
                    role=role,
                    parts=[genai_types.Part.from_text(text=text)],
                )
            )
    contents.append(
        genai_types.Content(
            role="user",
            parts=[genai_types.Part.from_text(text=message)],
        )
    )

    config = genai_types.GenerateContentConfig(
        system_instruction=system_prompt,
        temperature=temperature,
        max_output_tokens=max_tokens,
    )

    response = await generate_gemini_content_with_retry(
        api_key=api_key,
        model=model,
        contents=contents,
        config=config,
        timeout_seconds=timeout_seconds,
        service_label="Gemini API",
    )

    content, prompt_tokens, completion_tokens, total_tokens = extract_gemini_text_and_usage(
        response
    )
    if not content:
        finish_reason = extract_gemini_finish_reason(response)
        reason_note = f" (finish_reason={finish_reason})" if finish_reason else ""
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini returned an empty completion{reason_note}.",
        )
    return content, prompt_tokens, completion_tokens, total_tokens


async def call_openai_chat_with_retry(
    *,
    api_key: str,
    model: str,
    system_prompt: str,
    history: List[Dict[str, str]],
    message: str,
    timeout_seconds: float,
    max_tokens: int = 500,
    temperature: float = 0.7,
) -> Tuple[str, int, int, int]:
    messages = [
        {"role": "system", "content": system_prompt},
        *history,
        {"role": "user", "content": message},
    ]
    headers = {
        "Authorization": f"Bearer {api_key.strip()}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }

    resp = await post_openai_with_retry(
        url="https://api.openai.com/v1/chat/completions",
        headers=headers,
        payload=payload,
        timeout_seconds=timeout_seconds,
        service_label="OpenAI API",
    )

    if resp.status_code == 429:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="OpenAI upstream rate limit exceeded. Please retry shortly.",
        )
    if resp.status_code in (401, 403):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenAI authentication failed. Verify OPENAI_API_KEY on the server.",
        )
    if resp.status_code >= 400:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"OpenAI upstream returned HTTP {resp.status_code}.",
        )

    data = resp.json()
    choices = data.get("choices") or []
    if not choices:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenAI returned an empty completion.",
        )
    content = (choices[0].get("message", {}).get("content") or "").strip()
    if not content:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenAI returned an empty completion.",
        )
    usage = data.get("usage") or {}
    return (
        content,
        int(usage.get("prompt_tokens") or 0),
        int(usage.get("completion_tokens") or 0),
        int(usage.get("total_tokens") or 0),
    )


async def call_gemini_text(
    system_prompt: str,
    user_prompt: str,
    max_tokens: int = 700,
    temperature: float = 0.4,
) -> str:
    settings = get_settings()
    if not settings.gemini_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Online AI unavailable: GEMINI_API_KEY is not configured on the backend.",
        )

    model = settings.GEMINI_MODEL.strip() or "gemini-2.5-flash"
    response = await generate_gemini_content_with_retry(
        api_key=settings.GEMINI_API_KEY.strip(),
        model=model,
        contents=sanitize_text(user_prompt, 12000),
        config=genai_types.GenerateContentConfig(
            system_instruction=system_prompt,
            temperature=temperature,
            max_output_tokens=max_tokens,
        ),
        timeout_seconds=settings.GEMINI_TIMEOUT_SECONDS,
        service_label="Gemini API",
    )
    text, _, _, _ = extract_gemini_text_and_usage(response)
    if not text:
        finish_reason = extract_gemini_finish_reason(response)
        reason_note = f" (finish_reason={finish_reason})" if finish_reason else ""
        raise HTTPException(status_code=502, detail=f"Gemini returned an empty response{reason_note}.")
    return text


async def call_openai_provider_text(
    system_prompt: str,
    user_prompt: str,
    max_tokens: int = 700,
    temperature: float = 0.4,
) -> str:
    settings = get_settings()
    if not settings.openai_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Online AI unavailable: configure OPENAI_API_KEY on the backend.",
        )

    content, _, _, _ = await call_openai_chat_with_retry(
        api_key=settings.OPENAI_API_KEY,
        model=settings.OPENAI_MODEL.strip() or "gpt-4o-mini",
        system_prompt=system_prompt,
        history=[],
        message=sanitize_text(user_prompt, 12000),
        timeout_seconds=settings.OPENAI_TIMEOUT_SECONDS,
        max_tokens=max_tokens,
        temperature=temperature,
    )
    return content


async def call_ai_text(
    system_prompt: str,
    user_prompt: str,
    max_tokens: int = 700,
    temperature: float = 0.4,
) -> str:
    settings = get_settings()
    if settings.active_ai_provider == "openai":
        return await call_openai_provider_text(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            max_tokens=max_tokens,
            temperature=temperature,
        )
    return await call_gemini_text(
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        max_tokens=max_tokens,
        temperature=temperature,
    )


async def call_gemini_vision(image_base64: str, prompt: str, language: str) -> str:
    settings = get_settings()
    if not settings.gemini_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Vision AI unavailable: GEMINI_API_KEY is not configured on the backend.",
        )

    clean_b64 = (image_base64 or "").strip()
    mime_type = "image/jpeg"
    if clean_b64.startswith("data:") and "," in clean_b64:
        header, clean_b64 = clean_b64.split(",", 1)
        if ";" in header and ":" in header:
            mime_type = (header.split(":", 1)[1].split(";", 1)[0] or "image/jpeg").lower()
    clean_b64 = "".join(clean_b64.split())
    if not clean_b64:
        raise HTTPException(status_code=400, detail="Valid image_base64 payload is required.")

    try:
        image_bytes = base64.b64decode(clean_b64, validate=True)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid base64 image payload.") from exc

    model = settings.GEMINI_VISION_MODEL.strip() or settings.GEMINI_MODEL.strip() or "gemini-2.5-flash"
    response = await generate_gemini_content_with_retry(
        api_key=settings.GEMINI_API_KEY.strip(),
        model=model,
        contents=[
            genai_types.Part.from_text(text=sanitize_text(prompt, 1000)),
            genai_types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
        ],
        config=genai_types.GenerateContentConfig(
            system_instruction=(
                f"You are GOLU Vision AI assisting Boss in {language}. "
                "Describe objects, visible text, and answer accurately without inventing unseen details."
            ),
            max_output_tokens=600,
        ),
        timeout_seconds=settings.GEMINI_TIMEOUT_SECONDS,
        service_label="Gemini Vision",
    )
    text, _, _, _ = extract_gemini_text_and_usage(response)
    if not text:
        finish_reason = extract_gemini_finish_reason(response)
        reason_note = f" (finish_reason={finish_reason})" if finish_reason else ""
        raise HTTPException(status_code=502, detail=f"Gemini Vision returned empty content{reason_note}.")
    return text


async def call_openai_provider_vision(image_base64: str, prompt: str, language: str) -> str:
    settings = get_settings()
    if not settings.openai_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Vision AI requires OPENAI_API_KEY configured on the backend.",
        )

    clean_b64 = (image_base64 or "").strip()
    if clean_b64.startswith("data:"):
        clean_b64 = clean_b64.split(",", 1)[-1]
    clean_b64 = "".join(clean_b64.split())
    if not clean_b64:
        raise HTTPException(status_code=400, detail="Valid image_base64 payload is required.")

    headers = {
        "Authorization": f"Bearer {settings.OPENAI_API_KEY.strip()}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": settings.OPENAI_VISION_MODEL.strip() or "gpt-4o-mini",
        "messages": [
            {
                "role": "system",
                "content": (
                    f"You are GOLU Vision AI assisting Boss in {language}. "
                    "Describe objects, visible text, and answer accurately without inventing unseen details."
                ),
            },
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": sanitize_text(prompt, 1000)},
                    {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{clean_b64}"}},
                ],
            },
        ],
        "max_tokens": 550,
    }
    resp = await post_openai_with_retry(
        url="https://api.openai.com/v1/chat/completions",
        headers=headers,
        payload=payload,
        timeout_seconds=settings.OPENAI_TIMEOUT_SECONDS,
        service_label="OpenAI Vision",
    )

    if resp.status_code == 429:
        raise HTTPException(status_code=429, detail="OpenAI Vision rate limit exceeded.")
    if resp.status_code in (401, 403):
        raise HTTPException(
            status_code=502,
            detail="OpenAI Vision authentication failed. Verify OPENAI_API_KEY on the server.",
        )
    if resp.status_code >= 400:
        raise HTTPException(status_code=502, detail=f"OpenAI Vision returned HTTP {resp.status_code}.")

    choices = (resp.json() or {}).get("choices") or []
    if not choices:
        raise HTTPException(status_code=502, detail="OpenAI Vision returned empty content.")
    return (choices[0].get("message") or {}).get("content", "").strip()


async def call_ai_vision(image_base64: str, prompt: str, language: str) -> str:
    settings = get_settings()
    if settings.active_ai_provider == "openai":
        return await call_openai_provider_vision(image_base64, prompt, language)
    return await call_gemini_vision(image_base64, prompt, language)


async def call_ai_image(prompt: str) -> Tuple[str, str]:
    settings = get_settings()
    if not settings.openai_configured:
        if settings.active_ai_provider == "gemini":
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Image URL generation is unavailable in Gemini-only mode; use POSTER_IDEA or DESIGN_CONCEPT.",
            )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Image generation requires OPENAI_API_KEY configured on the backend.",
        )

    headers = {
        "Authorization": f"Bearer {settings.OPENAI_API_KEY.strip()}",
        "Content-Type": "application/json",
 
