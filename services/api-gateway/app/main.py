from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.db.init_db import ensure_seeded, init_db
from app.db.session import SessionLocal, engine
from app.schemas.health import LivenessResponse

logger = logging.getLogger(__name__)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    settings = get_settings()
    try:
        init_db()
        if settings.auto_seed_demo_data:
            db = SessionLocal()
            try:
                ensure_seeded(db)
            finally:
                db.close()
    except Exception as exc:
        # Allow app to start cleanly even in DB-less test environments
        logger.warning("Startup DB initialization skipped/failed: %s", exc)
    yield
    engine.dispose()


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        debug=settings.debug,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)

    @app.get("/health", response_model=LivenessResponse, tags=["Health"])
    def liveness_check() -> LivenessResponse:
        return LivenessResponse(
            status="ok",
            service=settings.app_name,
            version=settings.app_version,
        )

    app.include_router(api_router, prefix=settings.api_v1_prefix)

    return app


app = create_app()
