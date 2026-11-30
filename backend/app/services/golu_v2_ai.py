import asyncio
import base64
import io
import re
from typing import Any, Dict, List, Optional, Tuple
from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
import httpx
from fastapi import HTTPException, status

from app.core.config import get_settings
from app.security.sanitizer import contains_secret_pattern, sanitize_text

_RETRYABLE_STATUS_CODES = {408, 429, 500, 502, 503, 504}
_ALLOWED_IMAGE_MIME_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/heic",
    "image/heif",
}
_MAX_IMAGE_BYTES = 4_000_000
_KEY_REDACTION_PATTERNS = (
    re.compile(r"AIza[0-9A-Za-z\-_]{16,}"),
    re.compile(r"sk-[0-9A-Za-z\-_]{12,}"),
    re.compile(r"tvly-[0-9A-Za-z\-_]{10,}"),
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


def _parse_image_base64(image_base64: str) -> Tuple[bytes, str, str]:
    clean_b64 = (image_base64 or "").strip()
    mime_type = "image/jpeg"
    if clean_b64.startswith("data:") and "," in clean_b64:
        header, clean_b64 = clean_b64.split(",", 1)
        if ":" in header:
            raw_mime = header.split(":", 1)[1].split(";", 1)[0].strip().lower()
            if raw_mime == "image/jpg":
                raw_mime = "image/jpeg"
            if raw_mime in _ALLOWED_IMAGE_MIME_TYPES:
                mime_type = raw_mime
            else:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Unsupported image MIME type. Use JPEG, PNG, WEBP, or GIF.",
                )

    clean_b64 = "".join(clean_b64.split())
    if not clean_b64:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Valid image_base64 payload is required.",
        )

    try:
        image_bytes = base64.b64decode(clean_b64, validate=True)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid base64 image payload.",
        ) from exc

    if not image_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image payload is empty.",
        )
    if len(image_bytes) > _MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image exceeds 4 MB safety limit.",
        )
    return image_bytes, mime_type, clean_b64


