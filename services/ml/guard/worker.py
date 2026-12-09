"""LiveKit room worker for the AI safety guard (Phase 18).

The guard joins each live call as a hidden participant, samples both video
streams (1 fps) and audio, runs the detectors (NudeNet, MediaPipe gesture,
speech → text → abuse), and on a violation ends the call, saves only the 30 s
evidence span, raises a *temporary* sanction (pending admin review) and records
it. It never bans permanently — that's the admin's call.

HEAVY / RUNTIME-ONLY: this module needs the `livekit` SDK and a running LiveKit
server, plus NudeNet / MediaPipe for real detection. All of that is imported
lazily so the ML service still starts without them, and so the rest of the test
suite doesn't depend on them. The decision rules, gesture geometry and speech
classifier are unit-tested separately (tests/test_call_guard.py); this file is
the plumbing that wires them to live media and cannot run without a media server.

Env: LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET.
"""

from __future__ import annotations

import asyncio
import io
import logging
import os
import time
from collections import deque
from datetime import datetime, timezone
from typing import Deque, Dict, Optional, Tuple

import gestures
import speech_safety
from guard.decision import Action, GuardDecision

log = logging.getLogger("guard")
if not log.handlers:
    _h = logging.StreamHandler()
    _h.setFormatter(logging.Formatter("%(asctime)s GUARD %(levelname)s %(message)s"))
    log.addHandler(_h)
    log.setLevel(logging.INFO)
    log.propagate = False

# call_id -> {"task": Task, "stop": asyncio.Event}
_RUNNING: Dict[str, dict] = {}

CONNECT_TIMEOUT_S = 15.0

FRAME_SAMPLE_HZ = float(os.getenv("GUARD_FRAME_HZ", "1"))
NUDITY_THRESHOLD = float(os.getenv("GUARD_NUDITY_THRESHOLD", "0.6"))
EVIDENCE_SECONDS = 30
EXPOSED_CLASSES = {
    "FEMALE_GENITALIA_EXPOSED", "MALE_GENITALIA_EXPOSED",
    "FEMALE_BREAST_EXPOSED", "BUTTOCKS_EXPOSED", "ANUS_EXPOSED",
}


def guard_available() -> Optional[str]:
    """None if the guard can actually run, else a human reason why not.

    Used so the web app knows whether a call is genuinely monitored rather than
    scheduling a watcher task that would die on a missing dependency / config.
    """
    for var in ("LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"):
        if not os.getenv(var):
            return f"{var} not set"
    try:
        import livekit  # noqa: F401
    except Exception:
        return "livekit SDK not installed"
    return None


async def start_guard(call_id: str, room_name: str, user_a: str, user_b: str) -> bool:
    """Launch the guard for a call if not already running.

    Raises RuntimeError if the guard can't run, so the caller can refuse to let
    an unmonitored call connect (the endpoint turns this into HTTP 503).
    """
    reason = guard_available()
    if reason:
        raise RuntimeError(reason)
    existing = _RUNNING.get(call_id)
    if existing and not existing["task"].done():
        return True
    stop = asyncio.Event()
    task = asyncio.create_task(_run(call_id, room_name, {user_a, user_b}, stop))
    _RUNNING[call_id] = {"task": task, "stop": stop}
    return True


async def stop_guard(call_id: str) -> bool:
    """Stop a guard GRACEFULLY.

    We never cancel the task: cancelling mid-connect can crash the LiveKit FFI
    (a Rust panic that would abort the whole process). Instead we set a stop
    flag and let `_run` disconnect the room cleanly, then wait for it to finish.
    """
    entry = _RUNNING.get(call_id)
    if not entry:
        return False
    entry["stop"].set()
    try:
        await asyncio.wait_for(asyncio.shield(entry["task"]), timeout=CONNECT_TIMEOUT_S + 5)
    except Exception:
        pass
    _RUNNING.pop(call_id, None)
    return True


