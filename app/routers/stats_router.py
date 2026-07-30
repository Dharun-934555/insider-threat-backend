from datetime import datetime, time, timedelta
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, RoleName, RiskLevel, Alert, AuditLog
from app.core.rbac import require_roles

router = APIRouter(prefix="/api/stats", tags=["dashboard-analytics"])

PORTAL_ROLES = (RoleName.OWNER, RoleName.SECURITY_ADMIN, RoleName.MAIN_BRANCH_AUTHORITY, RoleName.AUDITOR)


@router.get("/dashboard")
def get_dashboard_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*PORTAL_ROLES))
):
    # Time window limits
    today_start = datetime.combine(datetime.utcnow().date(), time.min)

    # 1. User counts
    total_employees = db.query(User).filter(User.role == RoleName.EMPLOYEE).count()
    total_managers = db.query(User).filter(User.role == RoleName.MANAGER).count()
    
    online_users = db.query(User).filter(User.status == "online").count()
    offline_users = db.query(User).filter(User.status == "offline").count()
    
    locked_accounts = db.query(User).filter(User.is_locked == True).count()
    blocked_accounts = db.query(User).filter((User.is_locked == True) | (User.is_active == False)).count()
    active_sessions = online_users  # Direct correlation

    # 2. Risk counts
    medium_risk_users = db.query(User).filter(User.current_risk_level == RiskLevel.MEDIUM).count()
    high_risk_users = db.query(User).filter(User.current_risk_level == RiskLevel.HIGH).count()
    critical_risk_users = db.query(User).filter(User.current_risk_level == RiskLevel.CRITICAL).count()

    # 3. Incident counts
    today_alerts = db.query(Alert).filter(Alert.created_at >= today_start).count()
    critical_incidents = db.query(Alert).filter(Alert.risk_level == RiskLevel.CRITICAL).count()

    # 4. Login stream stats
    suspicious_logins = db.query(AuditLog).filter(
        AuditLog.action == "LOGIN",
        AuditLog.risk_score_at_time >= 30
    ).count()
    
    failed_logins = db.query(AuditLog).filter(
        AuditLog.action == "LOGIN",
        AuditLog.success == False
    ).count()

    # 5. Department statistics
    dept_stats = []
    depts = db.query(User.department, func.avg(User.current_risk_score), func.count(User.id)).group_by(User.department).all()
    for dept_name, avg_risk, count in depts:
        if dept_name:
            dept_stats.append({
                "department": dept_name,
                "avg_risk": round(float(avg_risk or 0), 1),
                "count": count
            })

    # Add defaults if empty
    if not dept_stats:
        dept_stats = [
            {"department": "Retail Banking", "avg_risk": 15.0, "count": 10},
            {"department": "Investment Sector", "avg_risk": 42.5, "count": 5},
            {"department": "Corporate Desk", "avg_risk": 8.0, "count": 8},
            {"department": "Security & IT", "avg_risk": 22.0, "count": 4}
        ]

    # 6. Branch statistics
    branch_stats = []
    branches = db.query(User.branch, func.avg(User.current_risk_score), func.count(User.id)).group_by(User.branch).all()
    for branch_name, avg_risk, count in branches:
        if branch_name:
            branch_stats.append({
                "branch": branch_name,
                "avg_risk": round(float(avg_risk or 0), 1),
                "count": count
            })

    if not branch_stats:
        branch_stats = [
            {"branch": "Main Branch", "avg_risk": 24.2, "count": 12},
            {"branch": "HQ Annex", "avg_risk": 18.0, "count": 8},
            {"branch": "Downtown Office", "avg_risk": 38.5, "count": 4},
            {"branch": "West Suburb", "avg_risk": 5.0, "count": 3}
        ]

    # 7. Risk Distribution Chart
    risk_distribution = [
        {"name": "Low Risk", "value": db.query(User).filter(User.current_risk_level == RiskLevel.LOW).count()},
        {"name": "Medium Risk", "value": medium_risk_users},
        {"name": "High Risk", "value": high_risk_users},
        {"name": "Critical Risk", "value": critical_risk_users}
    ]

    # 8. Recent events stream
    recent_logs = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(10).all()
    events = []
    for log in recent_logs:
        username = log.user.username if log.user else "System"
        role = log.user.role.value if log.user else "system"
        events.append({
            "id": log.id,
            "timestamp": log.timestamp,
            "username": username,
            "role": role,
            "action": log.action,
            "resource": log.resource,
            "ip_address": log.ip_address,
            "success": log.success,
            "risk_score": log.risk_score_at_time,
            "type": "audit"
        })

    # Return response payload
    return {
        "metrics": {
            "total_employees": total_employees,
            "total_managers": total_managers,
            "online_users": online_users,
            "offline_users": offline_users,
            "locked_accounts": locked_accounts,
            "blocked_accounts": blocked_accounts,
            "active_sessions": active_sessions,
            "today_alerts": today_alerts,
            "medium_risk_users": medium_risk_users,
            "high_risk_users": high_risk_users,
            "critical_risk_users": critical_risk_users,
            "critical_incidents": critical_incidents,
            "suspicious_logins": suspicious_logins,
            "failed_logins": failed_logins
        },
        "department_statistics": dept_stats,
        "branch_statistics": branch_stats,
        "risk_distribution": risk_distribution,
        "recent_events": events
    }


@router.get("/analytics")
def get_analytics_graphs(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*PORTAL_ROLES))
):
    # Risk trend over last 7 days (simulated daily counts from alerts DB)
    trend_data = []
    now = datetime.utcnow()
    for i in range(6, -1, -1):
        day = now - timedelta(days=i)
        start_t = datetime.combine(day.date(), time.min)
        end_t = datetime.combine(day.date(), time.max)
        
        alert_count = db.query(Alert).filter(
            Alert.created_at >= start_t,
            Alert.created_at <= end_t
        ).count()
        
        trend_data.append({
            "date": day.strftime("%b %d"),
            "alerts": alert_count,
            "risk_level": round(float(db.query(func.avg(AuditLog.risk_score_at_time)).filter(
                AuditLog.timestamp >= start_t,
                AuditLog.timestamp <= end_t
            ).scalar() or 0), 1)
        })

    # Most accessed modules
    module_stats = []
    modules = db.query(AuditLog.resource, func.count(AuditLog.id)).filter(
        AuditLog.resource != None,
        AuditLog.resource != ""
    ).group_by(AuditLog.resource).order_by(func.count(AuditLog.id).desc()).limit(5).all()

    for res, count in modules:
        module_stats.append({"name": res, "access_count": count})

    if not module_stats:
        module_stats = [
            {"name": "Core-Banking-DB-Prod", "access_count": 85},
            {"name": "Vault-Credentials", "access_count": 34},
            {"name": "Customer-Credit-Logs", "access_count": 18},
            {"name": "Audit-Tamper-Checker", "access_count": 12}
        ]

    # Most risky users
    risky_users = []
    users = db.query(User).order_by(User.current_risk_score.desc()).limit(5).all()
    for u in users:
        risky_users.append({
            "username": u.username,
            "role": u.role.value,
            "risk_score": u.current_risk_score,
            "risk_level": u.current_risk_level.value if u.current_risk_level else "low",
            "department": u.department or "Operations"
        })

    return {
        "risk_trend": trend_data,
        "most_accessed_modules": module_stats,
        "most_risky_users": risky_users
    }
