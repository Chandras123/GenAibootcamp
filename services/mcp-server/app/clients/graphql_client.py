import os
from typing import Any

from fastapi import HTTPException
import httpx

GRAPHQL_SERVICE_URL = os.getenv("GRAPHQL_SERVICE_URL", "http://localhost:8001/graphql")


def query_graphql(
    query: str,
    variables: dict[str, Any] | None = None,
    *,
    timeout: float = 10.0,
) -> dict[str, Any]:
    """Execute a read-only GraphQL query against graphql-service."""
    with httpx.Client(timeout=timeout) as client:
        response = client.post(
            GRAPHQL_SERVICE_URL,
            json={"query": query, "variables": variables or {}},
        )
        response.raise_for_status()
        payload = response.json()
        if payload.get("errors"):
            raise HTTPException(status_code=502, detail=payload["errors"])
        return payload.get("data", {})
