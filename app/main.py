from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.database import Base, engine, SessionLocal
from app.config import settings
from app.routers import (
    auth_router, privileged_router, audit_router,
    stats_router, control_router, investigation_router, ingest_router
)
from app.core.scheduler import start_scheduler
from app.core.websocket_manager import manager
from app.models import User, RoleName, RiskLevel

# Apply schema migrations dynamically on startup (safe SQLite schema evolution)
def apply_schema_migrations():
    with engine.connect() as conn:
        try:
            # Check user columns
            result = conn.execute(text("PRAGMA table_info(users)")).fetchall()
            columns = [row[1] for row in result]
            if "branch" not in columns:
                conn.execute(text("ALTER TABLE users ADD COLUMN branch VARCHAR"))
            if "status" not in columns:
                conn.execute(text("ALTER TABLE users ADD COLUMN status VARCHAR DEFAULT 'offline'"))
            if "token_version" not in columns:
                conn.execute(text("ALTER TABLE users ADD COLUMN token_version INTEGER DEFAULT 0"))
            
            # Make sure metadata tables are all created
            Base.metadata.create_all(bind=engine)
            
            conn.commit()
            print("[database] Schema migrations verified and applied.")
        except Exception as e:
            print("[database] Dynamic migration error:", e)

apply_schema_migrations()

app = FastAPI(
    title=settings.APP_NAME,
    description=(
        "SecureCore AI Security Monitoring Portal API. "
        "Provides Security Operations Center (SOC) dashboard data, "
        "tamper-evident audit logging, and real-time alert streams."
    ),
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(privileged_router.router)
app.include_router(audit_router.router)
app.include_router(stats_router.router)
app.include_router(control_router.router)
app.include_router(investigation_router.router)
app.include_router(ingest_router.router)


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            # Keep-alive check
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)


@app.on_event("startup")
def _on_startup():
    start_scheduler()
    
    # Pre-seed default Owner account if database is clean
    db = SessionLocal()
    try:
        admin_exists = db.query(User).filter(User.username == "owner").first()
        if not admin_exists:
            from app.core.security import hash_password
            owner_user = User(
                username="owner",
                email="owner@securecore.ai",
                hashed_password=hash_password("SecurePassword123!"),
                role=RoleName.OWNER,
                is_privileged=True,
                department="Security Operations",
                branch="HQ Main",
                status="offline",
                token_version=0
            )
            db.add(owner_user)
            db.commit()
            print("[database] Seeded default operator: owner / SecurePassword123!")
    except Exception as e:
        print("[database] Seeding error:", e)
    finally:
        db.close()


@app.get("/health")
def health():
    return {"status": "ok", "service": settings.APP_NAME}
