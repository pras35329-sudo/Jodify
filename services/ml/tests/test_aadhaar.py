"""Tests for the Aadhaar Secure-QR verification (aadhaar.py).

These exercise the real decode + RSA signature path using a locally generated
test key (we monkeypatch the UIDAI cert loader to our test public key), plus the
decision rules. No real Aadhaar data is used.
"""

from __future__ import annotations

from datetime import date

import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

import aadhaar


@pytest.fixture(scope="module")
def keypair():
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return priv, priv.public_key()


@pytest.fixture
def signed_qr(keypair, monkeypatch):
    """A valid signed Secure-QR for an adult, with the loader pointed at our key."""
    priv, pub = keypair
    monkeypatch.setattr(aadhaar, "_load_public_key", lambda: pub)
    fields = {
        "indicator": "2",
        "reference_id": "1234" + "20240101120000000",
        "name": "Pramod Sirsath",
        "dob": "15-08-1998",
        "gender": "M",
        "state": "Maharashtra",
        "vtc": "Pune",
    }
    photo = b"\xff\xd8\xff\xe0JFIF-fake-photo\xff\xd9"  # bytes incl. 0xFF to test the split
    qr = aadhaar.build_secure_qr_payload(fields, photo, priv)
    return qr, fields, photo


def test_parse_and_verify_valid(signed_qr):
    qr, fields, photo = signed_qr
    parsed = aadhaar.parse_secure_qr(qr)
    assert parsed["fields"]["name"] == "Pramod Sirsath"
    assert parsed["fields"]["dob"] == "15-08-1998"
    assert parsed["fields"]["reference_id"].startswith("1234")
    assert parsed["photo"] == photo  # 0xFF inside the JPEG survived the split
    assert aadhaar.verify_signature(parsed["signed_blob"], parsed["signature"]) is True


def test_tampered_payload_fails_signature(signed_qr, keypair):
    qr, _, _ = signed_qr
    parsed = aadhaar.parse_secure_qr(qr)
    # Flip one byte of the signed data → signature must no longer verify.
    bad = bytearray(parsed["signed_blob"])
    bad[5] ^= 0x01
    assert aadhaar.verify_signature(bytes(bad), parsed["signature"]) is False


def test_no_cert_configured_returns_none(monkeypatch):
    monkeypatch.setattr(aadhaar, "_load_public_key", lambda: None)
    assert aadhaar.verify_signature(b"data", b"sig") is None


def test_decide_accepts_matching_adult():
    extracted = {"name": "Pramod Sirsath", "dob": "15-08-1998", "gender": "M"}
    status, reason, checks = aadhaar.decide(
        signature_valid=True, extracted=extracted,
        profile_name="Pramod Sirsath", profile_dob="1998-08-15",
        face_distance=0.30, liveness_ok=True, today=date(2026, 1, 1),
    )
    assert status == "verified" and reason is None
    assert checks["name_score"] >= 99


def test_decide_rejects_underage():
    extracted = {"name": "Riya Patil", "dob": "01-01-2012", "gender": "F"}
    status, reason, _ = aadhaar.decide(
        signature_valid=True, extracted=extracted,
        profile_name="Riya Patil", profile_dob="2012-01-01",
        face_distance=0.2, liveness_ok=True, today=date(2026, 1, 1),
    )
    assert status == "rejected" and reason == "underage"


def test_decide_rejects_dob_mismatch():
    extracted = {"name": "Riya Patil", "dob": "01-01-1995", "gender": "F"}
    status, reason, _ = aadhaar.decide(
        signature_valid=True, extracted=extracted,
        profile_name="Riya Patil", profile_dob="1996-01-01",
        face_distance=0.2, liveness_ok=True,
    )
    assert status == "rejected" and reason == "dob"


def test_decide_rejects_name_mismatch():
    extracted = {"name": "Someone Else", "dob": "01-01-1995", "gender": "F"}
    status, reason, _ = aadhaar.decide(
        signature_valid=True, extracted=extracted,
        profile_name="Riya Patil", profile_dob="1995-01-01",
        face_distance=0.2, liveness_ok=True,
    )
    assert status == "rejected" and reason == "name"


def test_decide_rejects_bad_signature_first():
    extracted = {"name": "Riya Patil", "dob": "01-01-1995", "gender": "F"}
    status, reason, _ = aadhaar.decide(
        signature_valid=False, extracted=extracted,
        profile_name="Riya Patil", profile_dob="1995-01-01",
        face_distance=0.2, liveness_ok=True,
    )
    assert status == "rejected" and reason == "signature"


def test_decide_rejects_face_mismatch():
    extracted = {"name": "Riya Patil", "dob": "01-01-1995", "gender": "F"}
    status, reason, _ = aadhaar.decide(
        signature_valid=True, extracted=extracted,
        profile_name="Riya Patil", profile_dob="1995-01-01",
        face_distance=0.9, liveness_ok=True,
    )
    assert status == "rejected" and reason == "face"


def test_name_similarity_tolerates_initials():
    assert aadhaar.name_similarity("Pramod S", "Pramod Sirsath") >= 85
    assert aadhaar.name_similarity("Uday Waghmare", "Waghmare Uday") >= 95
    assert aadhaar.name_similarity("Riya Patil", "Amit Kumar") < 60


def test_fingerprint_stable_and_unique():
    a = aadhaar.fingerprint("Pramod Sirsath", "15-08-1998", "M", "1234")
    b = aadhaar.fingerprint("pramod sirsath", "15-08-1998", "M", "1234")  # case-insensitive
    c = aadhaar.fingerprint("Pramod Sirsath", "15-08-1998", "M", "9999")
    assert a == b          # same identity → same fingerprint
    assert a != c          # different Aadhaar → different fingerprint
    assert len(a) == 64    # sha256 hex
