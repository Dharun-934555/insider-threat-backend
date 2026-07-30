from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.database import get_db
from app.models import User, RoleName
from app.core.rbac import require_roles, get_current_user
from app.core.audit import write_audit_log
from app.core.security import hash_password
from app.core.websocket_manager import manager

router = APIRouter(prefix="/api/control", tags=["account-control"])

CONTROL_ROLES = (RoleName.OWNER, RoleName.SECURITY_ADMIN)


class ResetPasswordPayload(BaseModel):
    new_password: str


class UpdateRolePayload(BaseModel):
    role: str
    department: str
    branch: str


@router.get("/users")
def list_all_users(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*CONTROL_ROLES))
):
    users = db.query(User).all()
    out = []
    for u in users:
        out.append({
            "id": u.id,
            "username": u.username,
            "email": u.email,
            "role": u.role.value,
            "is_privileged": u.is_privileged,
            "is_active": u.is_active,
            "department": u.department,
            "branch": u.branch,
            "status": u.status,
            "current_risk_score": u.current_risk_score,
            "current_risk_level": u.current_risk_level.value if u.current_risk_level else "low",
            "is_locked": u.is_locked,
            "lock_reason": u.lock_reason
        })
    return out


@router.post("/users/{user_id}/lock")
def lock_user(
    user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*CONTROL_ROLES))
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    # Security Admin cannot modify Owner settings
    if target.role == RoleName.OWNER and current_user.role != RoleName.OWNER:
        raise HTTPException(status_code=403, detail="Security Administrators cannot lock a Bank Owner account.")

    target.is_locked = True
    target.lock_reason = "Manual lock applied by security team."
    # If locked, force terminate session version immediately
    target.token_version += 1
    db.add(target)
    db.commit()

    write_audit_log(
        db,
        user_id=current_user.id,
        action="ACCOUNT_LOCK",
        resource=target.username,
        success=True,
        metadata={"target_user_id": target.id, "reason": target.lock_reason}
    )

    return {"status": "locked", "username": target.username}


@router.post("/users/{user_id}/unlock")
def unlock_user(
    user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*CONTROL_ROLES))
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    if target.role == RoleName.OWNER and current_user.role != RoleName.OWNER:
        raise HTTPException(status_code=403, detail="Security Administrators cannot unlock a Bank Owner account.")

    target.is_locked = False
    target.lock_reason = None
    target.current_risk_score = 0
    target.current_risk_level = "low"
    db.add(target)
    db.commit()

    write_audit_log(
        db,
        user_id=current_user.id,
        action="ACCOUNT_UNLOCK",
        resource=target.username,
        success=True,
        metadata={"target_user_id": target.id}
    )

    return {"status": "unlocked", "username": target.username}


@router.post("/users/{user_id}/disable")
def disable_user(
    user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*CONTROL_ROLES))
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    if target.role == RoleName.OWNER and current_user.role != RoleName.OWNER:
        raise HTTPException(status_code=403, detail="Security Administrators cannot disable a Bank Owner account.")

    target.is_active = False
    target.status = "offline"
    target.token_version += 1  # force logout
    db.add(target)
    db.commit()

    write_audit_log(
        db,
        user_id=current_user.id,
        action="DISABLE_USER",
        resource=target.username,
        success=True,
        metadata={"target_user_id": target.id}
    )

    return {"status": "disabled", "username": target.username}


@router.post("/users/{user_id}/enable")
def enable_user(
    user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*CONTROL_ROLES))
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    if target.role == RoleName.OWNER and current_user.role != RoleName.OWNER:
        raise HTTPException(status_code=403, detail="Security Administrators cannot enable a Bank Owner account.")

    target.is_active = True
    db.add(target)
    db.commit()

    write_audit_log(
        db,
        user_id=current_user.id,
        action="ENABLE_USER",
        resource=target.username,
        success=True,
        metadata={"target_user_id": target.id}
    )

    return {"status": "enabled", "username": target.username}


@router.post("/users/{user_id}/force-logout")
def force_logout(
    user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*CONTROL_ROLES))
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    if target.role == RoleName.OWNER and current_user.role != RoleName.OWNER:
        raise HTTPException(status_code=403, detail="Security Administrators cannot force logout a Bank Owner.")

    target.token_version += 1
    target.status = "offline"
    db.add(target)
    db.commit()

    write_audit_log(
        db,
        user_id=current_user.id,
        action="FORCE_LOGOUT",
        resource=target.username,
        success=True,
        metadata={"target_user_id": target.id}
    )

    return {"status": "force_logged_out", "username": target.username}


@router.post("/users/{user_id}/reset-password")
def reset_password(
    user_id: str,
    payload: ResetPasswordPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*CONTROL_ROLES))
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    if target.role == RoleName.OWNER and current_user.role != RoleName.OWNER:
        raise HTTPException(status_code=403, detail="Security Administrators cannot reset a Bank Owner's password.")

    target.hashed_password = hash_password(payload.new_password)
    target.token_version += 1  # force login again after password reset
    db.add(target)
    db.commit()

    write_audit_log(
        db,
        user_id=current_user.id,
        action="PASSWORD_RESET",
        resource=target.username,
        success=True,
        metadata={"target_user_id": target.id}
    )

    return {"status": "password_reset", "username": target.username}


@router.post("/users/{user_id}/edit-profile")
def edit_profile(
    user_id: str,
    payload: UpdateRolePayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(RoleName.OWNER))
):
    """Only Bank Owner can edit operator roles/sectors/branches."""
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    valid_roles = [r.value for r in RoleName]
    if payload.role not in valid_roles:
        raise HTTPException(status_code=400, detail="Invalid role specification.")

    target.role = RoleName(payload.role)
    target.department = payload.department
    target.branch = payload.branch
    target.token_version += 1  # Force re-authentication
    db.add(target)
    db.commit()

    write_audit_log(
        db,
        user_id=current_user.id,
        action="ROLE_CHANGE",
        resource=target.username,
        success=True,
        metadata={"target_user_id": target.id, "new_role": payload.role}
    )

    return {"status": "profile_updated", "username": target.username}
