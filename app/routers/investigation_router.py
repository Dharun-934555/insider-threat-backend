import csv
import io
import json
from datetime import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.database import get_db
from app.models import User, RoleName, Alert, Investigation, AuditLog, RiskLevel
from app.core.rbac import require_roles, get_current_user
from app.core.audit import write_audit_log

router = APIRouter(prefix="/api/investigations", tags=["investigations-and-reports"])

# All portal roles can view investigations
PORTAL_ROLES = (RoleName.OWNER, RoleName.SECURITY_ADMIN, RoleName.MAIN_BRANCH_AUTHORITY, RoleName.AUDITOR)
# Only Owner and Security Admin can change state / assign / resolve
WRITE_ROLES = (RoleName.OWNER, RoleName.SECURITY_ADMIN)


class AssignOfficerPayload(BaseModel):
    officer: str


class ChangeStatusPayload(BaseModel):
    status: str  # "Open", "Under Investigation", "Resolved", "Dismissed"


class AddCommentPayload(BaseModel):
    comment: str


class ResolveIncidentPayload(BaseModel):
    resolution: str


@router.get("")
def list_investigations(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*PORTAL_ROLES))
):
    investigations = db.query(Investigation).order_by(Investigation.created_at.desc()).all()
    out = []
    for inv in investigations:
        alert = db.query(Alert).filter(Alert.id == inv.incident_id).first()
        username = "Unknown User"
        rule = "SYSTEM_INCIDENT"
        desc = "No details"
        risk_score = 0

        if alert:
            rule = alert.rule_triggered
            desc = alert.description
            risk_score = alert.risk_score
            subj = db.query(User).filter(User.id == alert.user_id).first()
            if subj:
                username = subj.username

        out.append({
            "id": inv.id,
            "incident_id": inv.incident_id,
            "username": username,
            "rule_triggered": rule,
            "description": desc,
            "risk_score": risk_score,
            "risk_level": inv.risk_level.value,
            "assigned_officer": inv.assigned_officer,
            "status": inv.status,
            "evidence": inv.evidence,
            "timeline": json.loads(inv.timeline or "[]"),
            "comments": json.loads(inv.comments or "[]"),
            "resolution": inv.resolution,
            "created_at": inv.created_at
        })
    return out


