from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.services.analytics_service import get_analytics_summary

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("", summary="Get operational analytics KPIs and chart datasets")
def analytics_summary(db: Session = Depends(get_db)) -> dict:
    return get_analytics_summary(db)
