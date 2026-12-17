"""Mandrel FastAPI application entrypoint."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.models.db import init_db


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Mandrel — Free reinforcement detailing, optimization and steel procurement API",
    version="1.0.0",
    description="Deterministic Eurocode 2 beam detailing, whole-floor MILP cutting-stock optimization, BS 8666 / DXF / BVBS exports, and supplier RFQ routing.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
