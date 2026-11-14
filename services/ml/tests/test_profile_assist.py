"""Tests for the AI profile helper fallback (no network / no LLM provider)."""

import os
import sys

# Make the service modules importable when running pytest from services/ml.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from profile_assist import ProfileAssistRequest, fallback_bio, suggest  # noqa: E402


def _req(**kw) -> ProfileAssistRequest:
    base = dict(
        display_name="Aarav",
        interests=["trekking", "cooking", "indie music"],
        city="Pune",
        profession="software engineering",
        relationship_intent="life_partnership",
        values=["family", "travel"],
    )
    base.update(kw)
    return ProfileAssistRequest(**base)


def test_fallback_bio_is_deterministic_and_personal():
    req = _req()
    a = fallback_bio(req)
    b = fallback_bio(req)
    assert a == b, "fallback bio must be deterministic"
    assert "Aarav" in a
    assert "Pune" in a
    assert "trekking" in a
    assert len(a) <= 600


def test_fallback_handles_missing_fields():
    req = ProfileAssistRequest(display_name=None, interests=[])
    bio = fallback_bio(req)
    assert isinstance(bio, str) and len(bio) > 0


def test_suggest_without_provider_uses_fallback(monkeypatch):
    # Ensure no provider is configured so suggest() takes the fallback path.
    monkeypatch.delenv("LLM_PROVIDER", raising=False)
    resp = suggest(_req())
    assert resp.source == "fallback"
    assert resp.improved_bio
    assert 1 <= len(resp.tips) <= 3