async def _run(call_id: str, room_name: str, participants: set, stop: "asyncio.Event") -> None:
    """Connect to the room and watch every participant's tracks.

    Any failure is contained here (logged, room disconnected) so a single bad
    call can never bring down the ML service.
    """
    from livekit import api, rtc  # lazy: needs the livekit SDK

    url = os.environ["LIVEKIT_URL"]
    key = os.environ["LIVEKIT_API_KEY"]
    secret = os.environ["LIVEKIT_API_SECRET"]

    # A hidden subscriber token — the guard publishes nothing.
    token = (
        api.AccessToken(key, secret)
        .with_identity(f"guard-{call_id}")
        .with_name("Safety guard")
        .with_grants(api.VideoGrants(room_join=True, room=room_name, can_subscribe=True, can_publish=False, hidden=True))
        .to_jwt()
    )

    room = rtc.Room()
    loop = asyncio.get_event_loop()
    # Per-participant decision state + rolling evidence buffer.
    state: Dict[str, GuardDecision] = {}
    buffers: Dict[str, Deque[Tuple[float, bytes]]] = {}

    def _spawn(coro) -> None:
        """Schedule a coroutine on the guard's loop, even if the SDK fired the
        event from another thread."""
        try:
            asyncio.get_running_loop()
            asyncio.create_task(coro)
        except RuntimeError:
            asyncio.run_coroutine_threadsafe(coro, loop)

    async def end_call(offender: str, action: Action, transcript: str = "") -> None:
        try:
            await _handle_violation(call_id, room_name, offender, action, buffers.get(offender), transcript)
        except Exception:
            log.exception("guard: handling violation failed")
        try:
            lkapi = api.LiveKitAPI(url, key, secret)
            await lkapi.room.delete_room(api.DeleteRoomRequest(room=room_name))
            await lkapi.aclose()
        except Exception:
            log.exception("guard: deleting room failed")
        finally:
            stop.set()  # tell _run's main loop to disconnect and exit

    @room.on("track_subscribed")
    def _on_track(track, publication, participant):  # noqa: ANN001
        try:
            ident = participant.identity
            log.info("track_subscribed: kind=%s from=%s", track.kind, ident)
            if ident.startswith("guard-"):
                return
            state.setdefault(ident, GuardDecision())
            buffers.setdefault(ident, deque())
            if track.kind == rtc.TrackKind.KIND_VIDEO:
                _spawn(_watch_video(rtc, track, ident, state, buffers, end_call))
            elif track.kind == rtc.TrackKind.KIND_AUDIO:
                _spawn(_watch_audio(rtc, track, ident, state, buffers, end_call))
        except Exception:
            log.exception("guard: _on_track failed")

    @room.on("participant_connected")
    def _on_join(p):  # noqa: ANN001
        log.info("participant_connected: %s", getattr(p, "identity", "?"))

    @room.on("track_published")
    def _on_pub(publication, participant):  # noqa: ANN001
        log.info("track_published: %s by %s", getattr(publication, "kind", "?"),
                 getattr(participant, "identity", "?"))

    try:
        # The SDK's connect() has its own timeout. Do NOT wrap it in wait_for:
        # a wait_for timeout cancels the inner coroutine mid-connect, which can
        # crash the LiveKit FFI (Rust panic → whole process aborts).
        await room.connect(url, token, rtc.RoomOptions(auto_subscribe=True))
        log.info("guard: connected to room %s", room_name)
    except Exception as e:
        log.warning("guard: could not connect to room %s: %s", room_name, e)
        try:
            await room.disconnect()
        except Exception:
            pass
        _RUNNING.pop(call_id, None)
        return

    # Subscribe to tracks of participants already in the room (connect may have
    # happened after they published; track_subscribed won't re-fire for those).
    try:
        for p in room.remote_participants.values():
            log.info("guard: existing participant %s with %d track(s)",
                     p.identity, len(p.track_publications))
            for pub in p.track_publications.values():
                track = getattr(pub, "track", None)
                if track is not None:
                    _on_track(track, pub, p)
                elif hasattr(pub, "set_subscribed"):
                    pub.set_subscribed(True)
    except Exception:
        log.exception("guard: enumerating existing participants failed")

    try:
        # Stay until the call ends (a violation, or stop_guard / the web app).
        while not stop.is_set():
            await asyncio.sleep(0.5)
    except Exception:
        log.exception("guard: run loop error")
    finally:
        try:
            await room.disconnect()
        except Exception:
            pass
        _RUNNING.pop(call_id, None)