def create_gemini_client(api_key: str, timeout_seconds: float) -> genai.Client:
    timeout_ms = int(max(float(timeout_seconds), 1.0) * 1000)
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
    text = ""
    try:
        text = (getattr(response, "text", None) or "").strip()
    except Exception:
        text = ""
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
    safe_timeout = max(float(timeout_seconds), 1.0)

    for attempt in range(max_retries + 1):
        try:
            async with httpx.AsyncClient(timeout=safe_timeout) as client:
                resp = await client.post(url, headers=headers, json=payload)
            if resp.status_code not in _RETRYABLE_STATUS_CODES or attempt == max_retries:
                return resp
            last_resp = resp
        except httpx.TimeoutException as exc:
            last_exc = exc
            if attempt == max_retries:
                raise HTTPException(
                    status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                    detail=f"{service_label} request timed out.",
                ) from exc
        except httpx.RequestError as exc:
            last_exc = exc
            if attempt == max_retries:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"{service_label} connection error: {type(exc).__name__}",
                ) from exc

        await asyncio.sleep(0.5 * (2**attempt))

    if last_resp is not None:
        return last_resp
    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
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
    clean_message = sanitize_text(message, 12000)
    if not clean_message:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Message cannot be empty.",
        )

    contents: List[genai_types.Content] = []
    for turn in history:
        role = "model" if turn.get("role") == "assistant" else "user"
        text = sanitize_text(turn.get("content") or "", 4000)
        if not text:
            continue
        if not contents and role == "model":
            continue
        contents.append(
            genai_types.Content(
                role=role,
                parts=[genai_types.Part.from_text(text=text)],
            )
        )
    contents.append(
        genai_types.Content(
            role="user",
            parts=[genai_types.Part.from_text(text=clean_message)],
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
    clean_message = sanitize_text(message, 12000)
    if not clean_message:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Message cannot be empty.",
        )

    safe_history = [
        {
            "role": "assistant" if turn.get("role") == "assistant" else "user",
            "content": sanitize_text(turn.get("content") or "", 4000),
        }
        for turn in history
        if sanitize_text(turn.get("content") or "", 4000)
    ]
    messages = [
        {"role": "system", "content": system_prompt},
        *safe_history,
        {"role": "user", "content": clean_message},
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

    try:
        data = resp.json() or {}
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenAI returned an invalid JSON response.",
        ) from exc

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

    clean_user_prompt = sanitize_text(user_prompt, 12000)
    if not clean_user_prompt:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Prompt cannot be empty.",
        )

    model = settings.GEMINI_MODEL.strip() or "gemini-2.5-flash"
    response = await generate_gemini_content_with_retry(
        api_key=settings.GEMINI_API_KEY.strip(),
        model=model,
        contents=clean_user_prompt,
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
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini returned an empty response{reason_note}.",
        )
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

    clean_user_prompt = sanitize_text(user_prompt, 12000)
    if not clean_user_prompt:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Prompt cannot be empty.",
        )

    content, _, _, _ = await call_openai_chat_with_retry(
        api_key=settings.OPENAI_API_KEY,
        model=settings.OPENAI_MODEL.strip() or "gpt-4o-mini",
        system_prompt=system_prompt,
        history=[],
        message=clean_user_prompt,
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

    image_bytes, mime_type, _ = _parse_image_base64(image_base64)
    clean_prompt = sanitize_text(prompt, 1000) or "Describe what you see and identify any visible text."
    clean_language = sanitize_text(language, 30) or "Hinglish"

    model = settings.GEMINI_VISION_MODEL.strip() or settings.GEMINI_MODEL.strip() or "gemini-2.5-flash"
    response = await generate_gemini_content_with_retry(
        api_key=settings.GEMINI_API_KEY.strip(),
        model=model,
        contents=[
            genai_types.Part.from_text(text=clean_prompt),
            genai_types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
        ],
        config=genai_types.GenerateContentConfig(
            system_instruction=(
                f"You are GOLU Vision AI assisting Boss in {clean_language}. "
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
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini Vision returned empty content{reason_note}.",
        )
    return text


async def call_openai_provider_vision(image_base64: str, prompt: str, language: str) -> str:
    settings = get_settings()
    if not settings.openai_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Vision AI requires OPENAI_API_KEY configured on the backend.",
        )

    _, mime_type, clean_b64 = _parse_image_base64(image_base64)
    clean_prompt = sanitize_text(prompt, 1000) or "Describe what you see and identify any visible text."
    clean_language = sanitize_text(language, 30) or "Hinglish"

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
                    f"You are GOLU Vision AI assisting Boss in {clean_language}. "
                    "Describe objects, visible text, and answer accurately without inventing unseen details."
                ),
            },
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": clean_prompt},
                    {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{clean_b64}"}},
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
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="OpenAI Vision rate limit exceeded.",
        )
    if resp.status_code in (401, 403):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenAI Vision authentication failed. Verify OPENAI_API_KEY on the server.",
        )
    if resp.status_code >= 400:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"OpenAI Vision returned HTTP {resp.status_code}.",
        )

    try:
        data = resp.json() or {}
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenAI Vision returned an invalid JSON response.",
        ) from exc

    choices = data.get("choices") or []
    if not choices:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenAI Vision returned empty content.",
        )
    text = (choices[0].get("message") or {}).get("content", "").strip()
    if not text:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenAI Vision returned empty content.",
        )
    return text


async def call_ai_vision(image_base64: str, prompt: str, language: str) -> str:
    settings = get_settings()
    if settings.active_ai_provider == "openai":
        return await call_openai_provider_vision(image_base64, prompt, language)
    return await call_gemini_vision(image_base64, prompt, language)


