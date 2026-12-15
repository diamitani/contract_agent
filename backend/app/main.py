"""FastAPI app factory — wires routes, middleware, and CORS."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .routes import auth, contracts, health, agent


def create_app() -> FastAPI:
    app = FastAPI(
        title="ArtispreneurContracts API — Powered by Artispreneur Music Contract Agent",
        version="2.0.0",
        description="AI-powered contract agent backend for the music industry — 30-template library with deterministic routing + latent AI fusion",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Startup: log template library load
    from .agent import count_templates
    try:
        count = count_templates()
        print(f"[boot] Artispreneur Contract Agent loaded — {count} templates in library")
    except Exception as e:
        print(f"[boot] Warning: Could not load template library: {e}")

    app.include_router(health.router, tags=["health"])
    app.include_router(auth.router, prefix="/auth", tags=["auth"])
    app.include_router(contracts.router, prefix="/contracts", tags=["contracts"])
    app.include_router(agent.router, prefix="/agent", tags=["agent"])

    return app
