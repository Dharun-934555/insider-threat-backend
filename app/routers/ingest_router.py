import json
from datetime import datetime, timedelta
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, RoleName, RiskLevel, Alert, AuditLog, Investigation
from app.core.audit import write_audit_log
from app.core.websocket_manager import manager
from app.core.notifications import notify_critical_incident

router = APIRouter(prefix="/api/ingest", tags=["ingest-telemetry"])


class ActivityIngestSchema(BaseModel):
    username: str
    role: str  # "employee" or "manager"
    email: Optional[str] = None
    department: Optional[str] = None
    branch: Optional[str] = None
    action: str
    resource: Optional[str] = None
    ip_address: Optional[str] = None
    device: Optional[str] = None
    browser: Optional[str] = None
    os: Optional[str] = None
    location: Optional[str] = None
    session_id: Optional[str] = None
    is_failed_login: bool = False
    is_emergency_credentials: bool = False
    unknown_device: bool = False
    unusual_country: bool = False


class AlertIngestSchema(BaseModel):
    username: str
    rule_triggered: str
    description: str
    risk_score: int
    risk_level: str  # "low", "medium", "high", "critical"


class UserStatusIngestSchema(BaseModel):
    username: str
    status: str  # "online", "offline"
    is_locked: Optional[bool] = None
    lock_reason: Optional[str] = None


