from unittest.mock import AsyncMock, MagicMock, patch
import asyncio
import pytest
from fastapi import HTTPException


def test_gemini_chat_payload_and_search_detection():
    from app.services.golu_v2_ai import should_run_online_search

    assert should_run_online_search("Latest cricket score search karo") is True
    assert should_run_online_search("Aaj ki news kya hai") is True
    assert should_run_online_search("What is quantum computing") is False


def test_settings_gemini_mode_never_requires_openai():
    from app.core.config import Settings

    s = Settings(
        AI_PROVIDER="gemini",
        GEMINI_API_KEY="AIza_fake_test_key_never_shipped_in_apk",
        OPENAI_API_KEY="",
        JWT_SECRET_KEY="a_very_strong_test_jwt_secret_key_for_unit_test_only_1234",
        SMTP_HOST="smtp.example.com",
        SMTP_FROM_EMAIL="noreply@example.com",
    )
    assert s.active_ai_provider == "gemini"
    assert s.active_ai_model == "gemini-2.5-flash"
    assert s.gemini_configured is True
    assert s.openai_configured is False
    assert s.online_ai_configured is True
    assert s.missing_production_config() == []


def test_settings_openai_mode_still_supported():
    from app.core.config import Settings

    s = Settings(
        AI_PROVIDER="openai",
        GEMINI_API_KEY="",
        OPENAI_API_KEY="sk-test-fake-openai-key-for-unit-test",
        OPENAI_MODEL="gpt-4o-mini",
        JWT_SECRET_KEY="a_very_strong_test_jwt_secret_key_for_unit_test_only_1234",
        SMTP_HOST="smtp.example.com",
        SMTP_FROM_EMAIL="noreply@example.com",
    )
    assert s.active_ai_provider == "openai"
    assert s.active_ai_model == "gpt-4o-mini"
    assert s.openai_configured is True
    assert s.online_ai_configured is True
    assert s.missing_production_config() == []


def test_online_ai_service_uses_official_google_genai_sdk_and_history():
    import app.services.online_ai_service as oai_mod
    from app.core.config import Settings
    from app.services.online_ai_service import online_ai_service

    assert not hasattr(oai_mod, "_openai_post_with_retry")

    fake_usage = MagicMock()
    fake_usage.prompt_token_count = 20
    fake_usage.candidates_token_count = 12
    fake_usage.total_token_count = 32

    fake_response = MagicMock()
    fake_response.text = "Namaste Boss! Yeh raha Gemini AI jawab."
    fake_response.usage_metadata = fake_usage

    mock_generate = AsyncMock(return_value=fake_response)
    mock_client = MagicMock()
    mock_client.aio.models.generate_content = mock_generate

    fake_settings = Settings(
        AI_PROVIDER="gemini",
        GEMINI_API_KEY="AIza_fake_test_key_never_shipped_in_apk",
        GEMINI_MODEL="gemini-2.5-flash",
    )

    with patch("app.services.online_ai_service.get_settings", return_value=fake_settings):
        with patch("app.services.golu_v2_ai.genai.Client", return_value=mock_client) as mocked_ctor:
            result = asyncio.run(
                online_ai_service.generate_reply_with_usage(
                    message="Mera purana sawal continue karo",
                    history=[
                        {"role": "user", "content": "Offline mein note save kiya"},
                        {"role": "assistant", "content": "Boss, note save kar diya!"},
                    ],
                    language="Hinglish",
                    response_style="Playful Boss Mode",
                )
            )

    assert result.provider == "gemini"
    assert result.model == "gemini-2.5-flash"
    assert result.total_tokens == 32
    assert "Boss" in result.reply

    ctor_kwargs = mocked_ctor.call_args.kwargs
    assert ctor_kwargs["api_key"] == "AIza_fake_test_key_never_shipped_in_apk"
    call_kwargs = mock_generate.call_args.kwargs
    assert call_kwargs["model"] == "gemini-2.5-flash"
    assert len(call_kwargs["contents"]) == 3
    assert call_kwargs["contents"][1].role == "model"
    assert call_kwargs["config"].system_instruction


def test_online_ai_service_routes_to_openai_when_configured():
    from app.core.config import Settings
    from app.services.online_ai_service import online_ai_service

    fake_resp = MagicMock()
    fake_resp.status_code = 200
    fake_resp.json.return_value = {
        "choices": [{"message": {"content": "Boss, OpenAI response ready."}}],
        "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
    }

    fake_settings = Settings(
        AI_PROVIDER="openai",
        OPENAI_API_KEY="sk-test-fake-openai-key-for-unit-test",
        OPENAI_MODEL="gpt-4o-mini",
    )

    with patch("app.services.online_ai_service.get_settings", return_value=fake_settings):
        with patch("app.services.golu_v2_ai.post_openai_with_retry", new=AsyncMock(return_value=fake_resp)):
            result = asyncio.run(
                online_ai_service.generate_reply_with_usage(
                    message="Hello",
                    history=[],
                    language="Hinglish",
                    response_style="Concise",
                )
            )

    assert result.provider == "openai"
    assert result.model == "gpt-4o-mini"
    assert result.total_tokens == 15
    assert "OpenAI response" in result.reply


def test_gemini_errors_return_useful_http_errors_without_leaking_keys():
    from google.genai import errors as genai_errors
    from app.services.golu_v2_ai import generate_gemini_content_with_retry

    secret_key = "AIzaSyFakeKeyThatMustNeverAppearInErrors12345"
    err = genai_errors.APIError(
        code=400,
        response_json={"error": {"message": f"Invalid key={secret_key} or parameter"}},
    )

    mock_generate = AsyncMock(side_effect=err)
    mock_client = MagicMock()
    mock_client.aio.models.generate_content = mock_generate

    with patch("app.services.golu_v2_ai.genai.Client", return_value=mock_client):
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(
                generate_gemini_content_with_retry(
                    api_key=secret_key,
                    model="gemini-2.5-flash",
                    contents="hi",
                    config=MagicMock(),
                    timeout_seconds=10.0,
                    max_retries=0,
                )
            )

    assert exc_info.value.status_code == 502
    assert secret_key not in exc_info.value.detail
