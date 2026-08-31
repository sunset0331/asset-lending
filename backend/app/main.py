from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import auth, catalogue, loans, dashboard, alerts, bulk, custodians

app = FastAPI(
    title="Asset Lending API",
    description="Backend for the BUSY Infotech Asset Lending Library system",
    version="1.0.0",
)

# ── CORS ──────────────────────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────────────────────────
app.include_router(auth.router, prefix="/api")
app.include_router(catalogue.router, prefix="/api")
app.include_router(loans.router, prefix="/api")
app.include_router(dashboard.router, prefix="/api")
app.include_router(alerts.router, prefix="/api")
app.include_router(bulk.router, prefix="/api")
app.include_router(custodians.router, prefix="/api")


@app.get("/")
def health():
    return {"status": "ok", "service": "asset-lending-api"}
