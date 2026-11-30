
from dataclasses import dataclass
from typing import Dict, List

from fastapi import HTTPException, status

from app.core.config import get_settings
from app.services.golu_v2_ai import (
    call_gemini_chat_with_retry,
    call_openai_chat_with_retry,
)
from app.services.response_formatter import response_formatter


@dataclass
class OnlineAiResult:
    reply: str
    provider: str
    model: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class OnlineAiService:

    async def generate_reply_with_usage(
        self,
        message: str,
        history: List[Dict[str, str]],
        language: str,
        response_style: str,
    ) -> OnlineAiResult:

        settings = get_settings()
        provider = settings.active_ai_provider

        # Check AI provider configuration
        if not settings.online_ai_configured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Online AI is not configured. "
                    "Please configure the selected AI provider on the server."
                ),
            )

        # Build system prompt
        system_prompt = response_formatter.build_system_prompt(
            language,
            response_style,
        )

        # Gemini provider
        if provider == "gemini":

            model = (
                settings.GEMINI_MODEL.strip()
                or "gemini-2.5-flash"
            )

            (
                content,
                prompt_tokens,
                completion_tokens,
                total_tokens,
            ) = await call_gemini_chat_with_retry(
                api_key=settings.GEMINI_API_KEY,
                model=model,
                system_prompt=system_prompt,
                history=history,
                message=message,
                timeout_seconds=settings.GEMINI_TIMEOUT_SECONDS,
                max_tokens=650,
                temperature=0.7,
            )

        # OpenAI provider
        elif provider == "openai":

            model = (
                settings.OPENAI_MODEL.strip()
                or "gpt-4o-mini"
            )

            (
                content,
                prompt_tokens,
                completion_tokens,
                total_tokens,
            ) = await call_openai_chat_with_retry(
                api_key=settings.OPENAI_API_KEY,
                model=model,
                system_prompt=system_prompt,
                history=history,
                message=message,
                timeout_seconds=settings.OPENAI_TIMEOUT_SECONDS,
                max_tokens=500,
                temperature=0.7,
            )

        else:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Unsupported online AI provider "
                    "configured on the server."
                ),
            )

        # Return formatted AI response and token usage
        return OnlineAiResult(
            reply=response_formatter.format_reply(content),
            provider=provider,
            model=model,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=total_tokens,
        )

    async def generate_reply(
        self,
        message: str,
        history: List[Dict[str, str]],
        language: str,
        response_style: str,
    ) -> str:

        result = await self.generate_reply_with_usage(
            message=message,
            history=history,
            language=language,
            response_style=response_style,
        )

        return result.reply


# Shared service instance
online_ai_service = OnlineAiService()
