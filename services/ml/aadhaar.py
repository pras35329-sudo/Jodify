"""Aadhaar offline (Secure QR) verification — Phase 17.

Every Aadhaar printout / e-Aadhaar carries a **Secure QR** that UIDAI digitally
signs (RSA-2048 / SHA-256) and that embeds name, DOB, gender, the last 4 digits
and the holder's photo. Checking that signature proves the data was not edited —
real cryptography, no online UIDAI call, no number stored.

This module is **pure** (no database, no network): the web route downloads the
uploaded document + selfie, passes them here, and we return a verdict. The route
then applies the "one Aadhaar, one account" and blocklist checks (which need the
DB) and writes the result.

IMPORTANT — honest scope for the viva:
  * The byte layout below follows the **community-documented** Secure QR format
    (fields delimited by 0xFF, 256-byte RSA signature last, embedded JPEG photo).
    `build_secure_qr_payload()` produces the exact same format, so the decode +
    signature round-trip is genuinely exercised by the tests. The precise field
    offsets of a *real* UIDAI card must be confirmed against UIDAI's spec before
    production use.
  * "Liveness" here is a basic face-present check on a camera selfie, not full
    anti-spoofing.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import zlib
from datetime import date, datetime
from typing import Dict, List, Optional, Tuple

# Text fields in order, as laid out in the Secure QR data section. last4 comes
# from the first 4 chars of reference_id. Keep in sync with build_secure_qr_payload.
TEXT_FIELD_NAMES: List[str] = [
    "indicator", "reference_id", "name", "dob", "gender", "care_of", "district",
    "landmark", "house", "location", "pincode", "post_office", "state", "street",
    "sub_district", "vtc",
]
NUM_TEXT_FIELDS = len(TEXT_FIELD_NAMES)
SIG_LEN = 256  # RSA-2048 signature length in bytes

# Decision thresholds (overridable via env for tuning on the team's own faces).
NAME_MIN_SCORE = float(os.getenv("AADHAAR_NAME_MIN_SCORE", "85"))
FACE_MAX_DISTANCE = float(os.getenv("AADHAAR_FACE_MAX_DISTANCE", "0.45"))
MIN_AGE = 18


# ---------------------------------------------------------------------------
# QR reading (lazy, optional deps so the unit tests need no native libraries)
# ---------------------------------------------------------------------------
def read_qr_text(doc_bytes: bytes, mime: str) -> Optional[str]:
    """Find and decode the Secure QR in an uploaded image or PDF.

    Returns the raw QR payload (a big decimal string) or None if not found.
    """
    images: List[bytes] = []
    if mime == "application/pdf":
        images = _pdf_to_pngs(doc_bytes)
    else:
        images = [doc_bytes]

    for img in images:
        text = _decode_qr_image(img)
        if text:
            return text
    return None


def _pdf_to_pngs(pdf_bytes: bytes, max_pages: int = 2) -> List[bytes]:
    try:
        import io

        import pypdfium2 as pdfium  # type: ignore
    except Exception:
        return []
    out: List[bytes] = []
    try:
        doc = pdfium.PdfDocument(pdf_bytes)
        for i in range(min(len(doc), max_pages)):
            page = doc[i]
            # Render at ~200 DPI so the dense Aadhaar QR is readable.
            bitmap = page.render(scale=200 / 72)
            pil = bitmap.to_pil()
            buf = io.BytesIO()
            pil.save(buf, format="PNG")
            out.append(buf.getvalue())
    except Exception:
        return out
    return out


def _decode_qr_image(img_bytes: bytes) -> Optional[str]:
    try:
        import io

        import zxingcpp  # type: ignore
        from PIL import Image  # type: ignore
    except Exception:
        return None
    try:
        im = Image.open(io.BytesIO(img_bytes)).convert("RGB")
        for scale in (1, 2):  # a second pass upscaled helps blurry phone photos
            probe = im if scale == 1 else im.resize((im.width * 2, im.height * 2))
            results = zxingcpp.read_barcodes(probe)
            for r in results:
                if r.text and r.text.strip():
                    return r.text.strip()
    except Exception:
        return None
    return None


# ---------------------------------------------------------------------------
# Secure QR parsing + signature verification
# ---------------------------------------------------------------------------
def parse_secure_qr(qr_text: str) -> Dict:
    """Decode the Secure QR payload into fields, photo and the signed blob.

    Raises ValueError on anything malformed.
    """
    qr_text = qr_text.strip()
    if not qr_text.isdigit():
        raise ValueError("not a secure-QR payload")
    big = int(qr_text)
    raw = big.to_bytes((big.bit_length() + 7) // 8, "big")
    try:
        raw = zlib.decompress(raw)
    except zlib.error:
        try:
            raw = zlib.decompress(raw, 16 + zlib.MAX_WBITS)  # gzip variant
        except zlib.error as exc:
            raise ValueError("secure-QR decompression failed") from exc

    if len(raw) <= SIG_LEN:
        raise ValueError("payload too short for a signature")
    data_section, signature = raw[:-SIG_LEN], raw[-SIG_LEN:]

    # maxsplit = NUM_TEXT_FIELDS keeps any 0xFF bytes inside the JPEG photo intact.
    parts = data_section.split(b"\xff", NUM_TEXT_FIELDS)
    text_parts = parts[:NUM_TEXT_FIELDS]
    photo = parts[NUM_TEXT_FIELDS] if len(parts) > NUM_TEXT_FIELDS else b""
    fields = {
        name: text_parts[i].decode("utf-8", "replace") if i < len(text_parts) else ""
        for i, name in enumerate(TEXT_FIELD_NAMES)
    }
    return {"fields": fields, "photo": photo, "signed_blob": data_section, "signature": signature}


def _load_public_key():
    """Load UIDAI's Secure-QR public certificate from AADHAAR_UIDAI_CERT_PEM.

    Returns an RSA public key, or None if not configured. Tests monkeypatch this.
    """
    path = os.getenv("AADHAAR_UIDAI_CERT_PEM")
    if not path or not os.path.exists(path):
        return None
    try:
        from cryptography import x509
        from cryptography.hazmat.primitives.serialization import load_pem_public_key

        data = open(path, "rb").read()
        try:
            return x509.load_pem_x509_certificate(data).public_key()
        except Exception:
            return load_pem_public_key(data)
    except Exception:
        return None


def verify_signature(signed_blob: bytes, signature: bytes) -> Optional[bool]:
    """True/False if the UIDAI signature checks out; None if no cert configured."""
    key = _load_public_key()
    if key is None:
        return None
    try:
        from cryptography.hazmat.primitives import hashes
        from cryptography.hazmat.primitives.asymmetric import padding

        key.verify(signature, signed_blob, padding.PKCS1v15(), hashes.SHA256())
        return True
    except Exception:
        return False


# ---------------------------------------------------------------------------
# Field helpers, fingerprint, decision
# ---------------------------------------------------------------------------
def _parse_dob(dob: str) -> Optional[date]:
    for fmt in ("%d-%m-%Y", "%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(dob.strip(), fmt).date()
        except ValueError:
            continue
    # Some cards carry only a birth year.
    s = dob.strip()
    if s.isdigit() and len(s) == 4:
        return date(int(s), 1, 1)
    return None


def age_from_dob(dob_str: str, today: Optional[date] = None) -> Optional[int]:
    d = _parse_dob(dob_str)
    if d is None:
        return None
    today = today or date.today()
    return today.year - d.year - ((today.month, today.day) < (d.month, d.day))


def name_similarity(a: str, b: str) -> float:
    """0–100 similarity, tolerant of word order and initials ('Pramod S.')."""
    a, b = (a or "").strip().lower(), (b or "").strip().lower()
    if not a or not b:
        return 0.0
    try:
        from rapidfuzz import fuzz

        return float(max(fuzz.token_sort_ratio(a, b), fuzz.partial_ratio(a, b)))
    except Exception:
        return 100.0 if a == b else 0.0


def fingerprint(name: str, dob: str, gender: str, last4: str) -> str:
    """Non-reversible HMAC of identity fields. The only Aadhaar value kept > 24h."""
    secret = os.getenv("AADHAAR_FINGERPRINT_SECRET", "").encode() or b"dev-insecure-secret"
    msg = "|".join([(name or "").strip().lower(), (dob or "").strip(),
                    (gender or "").strip().lower(), (last4 or "").strip()]).encode()
    return hmac.new(secret, msg, hashlib.sha256).hexdigest()


def decide(
    *,
    signature_valid: Optional[bool],
    extracted: Dict,
    profile_name: str,
    profile_dob: str,
    face_distance: Optional[float],
    liveness_ok: bool,
    require_face: bool = True,
    today: Optional[date] = None,
) -> Tuple[str, Optional[str], Dict]:
    """Apply the auto-verify rules. Returns (status, fail_reason, checks).

    status is 'verified' only if EVERY check passes. The DB-level checks
    (reused Aadhaar / blocklist) are applied by the caller on top of this.

    require_face=False lets a demo run without DeepFace installed: the photo-vs-
    selfie gate is skipped (liveness is still required). Keep it True in production.
    """
    name = extracted.get("name", "")
    dob = extracted.get("dob", "")
    gender = extracted.get("gender", "")
    age = age_from_dob(dob, today)
    nscore = name_similarity(name, profile_name)
    dob_match = _parse_dob(dob) is not None and _parse_dob(dob) == _parse_dob(profile_dob)

    checks = {
        "signature_valid": signature_valid,
        "age": age,
        "name_score": round(nscore, 2),
        "dob_match": dob_match,
        "face_distance": face_distance,
        "liveness_ok": liveness_ok,
    }

    # Ordered so the user gets the most useful reason first.
    if signature_valid is not True:
        return "rejected", "signature", checks
    if age is None:
        return "rejected", "bad_qr", checks
    if age < MIN_AGE:
        return "rejected", "underage", checks
    if not dob_match:
        return "rejected", "dob", checks
    if nscore < NAME_MIN_SCORE:
        return "rejected", "name", checks
    if not liveness_ok:
        return "rejected", "liveness", checks
    if face_distance is None:
        if require_face:
            return "rejected", "face", checks  # can't confirm the face → not verified
    elif face_distance > FACE_MAX_DISTANCE:
        return "rejected", "face", checks
    return "verified", None, checks


# ---------------------------------------------------------------------------
# Face check (reuses DeepFace via faceverify; graceful when not installed)
# ---------------------------------------------------------------------------
def face_check(selfie_b64: str, qr_photo_bytes: bytes) -> Tuple[Optional[float], bool]:
    """Return (distance, liveness_ok). distance None when DeepFace unavailable."""
    if not qr_photo_bytes:
        return None, False
    try:
        import faceverify

        photo_b64 = base64.b64encode(qr_photo_bytes).decode()
        res = faceverify.verify(selfie_b64, photo_b64)
        if not res.get("available"):
            return None, True  # can't score faces here; liveness handled upstream
        dist = res.get("distance")
        return (float(dist) if dist is not None else None), True
    except Exception:
        return None, False


# ---------------------------------------------------------------------------
# Test / seed helper — builds a payload in the exact format parse_secure_qr reads
# ---------------------------------------------------------------------------
def build_secure_qr_payload(fields: Dict[str, str], photo: bytes, private_key) -> str:
    """Create a signed Secure-QR string for tests/synthetic data.

    `private_key` is a cryptography RSA private key whose public half the test
    installs via _load_public_key monkeypatch.
    """
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import padding

    text = [fields.get(n, "").encode("utf-8") for n in TEXT_FIELD_NAMES]
    data_section = b"\xff".join(text) + b"\xff" + (photo or b"")
    signature = private_key.sign(data_section, padding.PKCS1v15(), hashes.SHA256())
    raw = data_section + signature
    compressed = zlib.compress(raw)
    return str(int.from_bytes(compressed, "big"))
