# Jodify ML service — Hugging Face Spaces (Docker SDK), core-only build.
#
# "Core" = matching, moderation, coach, simulator, readiness, research and
# Aadhaar Secure-QR verification. The heavy optional extras (sentence-transformers
# embeddings, the LiveKit video guard, mediapipe, nudenet, deepface) are NOT
# installed here — the code imports them lazily and degrades gracefully, so the
# image stays small and builds fast on the free tier.
#
# HF Spaces serves the port declared as `app_port` in README.md (7860).

FROM python:3.11-slim

# Run as the non-root user Hugging Face expects (uid 1000) with a writable home.
RUN useradd -m -u 1000 user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HOME=/home/user/.cache

WORKDIR /home/user/app

# Install deps first for layer caching. All core deps ship manylinux wheels, so
# no compiler is needed.
COPY --chown=user requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# App code (owned by the runtime user).
COPY --chown=user . .

USER user
EXPOSE 7860

# Respect $PORT if the platform sets one, else HF's default 7860. Shell form so
# the variable expands.
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-7860}"]
