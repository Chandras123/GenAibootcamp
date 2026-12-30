import os
from typing import Any

from fastapi import HTTPException
import httpx

from app.adapters.models import UnifiedCaseContext

MCP_SERVER_URL = os.getenv(
    "MCP_SERVER_URL",
    os.getenv("MCP_SERVICE_URL", "http://localhost:8002"),
)


def fetch_case_context(
    so_number: str,
    external_spec: dict[str, Any] | None = None,
    *,
    timeout: float = 10.0,
) -> UnifiedCaseContext:
    """Fetch read-only unified case context via mcp-server."""
    args: dict[str, Any] = {"so_number": so_number}
    if external_spec:
        args["external_spec"] = external_spec
    with httpx.Client(timeout=timeout) as client:
        resp = client.post(
            f"{MCP_SERVER_URL.rstrip('/')}/tools/call",
            json={"tool_name": "get_case_context", "arguments": args},
        )
        if resp.status_code == 404:
            raise HTTPException(
                status_code=404,
                detail=f"SO {so_number} not found via MCP/GraphQL.",
            )
        resp.raise_for_status()
        payload = resp.json()["result"]
        return UnifiedCaseContext.model_validate(payload)