async def call_ai_image(prompt: str) -> Tuple[str, str]:
    settings = get_settings()
    if settings.active_ai_provider != "openai":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Image URL generation is unavailable in Gemini-only mode; use POSTER_IDEA or DESIGN_CONCEPT.",
        )
    if not settings.openai_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Image generation requires OPENAI_API_KEY configured on the backend.",
        )

    clean_prompt = sanitize_text(prompt, 1200)
    if not clean_prompt:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image prompt cannot be empty.",
        )

    headers = {
        "Authorization": f"Bearer {settings.OPENAI_API_KEY.strip()}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": settings.OPENAI_IMAGE_MODEL.strip() or "dall-e-3",
        "prompt": clean_prompt,
        "n": 1,
        "size": "1024x1024",
    }
    resp = await post_openai_with_retry(
        url="https://api.openai.com/v1/images/generations",
        headers=headers,
        payload=payload,
        timeout_seconds=max(settings.OPENAI_TIMEOUT_SECONDS, 45.0),
        service_label="Image generation",
    )

    if resp.status_code == 429:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Image generation rate limit exceeded.",
        )
    if resp.status_code in (401, 403):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenAI Images authentication failed. Verify OPENAI_API_KEY on the server.",
        )
    if resp.status_code >= 400:
        detail = f"OpenAI Images API returned HTTP {resp.status_code}."
        try:
            err = (resp.json() or {}).get("error", {}).get("message")
            if err:
                detail = _sanitize_upstream_error(str(err), max_len=240)
        except Exception:
            pass
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=detail)

    try:
        data = resp.json() or {}
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenAI Images API returned an invalid JSON response.",
        ) from exc

    items = data.get("data") or []
    if not items:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenAI Images API returned no image URL.",
        )
    first = items[0] or {}
    image_url = str(first.get("url") or "").strip()
    if not image_url and first.get("b64_json"):
        image_url = f"data:image/png;base64,{first['b64_json']}"
    if not image_url:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenAI Images API returned an empty image payload.",
        )
    return image_url, str(first.get("revised_prompt") or "")


def should_run_online_search(message: str) -> bool:
    t = (message or "").lower()
    search_markers = (
        "search ",
        "google ",
        "latest",
        "news",
        "weather",
        "mausam",
        "score",
        "price",
        "stock",
        "current ",
        "today's ",
        "aaj ki ",
        "who won",
        "who is the",
        "khojo",
        "dhundo",
        "2025",
        "2026",
    )
    return any(marker in t for marker in search_markers)


# Backward-compatible public wrappers for any callers still importing legacy names
async def call_openai_text(system_prompt: str, user_prompt: str, max_tokens: int = 700) -> str:
    return await call_ai_text(system_prompt=system_prompt, user_prompt=user_prompt, max_tokens=max_tokens)


async def call_openai_vision(image_base64: str, prompt: str, language: str) -> str:
    return await call_ai_vision(image_base64=image_base64, prompt=prompt, language=language)


async def call_openai_image(prompt: str) -> Tuple[str, str]:
    return await call_ai_image(prompt=prompt)


def extract_text_from_file_bytes(file_base64: str, mime_type: str) -> Tuple[str, int]:
    raw_b64 = (file_base64 or "").strip()
    if "," in raw_b64 and raw_b64.startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    try:
        data = base64.b64decode(raw_b64, validate=True)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid base64 document payload.") from exc

    size_bytes = len(data)
    if size_bytes > 4_000_000:
        raise HTTPException(status_code=413, detail="Document exceeds 4 MB safety limit.")

    if "pdf" in (mime_type or "").lower():
        try:
            from pypdf import PdfReader  # type: ignore

            reader = PdfReader(io.BytesIO(data))
            pages = [page.extract_text() or "" for page in reader.pages[:25]]
            text = "\n".join(p.strip() for p in pages if p.strip())
            return sanitize_text(text, 40000), size_bytes
        except ImportError:
            # Fallback if pypdf is not installed in runtime
            decoded = data.decode("utf-8", errors="ignore")
            return sanitize_text(decoded, 40000), size_bytes
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Unable to parse PDF: {type(exc).__name__}") from exc

    decoded = data.decode("utf-8", errors="replace")
    return sanitize_text(decoded, 40000), size_bytes


