"""Twiggy Genie FastAPI entry point mounting REST API, MCP server, and built SPA."""

import asyncio
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.agent import router as agent_router
from app.auth import router as auth_router
from app.cart import router as cart_router
from app.database import create_tables, engine
from app.mcp_server import mcp
from app.orders import router as orders_router
from app.restaurants import router as restaurants_router
from app.simulator import run_order_simulator


logger = logging.getLogger(__name__)
BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIST = BASE_DIR / "frontend" / "dist"


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        create_tables()
    except Exception:
        logger.exception("Database table verification failed during startup")

    simulator_enabled = os.getenv("DISABLE_SIMULATOR", "0") != "1"
    simulator_task = (
        asyncio.create_task(run_order_simulator()) if simulator_enabled else None
    )

    try:
        async with mcp.session_manager.run():
            yield
    finally:
        if simulator_task is not None:
            simulator_task.cancel()
            try:
                await simulator_task
            except asyncio.CancelledError:
                pass


app = FastAPI(
    title="Twiggy Genie API",
    description="AI-powered food ordering platform with Streamable HTTP MCP server",
    version="1.0.0",
    lifespan=lifespan,
)

allowed_origins_env = os.getenv("ALLOWED_ORIGINS", "*")
allowed_origins = [
    origin.strip() for origin in allowed_origins_env.split(",") if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False if "*" in allowed_origins else True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(restaurants_router)
app.include_router(cart_router)
app.include_router(orders_router)
app.include_router(agent_router)

app.mount("/mcp", mcp.streamable_http_app())


@app.get("/api")
def api_info():
    return {
        "name": "Twiggy Genie API",
        "version": "1.0.0",
        "mcp_endpoint": "/mcp",
        "eval_token_endpoint": "/api/eval/token",
        "docs": "/docs",
    }


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "database_dialect": engine.dialect.name,
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY")),
    }


# Serve production React build when present.
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith(("api/", "mcp")):
            return {"detail": "Not found"}
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
else:
    @app.get("/")
    def home():
        return {"message": "Twiggy Genie API is running", "docs": "/docs"}