@router.post("/activity", status_code=status.HTTP_201_CREATED)
async def ingest_activity(payload: ActivityIngestSchema, db: Session = Depends(get_db)):
    # 1. Resolve or create monitored user (Employee or Manager) in DB
    user = db.query(User).filter(User.username == payload.username).first()
    if not user:
        # Determine Role
        role_enum = RoleName.EMPLOYEE
        if payload.role.lower() == "manager":
            role_enum = RoleName.MANAGER

        user = User(
            username=payload.username,
            email=payload.email or f"{payload.username}@operations.local",
            hashed_password="MONITORED_USER_NO_PASSWORD",
            role=role_enum,
            is_privileged=False,
            is_active=True,
            department=payload.department,
            branch=payload.branch,
            status="online",
            token_version=0
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    else:
        # Update user metadata
        if payload.department:
            user.department = payload.department
        if payload.branch:
            user.branch = payload.branch
        user.status = "online"
        db.add(user)
        db.commit()

    # 2. Risk Rules Engine
    rules_triggered: List[str] = []
    explanations: List[str] = []
    final_score = 0
    final_level = RiskLevel.LOW

    # Rule: Multiple failed logins
    if payload.is_failed_login:
        final_score += 35
        rules_triggered.append("FAILED_LOGIN_ATTEMPT")
        explanations.append("Failed login attempt.")
        
        # Check failed logins velocity in last 15 minutes
        window_start = datetime.utcnow() - timedelta(minutes=15)
        failed_count = db.query(AuditLog).filter(
            AuditLog.user_id == user.id,
            AuditLog.action == "LOGIN",
            AuditLog.success == False,
            AuditLog.timestamp >= window_start
        ).count()
        if failed_count >= 2:  # current failure + 2 previous
            final_score += 50
            rules_triggered.append("FAILED_LOGIN_VELOCITY")
            explanations.append(f"Multiple failed logins ({failed_count + 1}) within 15 minutes.")

    # Rule: Access outside department
    if payload.department and payload.resource:
        # Simple simulated check: if resource contains a department identifier and it doesn't match
        lower_resource = payload.resource.lower()
        if "hr" in lower_resource and payload.department.lower() != "hr":
            final_score += 30
            rules_triggered.append("OUTSIDE_DEPARTMENT_ACCESS")
            explanations.append(f"User from '{payload.department}' accessed HR resource '{payload.resource}'.")
        elif "finance" in lower_resource and payload.department.lower() != "finance":
            final_score += 30
            rules_triggered.append("OUTSIDE_DEPARTMENT_ACCESS")
            explanations.append(f"User from '{payload.department}' accessed Finance resource '{payload.resource}'.")

    # Rule: Access confidential records
    if payload.resource and any(keyword in payload.resource.lower() for keyword in ["confidential", "vault", "secure", "audit_integrity", "salary", "credentials"]):
        final_score += 50
        rules_triggered.append("CONFIDENTIAL_RECORD_ACCESS")
        explanations.append(f"Access to confidential resource: '{payload.resource}'.")

    # Rule: Bulk download
    if payload.action.upper() in ["EXPORT_DATA", "DOWNLOAD_ALL", "BULK_EXPORT", "BULK_DOWNLOAD"]:
        final_score += 60
        rules_triggered.append("BULK_DOWNLOAD")
        explanations.append(f"Bulk data export/download action initiated: '{payload.action}' on '{payload.resource}'.")

    # Rule: Login from unknown device
    if payload.unknown_device:
        final_score += 25
        rules_triggered.append("UNKNOWN_DEVICE_LOGIN")
        explanations.append(f"Login from unknown device: '{payload.device}'.")

    # Rule: Login from unusual country
    if payload.unusual_country:
        final_score += 45
        rules_triggered.append("UNUSUAL_COUNTRY_LOGIN")
        explanations.append(f"Login from unusual location: '{payload.location}'.")

    # Rule: Login using emergency credentials
    if payload.is_emergency_credentials:
        final_score += 80
        rules_triggered.append("EMERGENCY_CREDENTIALS_USE")
        explanations.append("Emergency backup credentials utilized for authentication.")

    # Bound the score
    final_score = min(final_score, 100)

    # Determine risk level
    if final_score >= 80:
        final_level = RiskLevel.CRITICAL
    elif final_score >= 60:
        final_level = RiskLevel.HIGH
    elif final_score >= 30:
        final_level = RiskLevel.MEDIUM
    else:
        final_level = RiskLevel.LOW

    # Update User risk parameters
    user.current_risk_score = final_score
    user.current_risk_level = final_level
    if final_level in [RiskLevel.HIGH, RiskLevel.CRITICAL]:
        user.is_locked = True
        user.lock_reason = f"Automated risk gate lock: {', '.join(rules_triggered)}"
    db.add(user)
    db.commit()

    # 3. Log Audit Entry
    meta = {
        "device": payload.device,
        "browser": payload.browser,
        "os": payload.os,
        "location": payload.location,
        "session_id": payload.session_id,
        "triggered_rules": rules_triggered,
        "explanations": explanations
    }
    
    audit_entry = write_audit_log(
        db,
        user_id=user.id,
        action=payload.action,
        resource=payload.resource,
        ip_address=payload.ip_address,
        success=not payload.is_failed_login,
        risk_score_at_time=final_score,
        metadata=meta
    )

    # 4. Generate Alert if suspicious
    created_alert = None
    if final_score >= 30 or rules_triggered:
        created_alert = Alert(
            user_id=user.id,
            rule_triggered=",".join(rules_triggered) if rules_triggered else "ANOMALOUS_ACTIVITY",
            description=" | ".join(explanations) if explanations else "Telemetry score threshold exceeded.",
            risk_score=final_score,
            risk_level=final_level,
            resolved=False
        )
        db.add(created_alert)
        db.commit()
        db.refresh(created_alert)

        # Auto-create Investigation for HIGH and CRITICAL alerts
        if final_level in [RiskLevel.HIGH, RiskLevel.CRITICAL]:
            investigation = Investigation(
                incident_id=created_alert.id,
                risk_level=final_level,
                status="Open",
                evidence=json.dumps(meta),
                timeline=json.dumps([
                    {
                        "timestamp": datetime.utcnow().isoformat(),
                        "message": f"System raised alert {created_alert.rule_triggered}."
                    },
                    {
                        "timestamp": datetime.utcnow().isoformat(),
                        "message": "Investigation record generated. User terminal access suspended."
                    }
                ]),
                comments=json.dumps([]),
                resolution=""
            )
            db.add(investigation)
            db.commit()

        # Send Notifications for Critical Incidents
        if final_level == RiskLevel.CRITICAL:
            notify_critical_incident(
                incident_type=",".join(rules_triggered) if rules_triggered else "CRITICAL_THREAT",
                user_id=user.id,
                username=user.username,
                description=" | ".join(explanations),
                resources_touched=[payload.resource] if payload.resource else [],
                ip_address=payload.ip_address or "unknown"
            )

    # 5. Broadcast to WebSockets
    ws_payload = {
        "event_type": "ACTIVITY",
        "timestamp": datetime.utcnow().isoformat(),
        "user": {
            "username": user.username,
            "role": user.role.value,
            "department": user.department,
            "branch": user.branch,
            "risk_score": user.current_risk_score,
            "risk_level": user.current_risk_level.value,
            "is_locked": user.is_locked
        },
        "activity": {
            "action": payload.action,
            "resource": payload.resource,
            "ip_address": payload.ip_address,
            "device": payload.device,
            "location": payload.location
        }
    }
    
    if created_alert:
        ws_payload["alert"] = {
            "id": created_alert.id,
            "rule_triggered": created_alert.rule_triggered,
            "description": created_alert.description,
            "risk_score": created_alert.risk_score,
            "risk_level": created_alert.risk_level.value
        }

    await manager.broadcast(ws_payload)

    return {
        "status": "recorded",
        "risk_score": final_score,
        "risk_level": final_level.value,
        "locked": user.is_locked,
        "audit_log_id": audit_entry.id
    }


@router.post("/alert", status_code=status.HTTP_201_CREATED)
async def ingest_alert(payload: AlertIngestSchema, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == payload.username).first()
    if not user:
        # Create monitored user placeholder
        user = User(
            username=payload.username,
            email=f"{payload.username}@operations.local",
            hashed_password="MONITORED_USER_NO_PASSWORD",
            role=RoleName.EMPLOYEE,
            is_privileged=False,
            is_active=True,
            status="online",
            token_version=0
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    # Ingest Alert directly
    level_map = {
        "low": RiskLevel.LOW,
        "medium": RiskLevel.MEDIUM,
        "high": RiskLevel.HIGH,
        "critical": RiskLevel.CRITICAL
    }
    level = level_map.get(payload.risk_level.lower(), RiskLevel.LOW)

    new_alert = Alert(
        user_id=user.id,
        rule_triggered=payload.rule_triggered,
        description=payload.description,
        risk_score=payload.risk_score,
        risk_level=level,
        resolved=False
    )
    db.add(new_alert)
    db.commit()
    db.refresh(new_alert)

    # Check lock threshold
    if level in [RiskLevel.HIGH, RiskLevel.CRITICAL]:
        user.is_locked = True
        user.lock_reason = f"Pre-evaluated alert ingestion lock: {payload.rule_triggered}"
        db.add(user)
        db.commit()

        # Create investigation
        investigation = Investigation(
            incident_id=new_alert.id,
            risk_level=level,
            status="Open",
            evidence=json.dumps({"description": payload.description}),
            timeline=json.dumps([
                {
                    "timestamp": datetime.utcnow().isoformat(),
                    "message": f"Alert ingested: {new_alert.rule_triggered}."
                }
            ]),
            comments=json.dumps([]),
            resolution=""
        )
        db.add(investigation)
        db.commit()

    # Broadcast
    ws_payload = {
        "event_type": "ALERT",
        "timestamp": datetime.utcnow().isoformat(),
        "alert": {
            "id": new_alert.id,
            "rule_triggered": new_alert.rule_triggered,
            "description": new_alert.description,
            "risk_score": new_alert.risk_score,
            "risk_level": new_alert.risk_level.value,
            "username": user.username
        }
    }
    await manager.broadcast(ws_payload)

    return {"status": "alert_ingested", "alert_id": new_alert.id}


@router.post("/user-status")
async def ingest_user_status(payload: UserStatusIngestSchema, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == payload.username).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    user.status = payload.status
    if payload.is_locked is not None:
        user.is_locked = payload.is_locked
    if payload.lock_reason is not None:
        user.lock_reason = payload.lock_reason

    db.add(user)
    db.commit()

    # Broadcast status change
    ws_payload = {
        "event_type": "USER_STATUS_CHANGE",
        "timestamp": datetime.utcnow().isoformat(),
        "user": {
            "username": user.username,
            "status": user.status,
            "is_locked": user.is_locked,
            "lock_reason": user.lock_reason
        }
    }
    await manager.broadcast(ws_payload)

    return {"status": "updated", "username": user.username, "user_status": user.status}