@router.get("/{id}")
def get_investigation(
    id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*PORTAL_ROLES))
):
    inv = db.query(Investigation).filter(Investigation.id == id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Investigation not found")

    alert = db.query(Alert).filter(Alert.id == inv.incident_id).first()
    username = "Unknown User"
    rule = "SYSTEM_INCIDENT"
    desc = "No details"
    risk_score = 0

    if alert:
        rule = alert.rule_triggered
        desc = alert.description
        risk_score = alert.risk_score
        subj = db.query(User).filter(User.id == alert.user_id).first()
        if subj:
            username = subj.username

    return {
        "id": inv.id,
        "incident_id": inv.incident_id,
        "username": username,
        "rule_triggered": rule,
        "description": desc,
        "risk_score": risk_score,
        "risk_level": inv.risk_level.value,
        "assigned_officer": inv.assigned_officer,
        "status": inv.status,
        "evidence": inv.evidence,
        "timeline": json.loads(inv.timeline or "[]"),
        "comments": json.loads(inv.comments or "[]"),
        "resolution": inv.resolution,
        "created_at": inv.created_at
    }


@router.post("/{id}/assign")
def assign_officer(
    id: str,
    payload: AssignOfficerPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*WRITE_ROLES))
):
    inv = db.query(Investigation).filter(Investigation.id == id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Investigation not found")

    inv.assigned_officer = payload.officer
    timeline = json.loads(inv.timeline or "[]")
    timeline.append({
        "timestamp": datetime.utcnow().isoformat(),
        "message": f"Officer '{payload.officer}' assigned to this investigation by {current_user.username}."
    })
    inv.timeline = json.dumps(timeline)
    db.add(inv)
    db.commit()

    write_audit_log(
        db,
        user_id=current_user.id,
        action="INVESTIGATION_ASSIGN",
        resource=inv.id,
        success=True,
        metadata={"assigned_officer": payload.officer}
    )

    return {"status": "assigned", "assigned_officer": payload.officer}


@router.post("/{id}/status")
def change_status(
    id: str,
    payload: ChangeStatusPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*WRITE_ROLES))
):
    inv = db.query(Investigation).filter(Investigation.id == id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Investigation not found")

    old_status = inv.status
    inv.status = payload.status
    timeline = json.loads(inv.timeline or "[]")
    timeline.append({
        "timestamp": datetime.utcnow().isoformat(),
        "message": f"Status updated from '{old_status}' to '{payload.status}' by {current_user.username}."
    })
    inv.timeline = json.dumps(timeline)
    db.add(inv)
    db.commit()

    write_audit_log(
        db,
        user_id=current_user.id,
        action="INVESTIGATION_STATUS",
        resource=inv.id,
        success=True,
        metadata={"old_status": old_status, "new_status": payload.status}
    )

    return {"status": "status_changed", "status": payload.status}


@router.post("/{id}/comment")
def add_comment(
    id: str,
    payload: AddCommentPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*PORTAL_ROLES))
):
    inv = db.query(Investigation).filter(Investigation.id == id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Investigation not found")

    comments = json.loads(inv.comments or "[]")
    comments.append({
        "author": current_user.username,
        "role": current_user.role.value,
        "timestamp": datetime.utcnow().isoformat(),
        "text": payload.comment
    })
    inv.comments = json.dumps(comments)
    db.add(inv)
    db.commit()

    write_audit_log(
        db,
        user_id=current_user.id,
        action="INVESTIGATION_COMMENT",
        resource=inv.id,
        success=True,
        metadata={"comment_text": payload.comment}
    )

    return {"status": "comment_added", "comments": comments}


@router.post("/{id}/resolve")
def resolve_investigation(
    id: str,
    payload: ResolveIncidentPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*WRITE_ROLES))
):
    inv = db.query(Investigation).filter(Investigation.id == id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Investigation not found")

    inv.status = "Resolved"
    inv.resolution = payload.resolution

    timeline = json.loads(inv.timeline or "[]")
    timeline.append({
        "timestamp": datetime.utcnow().isoformat(),
        "message": f"Investigation closed and marked Resolved by {current_user.username}. Resolution details: {payload.resolution}"
    })
    inv.timeline = json.dumps(timeline)
    db.add(inv)

    # Also resolve underlying Alert
    alert = db.query(Alert).filter(Alert.id == inv.incident_id).first()
    if alert:
        alert.resolved = True
        db.add(alert)
        
        # Unlock monitored user since incident is resolved
        subj = db.query(User).filter(User.id == alert.user_id).first()
        if subj:
            subj.is_locked = False
            subj.lock_reason = None
            subj.current_risk_score = 0
            subj.current_risk_level = RiskLevel.LOW
            db.add(subj)

    db.commit()

    write_audit_log(
        db,
        user_id=current_user.id,
        action="INVESTIGATION_RESOLVE",
        resource=inv.id,
        success=True,
        metadata={"resolution": payload.resolution}
    )

    return {"status": "resolved", "resolution": payload.resolution}


# ---------------------------------------------------------------------------
# Reports Export Routes
# ---------------------------------------------------------------------------

@router.get("/export/audit-logs")
def export_audit_logs(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*PORTAL_ROLES))
):
    """Exports all audit logs as a downloadable CSV."""
    logs = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).all()

    output = io.StringIO()
    writer = csv.writer(output)

    # Header
    writer.writerow([
        "Audit Log ID", "Timestamp", "Operator Name", "Operator Role",
        "Action", "Resource", "IP Address", "Risk Score", "Success", "Details"
    ])

    for log in logs:
        operator_name = "System/Unknown"
        operator_role = "unknown"
        if log.user:
            operator_name = log.user.username
            operator_role = log.user.role.value

        writer.writerow([
            log.id,
            log.timestamp.isoformat(),
            operator_name,
            operator_role,
            log.action,
            log.resource or "",
            log.ip_address or "",
            log.risk_score_at_time,
            "Success" if log.success else "Failed",
            log.metadata_json or ""
        ])

    output.seek(0)
    response = StreamingResponse(iter([output.getvalue()]), media_type="text/csv")
    response.headers["Content-Disposition"] = "attachment; filename=securecore_audit_logs.csv"
    return response


@router.get("/export/investigations")
def export_investigations(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*PORTAL_ROLES))
):
    """Exports all investigations as a downloadable CSV."""
    investigations = db.query(Investigation).order_by(Investigation.created_at.desc()).all()

    output = io.StringIO()
    writer = csv.writer(output)

    # Header
    writer.writerow([
        "Investigation ID", "Incident Alert ID", "Created At", "Monitored User",
        "Triggered Rules", "Risk Score", "Risk Level", "Status", "Assigned Officer",
        "Resolution Details"
    ])

    for inv in investigations:
        alert = db.query(Alert).filter(Alert.id == inv.incident_id).first()
        username = "Unknown"
        rule = "SYSTEM_ALERT"
        risk_score = 0

        if alert:
            rule = alert.rule_triggered
            risk_score = alert.risk_score
            subj = db.query(User).filter(User.id == alert.user_id).first()
            if subj:
                username = subj.username

        writer.writerow([
            inv.id,
            inv.incident_id or "",
            inv.created_at.isoformat(),
            username,
            rule,
            risk_score,
            inv.risk_level.value,
            inv.status,
            inv.assigned_officer or "Unassigned",
            inv.resolution or ""
        ])

    output.seek(0)
    response = StreamingResponse(iter([output.getvalue()]), media_type="text/csv")
    response.headers["Content-Disposition"] = "attachment; filename=securecore_investigations.csv"
    return response
