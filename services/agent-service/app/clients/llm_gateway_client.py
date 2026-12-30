from contextvars import ContextVar
from dataclasses import dataclass
import logging
import os
import re
import time

import httpx

logger = logging.getLogger(__name__)

LLM_GATEWAY_URL = os.getenv(
    "LLM_GATEWAY_URL",
    os.getenv("LLMGATEWAY_SERVICE_URL", "http://localhost:4000"),
)

current_trace_id: ContextVar[str | None] = ContextVar("current_trace_id", default=None)
current_so_number: ContextVar[str | None] = ContextVar("current_so_number", default=None)


def redact_pii(text: str) -> str:
    """Redact SSN-like numbers, emails, and phone numbers before logging/tracing."""
    redacted = re.sub(r"\b\d{3}-\d{2}-\d{4}\b", "[REDACTED-SSN]", text)
    redacted = re.sub(r"[\w.+-]+@[\w-]+\.[\w.-]+", "[REDACTED-EMAIL]", redacted)
    redacted = re.sub(r"\b\d{3}[-.)\s]\d{3}[-.\s]\d{4}\b", "[REDACTED-PHONE]", redacted)
    return redacted


@dataclass
class LLMResult:
    text: str
    provider: str
    model_name: str
    prompt_summary: str
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    cost_usd: float
    latency_ms: int


class LLMGatewayClient:
    """HTTP client calling llm-gateway (with local deterministic fallback)."""

    def generate_narrative(
        self,
        agent_name: str,
        prompt: str,
        fallback_text: str,
        *,
        trace_id: str | None = None,
        so_number: str | None = None,
    ) -> LLMResult:
        try:
            with httpx.Client(timeout=5.0) as client:
                resp = client.post(
                    f"{LLM_GATEWAY_URL.rstrip('/')}/v1/generate",
                    json={
                        "agent_name": agent_name,
                        "prompt": prompt,
                        "fallback_text": fallback_text,
                        "trace_id": trace_id or current_trace_id.get(),
                        "so_number": so_number or current_so_number.get(),
                    },
                )
                resp.raise_for_status()
                d = resp.json()
                return LLMResult(
                    text=d["text"],
                    provider=d["provider"],
                    model_name=d["model_name"],
                    prompt_summary=d["prompt_summary"],
                    prompt_tokens=d["prompt_tokens"],
                    completion_tokens=d["completion_tokens"],
                    total_tokens=d["total_tokens"],
                    cost_usd=d["cost_usd"],
                    latency_ms=d["latency_ms"],
                )
        except Exception as exc:
            logger.debug("LLM gateway unavailable, using local fallback: %s", exc)
            start = time.perf_counter()
            safe_prompt = redact_pii(prompt)[:360]
            prompt_tokens = max(48, len(safe_prompt.split()) * 2 + 64)
            completion_tokens = max(32, len(fallback_text.split()) * 2 + 18)
            total_tokens = prompt_tokens + completion_tokens
            cost_usd = round((prompt_tokens / 1000.0) * 0.003 + (completion_tokens / 1000.0) * 0.015, 6)
            return LLMResult(
                text=fallback_text,
                provider="mock-local-fallback",
                model_name="trinet-narrator-v1",
                prompt_summary=safe_prompt,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                total_tokens=total_tokens,
                cost_usd=cost_usd,
                latency_ms=max(int((time.perf_counter() - start) * 1000), 90),
            )


llm_gateway = LLMGatewayClient()
