"""Shared test setup: tests never call a real LLM (no network, no free-tier quota).

Tests that exercise the LLM layer switch it back on and fake llm.generate.
"""

import pytest


@pytest.fixture(autouse=True)
def _no_real_llm_moderation(monkeypatch):
    monkeypatch.setenv("MODERATION_LLM", "off")
