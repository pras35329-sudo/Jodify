"""Jodify ML microservice — FastAPI skeleton (Phase 1).

Only health/readiness endpoints exist for now. Matching, embeddings,
moderation, and the rest of the endpoints in CLAUDE.md §5.3 arrive in
later phases. Keep this file thin; real logic lives in submodules.
"""

from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

import llm
from profile_assist import ProfileAssistRequest, ProfileAssistResponse, suggest

APP_NAME = "jodify-ml"
APP_VERSION = "0.1.0"

app = FastAPI(
    title="Jodify ML Service",
    version=APP_VERSION,
    description="Matching, embeddings, moderation and research endpoints for Jodify.",
)

# Allow the Next.js app (and the HF Spaces preview) to call us during dev.
# Tightened to specific origins before any real deploy.
_allowed_origins = os.getenv("ALLOWED_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in _allowed_origins],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str


@app.get("/", response_model=HealthResponse, tags=["meta"])
def root() -> HealthResponse:
    """Root ping — handy because HF Spaces hits '/' by default."""
    return HealthResponse(status="ok", service=APP_NAME, version=APP_VERSION)


@app.get("/health", response_model=HealthResponse, tags=["meta"])
def health() -> HealthResponse:
    """Liveness check used by the frontend and uptime monitors."""
    return HealthResponse(status="ok", service=APP_NAME, version=APP_VERSION)


@app.post("/profile/assist", response_model=ProfileAssistResponse, tags=["profile"])
def profile_assist(req: ProfileAssistRequest) -> ProfileAssistResponse:
    """AI profile helper (F17): suggest an improved bio + tips.

    Returns a suggestion the user edits before saving — never auto-posts.
    Falls back to a deterministic template when no LLM provider is configured.
    """
    return suggest(req)


@app.get("/llm/status", tags=["meta"])
def llm_status() -> dict:
    """Report which LLM provider (if any) is configured — handy for the demo."""
    return {"provider": llm.provider_label()}


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