async def _watch_video(rtc, track, ident, state, buffers, end_call) -> None:  # noqa: ANN001
    """Sample ~1 fps; run NudeNet + gesture; keep a rolling 30 s JPEG buffer."""
    stream = rtc.VideoStream(track)
    last = 0.0
    frames = 0
    log.info("guard: video watch started for %s", ident)
    try:
        async for ev in stream:
            now = time.time()
            if now - last < 1.0 / FRAME_SAMPLE_HZ:
                continue
            last = now
            try:
                # LiveKit frames are I420 (YUV); convert to RGBA before decoding.
                rgba = ev.frame.convert(rtc.VideoBufferType.RGBA)
                jpeg = _rgba_to_jpeg(bytes(rgba.data), rgba.width, rgba.height)
            except Exception:
                log.debug("guard: frame decode failed", exc_info=True)
                continue
            frames += 1
            _push_evidence(buffers[ident], now, jpeg)

            exposed = _nudity_exposed(jpeg)
            is_g, _ = _gesture_in_frame(jpeg)
            if frames <= 3 or frames % 5 == 0 or is_g or exposed:
                log.info("guard[%s] frame #%d: gesture=%s nudity=%s", ident, frames, is_g, exposed)

            act = state[ident].on_nudity_frame(exposed)
            if act.end_call:
                log.info("guard[%s]: ending call for nudity", ident)
                await end_call(ident, act)
                return

            act = state[ident].on_gesture_frame(is_g, now)
            if act.end_call:
                log.info("guard[%s]: ending call for gesture", ident)
                await end_call(ident, act)
                return
    except Exception:
        log.exception("guard: video watch ended for %s", ident)
    finally:
        try:
            await stream.aclose()
        except Exception:
            pass


async def _watch_audio(rtc, track, ident, state, buffers, end_call) -> None:  # noqa: ANN001
    """Buffer ~4 s of PCM, transcribe (Groq Whisper), check for abuse."""
    stream = rtc.AudioStream(track)
    pcm = bytearray()
    sample_rate, channels = 48000, 1
    t0 = time.time()
    log.info("guard: audio watch started for %s", ident)
    try:
        async for ev in stream:
            f = ev.frame
            sample_rate, channels = f.sample_rate, f.num_channels
            pcm += bytes(f.data)
            if time.time() - t0 < 4.0:
                continue
            wav = _pcm_to_wav(bytes(pcm), sample_rate, channels)
            pcm = bytearray()
            t0 = time.time()

            text = transcribe(wav)
            log.info("guard[%s] heard: %r", ident, (text or "")[:120])
            if not text:
                continue
            verdict = speech_safety.classify(text, use_llm=True, use_muril=True)
            log.info("guard[%s] speech verdict: %s", ident, verdict)
            act = state[ident].on_speech(verdict["abusive"], verdict["severe"])
            if act.end_call:
                await end_call(ident, act, transcript=text)
                return
    except Exception:
        log.exception("guard: audio watch ended for %s", ident)
    finally:
        try:
            await stream.aclose()
        except Exception:
            pass


# ---------------------------------------------------------------------------
# Detector shims (lazy; reuse the project's existing models where possible)
# ---------------------------------------------------------------------------
def _rgba_to_jpeg(data: bytes, w: int, h: int) -> bytes:
    from PIL import Image

    img = Image.frombuffer("RGBA", (w, h), data, "raw", "RGBA", 0, 1).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=70)
    return buf.getvalue()


def _pcm_to_wav(pcm: bytes, sample_rate: int, channels: int) -> bytes:
    import wave

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(max(1, channels))
        w.setsampwidth(2)  # LiveKit audio is 16-bit PCM
        w.setframerate(sample_rate)
        w.writeframes(pcm)
    return buf.getvalue()


def _nudity_exposed(jpeg: bytes) -> bool:
    """True if an exposed intimate-part class scores above threshold."""
    try:
        from nudenet import NudeDetector  # type: ignore

        global _nude
        try:
            _nude  # type: ignore
        except NameError:
            _nude = NudeDetector()  # noqa: F841
        import tempfile

        with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as f:
            f.write(jpeg)
            path = f.name
        for det in _nude.detect(path):
            if det.get("class") in EXPOSED_CLASSES and det.get("score", 0) >= NUDITY_THRESHOLD:
                return True
    except Exception:
        return False
    return False


HAND_MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
    "hand_landmarker/float16/1/hand_landmarker.task"
)

_hand_landmarker = None  # cached mediapipe Tasks HandLandmarker


def _hand_model_path() -> str:
    """Local path to the HandLandmarker model, downloaded on first use."""
    override = os.getenv("GUARD_HAND_MODEL")
    if override:
        return override
    models = os.path.join(os.path.dirname(__file__), os.pardir, "models")
    os.makedirs(models, exist_ok=True)
    path = os.path.join(models, "hand_landmarker.task")
    if not os.path.exists(path):
        import urllib.request

        log.info("guard: downloading hand_landmarker model …")
        urllib.request.urlretrieve(HAND_MODEL_URL, path)
    return path


