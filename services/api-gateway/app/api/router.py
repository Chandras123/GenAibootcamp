from fastapi import APIRouter

from app.api.routes import (
    analytics,
    audit,
    calculator,
    dashboard,
    exceptions,
    fleet,
    health,
    service_orders,
    settings,
    workflows,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(calculator.router)
api_router.include_router(dashboard.router)
api_router.include_router(service_orders.router)
api_router.include_router(exceptions.router)
api_router.include_router(workflows.router)
api_router.include_router(fleet.router)
api_router.include_router(analytics.router)
api_router.include_router(audit.router)
api_router.include_router(settings.router)
