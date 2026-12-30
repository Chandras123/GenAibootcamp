from fastapi import APIRouter, status
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.db.session import check_database_connection
from app.schemas.health import DatabaseHealth, HealthResponse

router = APIRouter(prefix="/health", tags=["Health"])


@router.get(
    "",
    response_model=HealthResponse,
    summary="Application and database health check",
    responses={
        status.HTTP_503_SERVICE_UNAVAILABLE: {
            "model": HealthResponse,
            "description": "Service is running, but the database is unavailable.",
        }
    },
)
def health_check() -> HealthResponse | JSONResponse:
    settings = get_settings()
    db_connected, error_message = check_database_connection()

    payload = HealthResponse(
        status="ok" if db_connected else "degraded",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.environment,
        database=DatabaseHealth(
            status="connected" if db_connected else "disconnected",
            message="PostgreSQL is reachable."
            if db_connected
            else (error_message or "PostgreSQL is unreachable."),
        ),
    )

    if not db_connected:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=payload.model_dump(),
        )

    return payload
