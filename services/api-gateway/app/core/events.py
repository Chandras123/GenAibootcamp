import asyncio
from collections.abc import AsyncGenerator
from datetime import datetime, timezone
import json
from typing import Any


class FleetEventBus:
    """In-process pub/sub bus broadcasting live agent fleet activity over SSE."""

    def __init__(self, max_recent: int = 100) -> None:
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()
        self._recent: list[dict[str, Any]] = []
        self._max_recent = max_recent

    def publish(self, event_type: str, payload: dict[str, Any]) -> None:
        event = {
            "event": event_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "data": payload,
        }
        self._recent.append(event)
        if len(self._recent) > self._max_recent:
            self._recent = self._recent[-self._max_recent :]

        dead: list[asyncio.Queue[dict[str, Any]]] = []
        for queue in list(self._subscribers):
            try:
                queue.put_nowait(event)
            except asyncio.QueueFull:
                dead.append(queue)
        for queue in dead:
            self._subscribers.discard(queue)

    async def subscribe(self) -> AsyncGenerator[str, None]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=200)
        self._subscribers.add(queue)
        try:
            yield self._format_sse(
                "connected",
                {
                    "message": "Connected to TriNet Agent Fleet live stream.",
                    "recent_count": len(self._recent),
                },
            )
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield self._format_sse(event["event"], event)
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            self._subscribers.discard(queue)

    @staticmethod
    def _format_sse(event_name: str, data: dict[str, Any]) -> str:
        return f"event: {event_name}\ndata: {json.dumps(data, default=str)}\n\n"


fleet_event_bus = FleetEventBus()
