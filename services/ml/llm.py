"""Provider-agnostic LLM wrapper for Jodify.

Supports three *free* options selected via the LLM_PROVIDER env var:
  - gemini : Google Gemini API free tier
  - groq   : Groq free tier (OpenAI-compatible endpoint)
  - ollama : local Llama/Qwen via Ollama

Every call degrades gracefully: if no provider is configured, the key is
missing, or the request fails, callers fall back to a deterministic template
so the demo always works offline. Nothing here needs the database.
"""

from __future__ import annotations

import os
from typing import List, Optional

import httpx

DEFAULT_TIMEOUT = 20.0


class LLMUnavailable(Exception):
    """Raised when no provider can satisfy a request; callers should fall back."""


def _provider() -> str:
    return os.getenv("LLM_PROVIDER", "").strip().lower()


_PROVIDERS = {
    "gemini": lambda s, u, n, t, to: _gemini(s, u, n, t, to),
    "groq": lambda s, u, n, t, to: _groq(s, u, n, t, to),
    "ollama": lambda s, u, n, t, to: _ollama(s, u, n, t, to),
}


def _chain() -> List[str]:
    """Primary provider first, then any other provider that has a key configured.

    Free tiers rate-limit and models get retired; falling back to a second free
    provider keeps the AI features live instead of dropping to templates.
    """
    primary = _provider()
    chain = [primary] if primary in _PROVIDERS else []
    if os.getenv("GROQ_API_KEY") and "groq" not in chain:
        chain.append("groq")
    if os.getenv("GEMINI_API_KEY") and "gemini" not in chain:
        chain.append("gemini")
    return chain


def generate(system: str, user: str, max_tokens: int = 320,
             temperature: float = 0.7, timeout: Optional[float] = None) -> str:
    """Return a completion string, or raise LLMUnavailable.

    Kept synchronous: FastAPI runs sync handlers in a threadpool, and this
    keeps the provider branches easy to read for the viva.
    `temperature=0` + a short `timeout` suit classification (chat moderation);
    the defaults suit the creative features (bios, simulator, talking points).
    """
    errors: List[str] = []
    for name in _chain():
        try:
            return _PROVIDERS[name](system, user, max_tokens, temperature, timeout)
        except LLMUnavailable as exc:
            errors.append(f"{name}: {exc}")
    raise LLMUnavailable("; ".join(errors) or f"No LLM provider configured (LLM_PROVIDER={_provider()!r}).")


# --- Gemini ----------------------------------------------------------------
def _gemini(system: str, user: str, max_tokens: int,
            temperature: float = 0.7, timeout: Optional[float] = None) -> str:
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key:
        raise LLMUnavailable("GEMINI_API_KEY not set.")
    # "-latest" alias: Google keeps it pointed at a live model, so it doesn't
    # get retired out from under us (gemini-1.5-flash was).
    model = os.getenv("GEMINI_MODEL", "gemini-flash-latest")
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    )
    payload = {
        "system_instruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": user}]}],
        # Current Flash models "think" first, and thinking tokens count against
        # maxOutputTokens — give the visible answer headroom.
        "generationConfig": {"maxOutputTokens": max_tokens + 1024, "temperature": temperature},
    }
    try:
        with httpx.Client(timeout=timeout or DEFAULT_TIMEOUT) as client:
            r = client.post(url, params={"key": key}, json=payload)
            r.raise_for_status()
            data = r.json()
        parts = data["candidates"][0].get("content", {}).get("parts", [])
        text = "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
        if not text:
            raise LLMUnavailable("Gemini returned empty content.")
        return text
    except (httpx.HTTPError, KeyError, IndexError) as exc:
        raise LLMUnavailable(f"Gemini request failed: {exc}") from exc


# --- Groq (OpenAI-compatible) ----------------------------------------------
def _groq(system: str, user: str, max_tokens: int,
          temperature: float = 0.7, timeout: Optional[float] = None) -> str:
    key = os.getenv("GROQ_API_KEY", "").strip()
    if not key:
        raise LLMUnavailable("GROQ_API_KEY not set.")
    model = os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "max_tokens": max_tokens,
        "temperature": temperature,
    }
    # gpt-oss models reason before answering, and those hidden reasoning tokens
    # are drawn from the same max_tokens budget — so keep reasoning minimal and
    # give the visible answer extra headroom, or content can come back empty.
    if "gpt-oss" in model:
        payload["reasoning_effort"] = "low"
        payload["max_tokens"] = max_tokens + 512
    try:
        with httpx.Client(timeout=timeout or DEFAULT_TIMEOUT) as client:
            r = client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {key}"},
                json=payload,
            )
            r.raise_for_status()
            data = r.json()
        text = (data["choices"][0]["message"]["content"] or "").strip()
        if not text:
            raise LLMUnavailable("Groq returned empty content.")
        return text
    except (httpx.HTTPError, KeyError, IndexError) as exc:
        raise LLMUnavailable(f"Groq request failed: {exc}") from exc


# --- Ollama (local) --------------------------------------------------------
def _ollama(system: str, user: str, max_tokens: int,
            temperature: float = 0.7, timeout: Optional[float] = None) -> str:
    base = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
    model = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
    try:
        with httpx.Client(timeout=timeout or 60.0) as client:
            r = client.post(
                f"{base}/api/chat",
                json={
                    "model": model,
                    "stream": False,
                    "options": {"num_predict": max_tokens, "temperature": temperature},
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": user},
                    ],
                },
            )
            r.raise_for_status()
            data = r.json()
        return data["message"]["content"].strip()
    except (httpx.HTTPError, KeyError) as exc:
        raise LLMUnavailable(f"Ollama request failed: {exc}") from exc


def provider_label() -> Optional[str]:
    """Human-readable provider name, or None if unconfigured."""
    p = _provider()
    return p or None
