from sqlalchemy.orm import Session

from app.db.base import Base
from app.db import models  # noqa: F401
from app.db.session import engine


def init_db() -> None:
    """Create all database tables idempotently."""
    Base.metadata.create_all(bind=engine)


def ensure_seeded(db: Session) -> None:
    """Seed realistic TriNet WSE demo data if the service_orders table is empty."""
    from app.db.seed import seed_demo_data

    seed_demo_data(db)
