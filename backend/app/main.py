"""FastAPI app factory — wires routes, middleware, and CORS."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .routes import auth, health, agent


def create_app() -> FastAPI:
    app = FastAPI(
        title="Artispreneur Contract Agent API",
        version="3.0.0",
        description="One contract agent (SOUL.md + skills + one path) over a 30-template music-contract library. Start at POST /agent/run.",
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
        from .agent import load_skills
        count = count_templates()
        print(f"[boot] Artispreneur Contract Agent loaded: {count} templates, {len(load_skills())} skills")
    except Exception as e:
        print(f"[boot] Warning: Could not load template library: {e}")

    app.include_router(health.router, tags=["health"])
    app.include_router(auth.router, prefix="/auth", tags=["auth"])
    app.include_router(agent.router, prefix="/agent", tags=["agent"])

    return app
