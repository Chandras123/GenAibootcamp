from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.events import fleet_event_bus
from app.db.session import get_db
from app.services.fleet_service import get_fleet_overview

router = APIRouter(prefix="/fleet", tags=["Agent Fleet"])


@router.get("", summary="Get agent fleet metrics, correlated traces, and recent activity")
def fleet_overview(
    timeframe: str = Query("today", pattern="^(today|week|month|all)$"),
    agent_name: str | None = None,
    event_type: str | None = None,
    db: Session = Depends(get_db),
) -> dict:
    return get_fleet_overview(
        db,
        timeframe=timeframe,
        agent_name=agent_name,
        event_type=event_type,
    )


@router.get("/stream", summary="SSE live stream of agent fleet activity")
async def fleet_stream() -> StreamingResponse:
    return StreamingResponse(
        fleet_event_bus.subscribe(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
