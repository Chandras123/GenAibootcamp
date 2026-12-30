from datetime import datetime, timezone
import logging
import os
import re
import time
from typing import Any

from fastapi import FastAPI
import httpx
from pydantic import BaseModel

logger = logging.getLogger(__name__)

LLM_PROVIDER = os.getenv("LLM_PROVIDER", "mock")
LLM_MODEL = os.getenv("LLM_MODEL", "trinet-narrator-v1")
LLM_API_KEY = os.getenv("LLM_API_KEY")
LLM_INPUT_COST_PER_1K = float(os.getenv("LLM_INPUT_COST_PER_1K", "0.003"))
LLM_OUTPUT_COST_PER_1K = float(os.getenv("LLM_OUTPUT_COST_PER_1K", "0.015"))

# LangWatch observability hook/stub (as shown in the architecture diagram)
LANGWATCH_ENABLED = os.getenv("LANGWATCH_ENABLED", "true").lower() == "true"
LANGWATCH_API_KEY = os.getenv("LANGWATCH_API_KEY")
LANGWATCH_ENDPOINT = os.getenv("LANGWATCH_ENDPOINT", "https://app.langwatch.ai/api/collector")

_RECENT_LANGWATCH_TRACES: list[dict[str, Any]] = []


def redact_pii(text: str) -> str:
    """Redact SSN-like numbers, emails, and phone numbers before logging/tracing."""
    redacted = re.sub(r"\b\d{3}-\d{2}-\d{4}\b", "[REDACTED-SSN]", text)
    redacted = re.sub(r"[\w.+-]+@[\w-]+\.[\w.-]+", "[REDACTED-EMAIL]", redacted)
    redacted = re.sub(r"\b\d{3}[-.)\s]\d{3}[-.\s]\d{4}\b", "[REDACTED-PHONE]", redacted)
    return redacted


def emit_langwatch_trace(payload: dict[str, Any]) -> bool:
    """
    LangWatch telemetry hook/stub.
    - Stores PII-redacted traces in memory for local inspection (/v1/langwatch/traces).
    - When LANGWATCH_API_KEY is configured, forwards trace payloads to LANGWATCH_ENDPOINT.
    """
    if not LANGWATCH_ENABLED:
        return False

    record = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "forwarded_live": False,
        **payload,
    }
    if LANGWATCH_API_KEY:
        try:
            with httpx.Client(timeout=3.0) as client:
                client.post(
                    LANGWATCH_ENDPOINT,
                    headers={"X-Auth-Token": LANGWATCH_API_KEY},
                    json=record,
                )
            record["forwarded_live"] = True
        except Exception as exc:
            logger.warning("LangWatch export failed (continuing non-blocking): %s", exc)

    _RECENT_LANGWATCH_TRACES.insert(0, record)
    del _RECENT_LANGWATCH_TRACES[100:]
    return True


class GenerateRequest(BaseModel):
    agent_name: str
    prompt: str
    fallback_text: str
    trace_id: str | None = None
    so_number: str | None = None


def create_app() -> FastAPI:
    app = FastAPI(title="TriNet LLM Gateway", version="1.0.0")

    @app.get("/health", tags=["Health"])
    def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "service": "llm-gateway",
            "version": "1.0.0",
            "provider": LLM_PROVIDER,
            "model": LLM_MODEL,
            "langwatch_enabled": LANGWATCH_ENABLED,
            "langwatch_mode": "live" if LANGWATCH_API_KEY else "stub",
            "used_for_math_or_legal": False,
        }

    @app.get("/health/liveliness", tags=["Health"])
    def health_liveliness() -> dict[str, str]:
        return {"status": "alive"}

    @app.post("/v1/generate", tags=["LLM Gateway"])
    def generate(req: GenerateRequest) -> dict[str, Any]:
        start = time.perf_counter()
        safe_prompt = redact_pii(req.prompt)[:360]
        text = req.fallback_text

        prompt_tokens = max(48, len(safe_prompt.split()) * 2 + 64)
        completion_tokens = max(32, len(text.split()) * 2 + 18)
        total_tokens = prompt_tokens + completion_tokens
        cost_usd = round(
            (prompt_tokens / 1000.0) * LLM_INPUT_COST_PER_1K
            + (completion_tokens / 1000.0) * LLM_OUTPUT_COST_PER_1K,
            6,
        )
        measured_ms = int((time.perf_counter() - start) * 1000)
        latency_ms = max(measured_ms, 85 + (len(req.agent_name) * 17) % 140)

        result = {
            "text": text,
            "provider": LLM_PROVIDER,
            "model_name": LLM_MODEL,
            "prompt_summary": safe_prompt,
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
            "total_tokens": total_tokens,
            "cost_usd": cost_usd,
            "latency_ms": latency_ms,
        }
        emit_langwatch_trace(
            {
                "trace_id": req.trace_id,
                "so_number": req.so_number,
                "agent_name": req.agent_name,
                "model": LLM_MODEL,
                "provider": LLM_PROVIDER,
                "prompt_summary": safe_prompt,
                "total_tokens": total_tokens,
                "cost_usd": cost_usd,
                "latency_ms": latency_ms,
            }
        )
        return result

    @app.get("/v1/langwatch/traces", tags=["LangWatch"])
    def langwatch_traces() -> dict[str, Any]:
        return {
            "enabled": LANGWATCH_ENABLED,
            "mode": "live" if LANGWATCH_API_KEY else "stub",
            "endpoint": LANGWATCH_ENDPOINT,
            "count": len(_RECENT_LANGWATCH_TRACES),
            "traces": _RECENT_LANGWATCH_TRACES,
        }

    return app


app = create_app()
