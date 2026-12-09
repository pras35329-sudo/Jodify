"""Tests for the video-call safety guard (Phase 18): gestures, speech, decisions.

All pure logic — no LiveKit, no models. Covers the three detectors and the
warn/end decision engine.
"""

from __future__ import annotations

import gestures
import speech_safety
from guard.decision import GuardDecision


# ---------------------------------------------------------------------------
# Gesture geometry (21 MediaPipe landmarks; y grows downward = image coords)
# ---------------------------------------------------------------------------
def _hand(folded: set) -> list:
    """Build an upright hand at the wrist; each finger extended unless in `folded`.

    Fingers point up (small y). A folded finger's tip is pulled back near the wrist.
    """
    wrist = (0.5, 1.0)
    lm = [wrist] * 21
    # (pip_y, tip_y) for extended fingers; folded tips sit below their pip (closer to wrist).
    layout = {
        "thumb": (4, 2, 0.80, 0.70),
        "index": (6, 8, 0.55, 0.30),
        "middle": (10, 12, 0.50, 0.20),
        "ring": (14, 16, 0.55, 0.30),
        "pinky": (18, 20, 0.60, 0.40),
    }
    for f, (pip_i, tip_i, pip_y, tip_y) in layout.items():
        lm[pip_i] = (0.5, pip_y)
        lm[tip_i] = (0.5, pip_y + 0.12) if f in folded else (0.5, tip_y)  # folded tip below pip
    return lm


def test_middle_finger_detected():
    hand = _hand(folded={"index", "ring", "pinky", "thumb"})  # only middle up
    assert gestures.is_middle_finger(hand) is True


def test_open_hand_not_flagged():
    hand = _hand(folded=set())  # all extended
    assert gestures.is_middle_finger(hand) is False


def test_fist_not_flagged():
    hand = _hand(folded={"index", "middle", "ring", "pinky", "thumb"})
    assert gestures.is_middle_finger(hand) is False


def test_pointing_index_not_flagged():
    hand = _hand(folded={"middle", "ring", "pinky", "thumb"})  # index up, middle down
    assert gestures.is_middle_finger(hand) is False


def test_detect_scans_multiple_hands():
    ok_hand = _hand(folded=set())
    rude = _hand(folded={"index", "ring", "pinky", "thumb"})
    found, which = gestures.detect_obscene_gestures([ok_hand, rude])
    assert found and which == "middle_finger"


def test_too_few_landmarks_is_safe():
    assert gestures.is_middle_finger([(0, 0)] * 5) is False


# ---------------------------------------------------------------------------
# Speech word list (EN / HI / MR, Roman + Devanagari)
# ---------------------------------------------------------------------------
def test_wordlist_flags_english():
    assert speech_safety.check_wordlist("you are such a bitch")["abusive"] is True


def test_wordlist_flags_hindi_roman_severe():
    r = speech_safety.check_wordlist("tu madarchod hai")
    assert r["abusive"] and r["severe"]


def test_wordlist_flags_devanagari():
    assert speech_safety.check_wordlist("तू रंडी आहेस")["abusive"] is True


def test_wordlist_clean_sentence():
    r = speech_safety.check_wordlist("let's meet for coffee this weekend")
    assert r["abusive"] is False and r["severe"] is False


def test_wordlist_no_substring_false_positive():
    # 'dick' must not match inside 'dictionary'; 'randi' not inside 'grand'.
    assert speech_safety.check_wordlist("I read the dictionary on a grand tour")["abusive"] is False


def test_classify_muril_off_uses_wordlist():
    r = speech_safety.classify("you bitch", use_llm=False, use_muril=False)
    assert r["abusive"] and r["source"] == "wordlist"


# ---------------------------------------------------------------------------
# Decision engine
# ---------------------------------------------------------------------------
def test_nudity_needs_two_of_three_frames():
    d = GuardDecision()
    assert d.on_nudity_frame(True).end_call is False      # 1/1
    assert d.on_nudity_frame(False).end_call is False     # 1/2
    act = d.on_nudity_frame(True)                          # 2/3 → end
    assert act.end_call and act.kind == "nudity" and act.sanction is True


def test_single_nudity_frame_does_not_end():
    d = GuardDecision()
    d.on_nudity_frame(True)
    d.on_nudity_frame(False)
    assert d.on_nudity_frame(False).end_call is False


def test_gesture_three_in_window_ends_no_sanction():
    d = GuardDecision()
    assert d.on_gesture_frame(True, 0.0).end_call is False
    assert d.on_gesture_frame(True, 1.0).end_call is False
    act = d.on_gesture_frame(True, 2.0)
    assert act.end_call and act.kind == "gesture" and act.sanction is False


def test_gesture_spread_out_does_not_end():
    d = GuardDecision()
    d.on_gesture_frame(True, 0.0)
    d.on_gesture_frame(True, 3.0)
    assert d.on_gesture_frame(True, 10.0).end_call is False  # first two aged out


def test_abuse_warns_then_ends():
    d = GuardDecision()
    first = d.on_speech(abusive=True, severe=False)
    assert first.warn and not first.end_call
    second = d.on_speech(abusive=True, severe=False)
    assert second.end_call and second.sanction is True


def test_severe_abuse_ends_immediately():
    d = GuardDecision()
    act = d.on_speech(abusive=True, severe=True)
    assert act.end_call and act.sanction is True


def test_no_action_after_ended():
    d = GuardDecision()
    d.on_speech(abusive=True, severe=True)  # ends
    assert d.on_nudity_frame(True).end_call is False  # already ended → noop