def _get_hand_landmarker():
    """Create (once) a mediapipe Tasks HandLandmarker in IMAGE mode.

    Uses the current Tasks API — the legacy `mp.solutions.hands` module was
    removed in mediapipe 1.x (and pins numpy<2 / protobuf<5, which conflicts
    with the rest of the stack).
    """
    global _hand_landmarker
    if _hand_landmarker is None:
        from mediapipe.tasks.python import vision
        from mediapipe.tasks.python.core.base_options import BaseOptions

        opts = vision.HandLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=_hand_model_path()),
            num_hands=2,
            running_mode=vision.RunningMode.IMAGE,
        )
        _hand_landmarker = vision.HandLandmarker.create_from_options(opts)
    return _hand_landmarker


def _gesture_in_frame(jpeg: bytes) -> Tuple[bool, str]:
    """Run MediaPipe Hand Landmarker and check for the obscene gesture."""
    try:
        import numpy as np
        from PIL import Image

        import mediapipe as mp  # type: ignore

        arr = np.array(Image.open(io.BytesIO(jpeg)).convert("RGB"))
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=arr)
        res = _get_hand_landmarker().detect(mp_image)
        hands = [[(p.x, p.y) for p in hand] for hand in (res.hand_landmarks or [])]
        return gestures.detect_obscene_gestures(hands)
    except Exception:
        log.debug("guard: gesture check skipped", exc_info=True)
        return False, ""


def transcribe(wav_bytes: bytes) -> str:
    """Speech → text via Groq Whisper (free tier, multilingual EN/HI/MR).

    Uses the existing GROQ_API_KEY. Returns "" if unset or on any error, so the
    guard keeps watching video even when transcription is unavailable.
    """
    key = os.getenv("GROQ_API_KEY")
    if not key:
        return ""
    model = os.getenv("GUARD_STT_MODEL", "whisper-large-v3-turbo")
    try:
        import httpx

        r = httpx.post(
            "https://api.groq.com/openai/v1/audio/transcriptions",
            headers={"Authorization": f"Bearer {key}"},
            files={"file": ("audio.wav", wav_bytes, "audio/wav")},
            data={"model": model, "response_format": "json", "temperature": "0"},
            timeout=30,
        )
        if r.status_code == 200:
            return (r.json().get("text") or "").strip()
        log.warning("guard: STT %s %s", r.status_code, r.text[:200])
    except Exception:
        log.exception("guard: STT failed")
    return ""


# ---------------------------------------------------------------------------
# Evidence + sanction (service role; the guard is not an admin, so it writes the
# temporary sanction directly — the admin reviews it later)
# ---------------------------------------------------------------------------
def _push_evidence(buf: Deque[Tuple[float, bytes]], now: float, jpeg: bytes) -> None:
    buf.append((now, jpeg))
    while buf and now - buf[0][0] > EVIDENCE_SECONDS:
        buf.popleft()


async def _handle_violation(call_id, room_name, offender, action: Action, buf, transcript: str) -> None:  # noqa: ANN001
    """Save evidence, raise a temporary sanction, record the violation."""
    try:
        import db

        sb = db.service_client()
    except Exception:
        return

    # Upload the rolling-buffer frames (offender only).
    evidence_path = None
    if buf:
        ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S")
        base = f"{offender}/{call_id}-{ts}"
        try:
            for i, (_, jpeg) in enumerate(list(buf)):
                sb.storage.from_("call-evidence").upload(f"{base}/frame_{i:03d}.jpg", jpeg,
                                                         {"content-type": "image/jpeg"})
            evidence_path = base
        except Exception:
            evidence_path = None

    sanction_id = None
    if action.sanction:
        try:
            row = (
                sb.table("user_sanctions")
                .insert({
                    "user_id": offender,
                    "kind": "temporary_pending_review",
                    "source": "ai_call",
                    "status": "active",
                    "reason": action.reason,
                })
                .execute()
                .data
            )
            sanction_id = row[0]["id"] if row else None
            # Block login until the admin reviews (no auto-expiry).
            sb.auth.admin.update_user_by_id(offender, {"ban_duration": "876000h"})
        except Exception:
            sanction_id = None

    try:
        sb.table("call_violations").insert({
            "call_id": call_id,
            "offender_id": offender,
            "kind": action.kind,
            "scores": {"reason": action.reason},
            "transcript": transcript or None,
            "evidence_path": evidence_path,
            "span_end": datetime.now(timezone.utc).isoformat(),
            "sanction_id": sanction_id,
        }).execute()
        sb.table("calls").update({
            "status": "ended",
            "end_reason": "safety_guard",
            "ended_at": datetime.now(timezone.utc).isoformat(),
        }).eq("id", call_id).execute()
    except Exception:
        pass