def scrub_generated_code_secrets(code_text: str) -> Tuple[str, str]:
    if contains_secret_pattern(code_text):
        return (
            code_text,
            "Warning: Potential secret-like literal detected in snippet. Always inject secrets via environment variables or Secrets panel.",
        )
    return (
        code_text,
        "Verified: No hardcoded secret patterns detected. Never execute untrusted snippets automatically.",
    )


async def perform_legitimate_web_research(query: str) -> Tuple[str, List[Dict[str, str]], str]:
    settings = get_settings()
    clean_query = sanitize_text(query, 250)
    citations: List[Dict[str, str]] = []

    if settings.TAVILY_API_KEY.strip():
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    "https://api.tavily.com/search",
                    json={
                        "api_key": settings.TAVILY_API_KEY.strip(),
                        "query": clean_query,
                        "search_depth": "basic",
                        "max_results": 5,
                    },
                )
            if resp.status_code == 200:
                results = (resp.json() or {}).get("results") or []
                for item in results:
                    if item.get("url"):
                        citations.append(
                            {
                                "title": str(item.get("title") or "Source")[:160],
                                "url": str(item.get("url")),
                                "snippet": sanitize_text(str(item.get("content") or ""), 400),
                            }
                        )
                if citations:
                    return "tavily-search", citations, ""
        except Exception:
            pass

    # Legitimate public Wikipedia Search API fallback (real citations, zero fabrication)
    try:
        async with httpx.AsyncClient(
            timeout=12.0,
            headers={"User-Agent": "GOLU-Assistant/2.0 (Android Research Client)"},
        ) as client:
            resp = await client.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "list": "search",
                    "srsearch": clean_query,
                    "format": "json",
                    "srlimit": 4,
                    "utf8": 1,
                },
            )
        if resp.status_code == 200:
            items = ((resp.json() or {}).get("query") or {}).get("search") or []
            for item in items:
                title = str(item.get("title") or "")
                if not title:
                    continue
                slug = title.replace(" ", "_")
                raw_snippet = (
                    str(item.get("snippet") or "")
                    .replace('<span class="searchmatch">', "")
                    .replace("</span>", "")
                )
                citations.append(
                    {
                        "title": title[:160],
                        "url": f"https://en.wikipedia.org/wiki/{slug}",
                        "snippet": sanitize_text(raw_snippet, 350),
                    }
                )
            return "wikipedia-api", citations, ""
        return "wikipedia-api", [], f"Search provider returned HTTP {resp.status_code}."
    except httpx.RequestError as exc:
        return "network-unavailable", [], f"Live web search unreachable ({type(exc).__name__})."


async def search_nearby_places_osm(destination: str, lat: Optional[float], lon: Optional[float]) -> Tuple[List[Dict[str, Any]], str]:
    headers = {"User-Agent": "GOLU-Assistant/2.0 (Travel Intelligence)"}
    places: List[Dict[str, Any]] = []
    try:
        async with httpx.AsyncClient(timeout=12.0, headers=headers) as client:
            query_text = destination.strip()
            params: Dict[str, Any] = {"q": query_text, "format": "json", "limit": 5}
            if lat is not None and lon is not None:
                params["viewbox"] = f"{lon - 0.15},{lat + 0.15},{lon + 0.15},{lat - 0.15}"
            resp = await client.get("https://nominatim.openstreetmap.org/search", params=params)
        if resp.status_code == 200:
            rows = resp.json() or []
            for row in rows[:5]:
                places.append(
                    {
                        "name": str(row.get("name") or row.get("display_name", "Place").split(",")[0])[:120],
                        "category": str(row.get("type") or row.get("class") or "place")[:50],
                        "address": str(row.get("display_name") or "")[:200],
                        "latitude": float(row["lat"]) if row.get("lat") else None,
                        "longitude": float(row["lon"]) if row.get("lon") else None,
                    }
                )
            return places, "OpenStreetMap Nominatim lookup complete. Live traffic, fare pricing & seat availability are not connected."
        return [], f"OpenStreetMap returned HTTP {resp.status_code}. Live route traffic unavailable."
    except httpx.RequestError as exc:
        return [], f"Location search unreachable ({type(exc).__name__}). Live route data unavailable."
