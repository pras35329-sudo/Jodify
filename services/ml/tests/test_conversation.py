"""Tests for the guided conversation prompts (F11)."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import conversation as conv  # noqa: E402


def test_fallback_light_uses_shared_interest():
    prompts = conv.fallback_prompts("light", ["trekking", "cooking"])
    assert any("trekking" in p for p in prompts)
    assert 1 <= len(prompts) <= 5


def test_values_stage_includes_36_questions():
    prompts = conv.fallback_prompts("values", [])
    assert any(p in conv.THIRTY_SIX_QUESTIONS for p in prompts)


def test_unknown_stage_defaults_to_light():
    assert conv.fallback_prompts("nonsense", []) == conv.fallback_prompts("light", [])


def test_generate_without_llm_uses_fallback():
    prompts, source = conv.generate_prompts("future", ["films"], use_llm=False)
    assert source == "fallback"
    assert len(prompts) >= 3
