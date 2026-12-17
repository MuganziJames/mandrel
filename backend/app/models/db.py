"""SQLAlchemy 2.0 database models (PostgreSQL / Neon ready, SQLite local fallback)."""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./mandrel_local.db")

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    role: Mapped[str] = mapped_column(String(32), default="engineer")
    firm_name: Mapped[str] = mapped_column(String(160), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    name: Mapped[str] = mapped_column(String(160))
    location: Mapped[str] = mapped_column(String(160), default="")
    design_code: Mapped[str] = mapped_column(String(64), default="EN 1992-1-1:2004")
    stock_length_mm: Mapped[int] = mapped_column(Integer, default=12000)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class BeamRun(Base):
    __tablename__ = "beam_runs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    input_payload_json: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class OptimizationRun(Base):
    __tablename__ = "optimization_runs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    beam_run_id: Mapped[str] = mapped_column(ForeignKey("beam_runs.id"), index=True)
    result_payload_json: Mapped[str] = mapped_column(Text)
    waste_pct: Mapped[float] = mapped_column(Float, default=0.0)
    naive_waste_pct: Mapped[float] = mapped_column(Float, default=0.0)
    steel_saved_kg: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Supplier(Base):
    __tablename__ = "suppliers"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    company_name: Mapped[str] = mapped_column(String(160))
    regions_served: Mapped[str] = mapped_column(String(200))
    supports_bvbs: Mapped[bool] = mapped_column(Boolean, default=False)
    estimated_lead_days: Mapped[int] = mapped_column(Integer, default=3)
    webhook_or_email: Mapped[str] = mapped_column(String(160))


class RFQ(Base):
    __tablename__ = "rfqs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    optimization_run_id: Mapped[str] = mapped_column(ForeignKey("optimization_runs.id"), index=True)
    contact_name: Mapped[str] = mapped_column(String(120))
    company_name: Mapped[str] = mapped_column(String(160))
    contact_email: Mapped[str] = mapped_column(String(160))
    contact_phone: Mapped[str] = mapped_column(String(48), default="")
    site_location: Mapped[str] = mapped_column(String(160))
    target_delivery_date: Mapped[str] = mapped_column(String(32))
    require_cut_and_bend: Mapped[bool] = mapped_column(Boolean, default=True)
    require_bvbs_cnc: Mapped[bool] = mapped_column(Boolean, default=False)
    total_tonnage_tonnes: Mapped[float] = mapped_column(Float)
    tonnage_by_dia_json: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(32), default="SAVED")
    commission_rate_pct: Mapped[float] = mapped_column(Float, default=1.5)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class InventoryRun(Base):
    __tablename__ = "inventory_runs"
    run_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[str] = mapped_column(String(24))
    project: Mapped[str] = mapped_column(String(120))
    pieces: Mapped[int] = mapped_column(Integer)


class OffcutInventory(Base):
    __tablename__ = "offcut_inventory"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    site_name: Mapped[str] = mapped_column(String(80), default="Site A", index=True)
    diameter_mm: Mapped[int] = mapped_column(Integer, index=True)
    length_mm: Mapped[int] = mapped_column(Integer)
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    source_run_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="AVAILABLE")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


def init_db() -> None:
    """Create tables and seed default partnered cut-and-bend steel yards."""
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        if db.query(Supplier).count() == 0:
            db.add_all(
                [
                    Supplier(
                        id="sup-apex-cb",
                        company_name="Apex Cut & Bend Steel Yard",
                        regions_served="National / Metro Industrial",
                        supports_bvbs=True,
                        estimated_lead_days=2,
                        webhook_or_email="dispatch@apexcutbend.example",
                    ),
                    Supplier(
                        id="sup-meridian-mills",
                        company_name="Meridian Rebar & Rolling Mills",
                        regions_served="Regional / Commercial Projects",
                        supports_bvbs=True,
                        estimated_lead_days=3,
                        webhook_or_email="quotes@meridianmills.example",
                    ),
                    Supplier(
                        id="sup-horizon-steel",
                        company_name="Horizon Fabrication & Steel Supply",
                        regions_served="Metro & Peri-Urban Sites",
                        supports_bvbs=False,
                        estimated_lead_days=4,
                        webhook_or_email="sales@horizonsteel.example",
                    ),
                ]
            )
            db.commit()
        if db.query(OffcutInventory).count() == 0:
            db.add_all(
                [
                    OffcutInventory(id="OFF-001", site_name="Site A", diameter_mm=16, length_mm=3450, quantity=6, status="AVAILABLE"),
                    OffcutInventory(id="OFF-002", site_name="Site A", diameter_mm=20, length_mm=2800, quantity=4, status="AVAILABLE"),
                    OffcutInventory(id="OFF-003", site_name="Site A", diameter_mm=12, length_mm=3200, quantity=8, status="AVAILABLE"),
                    OffcutInventory(id="OFF-004", site_name="Site A", diameter_mm=10, length_mm=2400, quantity=10, status="AVAILABLE"),
                ]
            )
            db.commit()


def get_db():
    db: Session = SessionLocal()
    try:
        yield db
    finally:
        db.close()
