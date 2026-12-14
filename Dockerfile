# Multi-stage build: Frontend compilation + Python runtime
FROM node:22-alpine AS frontend-builder
WORKDIR /web
COPY web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    AP_CONFIG=/app/.runtime/app.json \
    PATH="/app/.venv/bin:$PATH"

# Install minimal system dependencies for OCR, graphics, and PostgreSQL embedded runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -m -u 1000 appuser

# Install uv for reproducible dependency management
COPY --from=ghcr.io/astral-sh/uv:0.5.21 /uv /bin/uv

# Copy project definition and locked dependencies
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev

# Copy application backend, migrations, and compiled frontend
COPY ap/ ./ap/
COPY migrations/ ./migrations/
COPY README.md ./
COPY --from=frontend-builder /web/dist ./web/dist

RUN mkdir -p /app/.runtime && chown -R appuser:appuser /app

USER appuser

EXPOSE 8765

CMD ["sh", "-c", "python -m ap.bootstrap && exec uvicorn ap.api:app --host 0.0.0.0 --port ${PORT:-8765} --no-access-log"]
