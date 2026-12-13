import asyncio
import json
import time
from urllib import error, request

from backend.config import settings

GROQ_BASE_URL = "https://api.groq.com/openai/v1"

# Preferred chat models, in order. Groq retires models regularly, so anything
# not available on the account is skipped and we fall back to whatever chat
# model the /models endpoint reports.
PREFERRED_MODELS = [
    "qwen/qwen3.8-27b",
    "openai/gpt-oss-20b",
    "openai/gpt-oss-120b",
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant",
]

# Models returned by /models that cannot do chat completions.
NON_CHAT_MARKERS = ("whisper", "orpheus", "guard", "safeguard", "tts", "embed")

MODEL_CACHE_TTL = 600
_model_cache = {"models": None, "fetched_at": 0.0}


def _headers() -> dict:
    return {
        "Authorization": f"Bearer {settings.GROQ_API_KEY}",
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "prompt-engineering-playground/1.1",
    }


def _is_chat_model(model_id: str) -> bool:
    lowered = model_id.lower()
    return not any(marker in lowered for marker in NON_CHAT_MARKERS)


def list_chat_models(force: bool = False) -> list:
    """Return chat-capable model ids available to this API key (cached)."""
    now = time.time()
    if (
        not force
        and _model_cache["models"] is not None
        and now - _model_cache["fetched_at"] < MODEL_CACHE_TTL
    ):
        return _model_cache["models"]

    if not settings.GROQ_API_KEY:
        return []

    try:
        req = request.Request(f"{GROQ_BASE_URL}/models", headers=_headers(), method="GET")
        with request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        available = [m["id"] for m in data.get("data", []) if m.get("active", True)]
        chat = [m for m in available if _is_chat_model(m)]
        ordered = [m for m in PREFERRED_MODELS if m in chat]
        ordered += sorted(m for m in chat if m not in ordered)
        _model_cache["models"] = ordered
        _model_cache["fetched_at"] = now
        return ordered
    except Exception:
        return _model_cache["models"] or []


def default_model() -> str:
    models = list_chat_models()
    if settings.GROQ_MODEL and settings.GROQ_MODEL in models:
        return settings.GROQ_MODEL
    if models:
        return models[0]
    return settings.GROQ_MODEL or PREFERRED_MODELS[0]


async def call_llm(
    user_prompt: str,
    system_prompt: str = "",
    temperature: float = 0.7,
    max_tokens: int = 1024,
    top_p: float = 0.95,
    frequency_penalty: float = 0.0,
    presence_penalty: float = 0.0,
    model: str = "",
) -> dict:
    start = time.time()
    provider = settings.LLM_PROVIDER.lower()

    try:
        if provider == "groq":
            return await asyncio.to_thread(
                _call_groq,
                user_prompt,
                system_prompt,
                temperature,
                max_tokens,
                top_p,
                frequency_penalty,
                presence_penalty,
                model,
                start,
            )
        return {"error": f"Unsupported provider: {provider}"}
    except Exception as e:
        return {"error": str(e)}


def _candidate_models(requested: str) -> list:
    available = list_chat_models()
    candidates = []
    for m in [requested, settings.GROQ_MODEL, *available, *PREFERRED_MODELS]:
        if m and m not in candidates:
            candidates.append(m)
    # Skip models we already know are unavailable, as long as something is left.
    if available:
        known = [m for m in candidates if m in available]
        if known:
            return known
    return candidates


def _call_groq(
    user_prompt,
    system_prompt,
    temperature,
    max_tokens,
    top_p,
    frequency_penalty,
    presence_penalty,
    requested_model,
    start,
):
    if not settings.GROQ_API_KEY:
        return {"error": "GROQ_API_KEY is not configured on the server.", "status_code": 500}

    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": user_prompt})

    response = None
    model_used = None
    last_error = None

    for model_name in _candidate_models(requested_model):
        payload = {
            "model": model_name,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "top_p": top_p,
            "frequency_penalty": frequency_penalty,
            "presence_penalty": presence_penalty,
        }
        if model_name.startswith("openai/gpt-oss"):
            # Keep reasoning short so it doesn't eat the whole token budget.
            payload["reasoning_effort"] = "low"

        req = request.Request(
            f"{GROQ_BASE_URL}/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers=_headers(),
            method="POST",
        )

        try:
            with request.urlopen(req, timeout=60) as resp:
                response = json.loads(resp.read().decode("utf-8"))
                model_used = model_name
                break
        except error.HTTPError as e:
            details = _parse_http_error(e)
            code = (details.get("error") or {}).get("code")
            if code in ("model_decommissioned", "model_not_found", "model_terminated") or e.code == 404:
                last_error = _extract_error_message(details, e)
                continue
            return {
                "error": f"Groq error: {_extract_error_message(details, e)}",
                "status_code": e.code,
            }
        except Exception as e:
            return {"error": f"Groq error: {e}", "status_code": 502}

    if response is None:
        return {
            "error": f"Groq error: no supported model is available ({last_error or 'unknown'}).",
            "status_code": 503,
        }

    elapsed = int((time.time() - start) * 1000)
    choice = (response.get("choices") or [{}])[0]
    message = choice.get("message") or {}
    usage = response.get("usage") or {}

    return {
        "output": message.get("content") or "",
        "model": model_used,
        "finish_reason": choice.get("finish_reason"),
        "input_tokens": usage.get("prompt_tokens", 0),
        "output_tokens": usage.get("completion_tokens", 0),
        "latency_ms": elapsed,
    }


def _parse_http_error(exc: error.HTTPError) -> dict:
    try:
        return json.loads(exc.read().decode("utf-8"))
    except Exception:
        return {}


def _extract_error_message(details: dict, exc: Exception) -> str:
    return (details.get("error") or {}).get("message") or str(exc)
