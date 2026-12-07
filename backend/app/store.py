"""Local metadata persistence. No raw research values are logged."""

import os
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import JSON, Column, String, create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker

MODE = os.getenv("DATALENS_MODE", "local").lower()
default_root = "/tmp/datalens-demo" if MODE == "demo" else str(Path(__file__).resolve().parents[2] / "data")
ROOT = Path(os.getenv("DATALENS_DATA_DIR", default_root)).resolve()
ROOT.mkdir(parents=True, exist_ok=True)
for folder in ("uploads", "processed", "exports"):
    (ROOT / folder).mkdir(exist_ok=True, mode=0o700)
engine = create_engine(f"sqlite:///{ROOT / 'datalens.db'}", connect_args={"check_same_thread": False})


@event.listens_for(engine, "connect")
def configure(dbapi_connection, _):
    dbapi_connection.execute("PRAGMA journal_mode=WAL")
    dbapi_connection.execute("PRAGMA busy_timeout=10000")


Base = declarative_base()
Session = sessionmaker(bind=engine)


class Record(Base):
    __tablename__ = "records"
    id = Column(String, primary_key=True)
    kind = Column(String, index=True, nullable=False)
    parent = Column(String, index=True, default="")
    payload = Column(JSON, nullable=False)


Base.metadata.create_all(engine)


def now():
    return datetime.now(timezone.utc).isoformat()


def put(kind, id, payload, parent=""):
    with Session.begin() as s:
        s.merge(Record(id=id, kind=kind, parent=parent, payload=payload))
    return payload


def get(id):
    with Session() as s:
        r = s.get(Record, id)
        return r.payload if r else None


def records(kind, parent=None):
    with Session() as s:
        q = s.query(Record).filter_by(kind=kind)
        if parent is not None:
            q = q.filter_by(parent=parent)
        return [r.payload for r in q.all()]


def delete(id):
    with Session.begin() as s:
        s.query(Record).filter((Record.id == id) | (Record.parent == id)).delete(synchronize_session=False)
