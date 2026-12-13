from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import os

from backend.config import settings
from backend.models.database import init_db
from backend.routes import generate, compare, prompts, history
from backend.services.llm_service import list_chat_models, default_model


app = FastAPI(title="Prompt Engineering Playground", version="1.1.0")

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Init DB
init_db()

# Register routers
app.include_router(generate.router, prefix="/api")
app.include_router(compare.router, prefix="/api")
app.include_router(prompts.router, prefix="/api")
app.include_router(history.router, prefix="/api")


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "provider": settings.LLM_PROVIDER,
        "model": default_model(),
    }


@app.get("/api/models")
def models():
    return {"default": default_model(), "models": list_chat_models()}


# ===== SERVE FRONTEND (IMPORTANT) =====

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
frontend_path = os.path.join(BASE_DIR, "frontend")

app.mount("/", StaticFiles(directory=frontend_path, html=True), name="frontend")
