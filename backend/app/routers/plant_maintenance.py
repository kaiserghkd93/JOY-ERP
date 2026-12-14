"""설비보전(PM) API — CRUD + 대시보드"""
from datetime import date, datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel
from typing import Optional

from app.database import get_db
from app.models.plant_maintenance import Equipment, MaintenancePlan, MaintenanceWork, EquipStatus, PlanType, WorkStatus
from app.services.doc_no import next_doc_no

router = APIRouter(prefix="/pm", tags=["설비보전"])


# ── 스키마 ────────────────────────────────────────────────────────────

class EquipIn(BaseModel):
    equip_no: Optional[str] = None
    name: str
    model: Optional[str] = None
    manufacturer: Optional[str] = None
    location: Optional[str] = None
    dept: Optional[str] = None
    install_date: Optional[date] = None
    status: str = "가동중"
    asset_no: Optional[str] = None
    note: Optional[str] = None

class PlanIn(BaseModel):
    plan_type: str = "정기점검"
    title: str
    cycle_days: int = 30
    last_done: Optional[date] = None
    next_due: Optional[date] = None
    assignee: Optional[str] = None
    std_work_min: int = 60
    note: Optional[str] = None

class WorkIn(BaseModel):
    equip_id: int
    plan_id: Optional[int] = None
    work_type: str = "정기점검"
    title: str
    start_date: date
    end_date: Optional[date] = None
    status: str = "계획"
    assignee: Optional[str] = None
    description: Optional[str] = None
    result: Optional[str] = None
    cost: float = 0
    downtime_min: int = 0

class WorkPatch(BaseModel):
    status: Optional[str] = None
    end_date: Optional[date] = None
    result: Optional[str] = None
    cost: Optional[float] = None
    downtime_min: Optional[int] = None
    assignee: Optional[str] = None


# ── 설비 CRUD ─────────────────────────────────────────────────────────

@router.get("/equipment")
def list_equipment(status: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(Equipment)
    if status:
        q = q.filter(Equipment.status == status)
    equips = q.order_by(Equipment.equip_no).all()
    result = []
    for e in equips:
        plans = db.query(MaintenancePlan).filter(
            MaintenancePlan.equip_id == e.id, MaintenancePlan.is_active == True
        ).all()
        overdue = sum(1 for p in plans if p.next_due and p.next_due < date.today())
        due_soon = sum(1 for p in plans if p.next_due and date.today() <= p.next_due <= date.today() + timedelta(days=7))
        result.append({
            "id": e.id, "equip_no": e.equip_no, "name": e.name,
            "model": e.model, "manufacturer": e.manufacturer,
            "location": e.location, "dept": e.dept,
            "install_date": e.install_date, "status": e.status,
            "asset_no": e.asset_no, "note": e.note,
            "plan_count": len(plans), "overdue_count": overdue, "due_soon_count": due_soon,
        })
    return result


@router.post("/equipment")
def create_equipment(body: EquipIn, db: Session = Depends(get_db)):
    equip_no = body.equip_no or next_doc_no(db, "EQ", "equipment", "equip_no")
    eq = Equipment(**{**body.model_dump(exclude={"equip_no"}), "equip_no": equip_no})
    db.add(eq); db.commit(); db.refresh(eq)
    return {"id": eq.id, "equip_no": eq.equip_no}


@router.patch("/equipment/{equip_id}")
def update_equipment(equip_id: int, body: EquipIn, db: Session = Depends(get_db)):
    eq = db.get(Equipment, equip_id)
    if not eq:
        raise HTTPException(404, "설비 없음")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(eq, k, v)
    db.commit()
    return {"ok": True}


@router.delete("/equipment/{equip_id}")
def delete_equipment(equip_id: int, db: Session = Depends(get_db)):
    eq = db.get(Equipment, equip_id)
    if not eq:
        raise HTTPException(404)
    db.query(MaintenancePlan).filter(MaintenancePlan.equip_id == equip_id).delete()
    db.query(MaintenanceWork).filter(MaintenanceWork.equip_id == equip_id).delete()
    db.delete(eq); db.commit()
    return {"ok": True}


# ── 점검계획 CRUD ─────────────────────────────────────────────────────

@router.get("/equipment/{equip_id}/plans")
def list_plans(equip_id: int, db: Session = Depends(get_db)):
    plans = db.query(MaintenancePlan).filter(
        MaintenancePlan.equip_id == equip_id
    ).order_by(MaintenancePlan.id).all()
    today = date.today()
    return [{
        "id": p.id, "equip_id": p.equip_id, "plan_type": p.plan_type,
        "title": p.title, "cycle_days": p.cycle_days,
        "last_done": p.last_done, "next_due": p.next_due,
        "assignee": p.assignee, "std_work_min": p.std_work_min,
        "is_active": p.is_active, "note": p.note,
        "overdue": p.next_due < today if p.next_due else False,
        "due_soon": (p.next_due and today <= p.next_due <= today + timedelta(days=7)) if p.next_due else False,
        "dday": (p.next_due - today).days if p.next_due else None,
    } for p in plans]


@router.post("/equipment/{equip_id}/plans")
def create_plan(equip_id: int, body: PlanIn, db: Session = Depends(get_db)):
    eq = db.get(Equipment, equip_id)
    if not eq:
        raise HTTPException(404, "설비 없음")
    plan = MaintenancePlan(equip_id=equip_id, **body.model_dump())
    if plan.last_done and not plan.next_due:
        plan.next_due = plan.last_done + timedelta(days=plan.cycle_days)
    db.add(plan); db.commit(); db.refresh(plan)
    return {"id": plan.id}


@router.patch("/equipment/plans/{plan_id}")
def update_plan(plan_id: int, body: PlanIn, db: Session = Depends(get_db)):
    plan = db.get(MaintenancePlan, plan_id)
    if not plan:
        raise HTTPException(404)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(plan, k, v)
    db.commit()
    return {"ok": True}


@router.delete("/equipment/plans/{plan_id}")
def delete_plan(plan_id: int, db: Session = Depends(get_db)):
    plan = db.get(MaintenancePlan, plan_id)
    if not plan:
        raise HTTPException(404)
    db.delete(plan); db.commit()
    return {"ok": True}


# ── 작업이력 CRUD ─────────────────────────────────────────────────────

@router.get("/works")
def list_works(
    equip_id: Optional[int] = None,
    status: Optional[str] = None,
    year: Optional[int] = None,
    month: Optional[int] = None,
    db: Session = Depends(get_db),
):
    from sqlalchemy import extract
    q = db.query(MaintenanceWork)
    if equip_id:
        q = q.filter(MaintenanceWork.equip_id == equip_id)
    if status:
        q = q.filter(MaintenanceWork.status == status)
    if year:
        q = q.filter(extract("year", MaintenanceWork.start_date) == year)
    if month:
        q = q.filter(extract("month", MaintenanceWork.start_date) == month)
    works = q.order_by(MaintenanceWork.start_date.desc()).all()
    result = []
    for w in works:
        eq = db.get(Equipment, w.equip_id)
        result.append({
            "id": w.id, "work_no": w.work_no,
            "equip_id": w.equip_id, "equip_name": eq.name if eq else None, "equip_no": eq.equip_no if eq else None,
            "plan_id": w.plan_id, "work_type": w.work_type,
            "title": w.title, "start_date": w.start_date, "end_date": w.end_date,
            "status": w.status, "assignee": w.assignee,
            "description": w.description, "result": w.result,
            "cost": float(w.cost or 0), "downtime_min": w.downtime_min,
        })
    return result


@router.post("/works")
def create_work(body: WorkIn, db: Session = Depends(get_db)):
    work_no = next_doc_no(db, "WO", "maintenance_work", "work_no")
    w = MaintenanceWork(work_no=work_no, **body.model_dump())
    db.add(w); db.commit(); db.refresh(w)
    # 계획에 last_done 갱신
    if body.plan_id and body.status == "완료" and body.end_date:
        plan = db.get(MaintenancePlan, body.plan_id)
        if plan:
            plan.last_done = body.end_date
            plan.next_due = body.end_date + timedelta(days=plan.cycle_days)
            db.commit()
    return {"id": w.id, "work_no": work_no}


@router.patch("/works/{work_id}")
def update_work(work_id: int, body: WorkPatch, db: Session = Depends(get_db)):
    w = db.get(MaintenanceWork, work_id)
    if not w:
        raise HTTPException(404)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(w, k, v)
    db.commit()
    if body.status == "완료" and body.end_date and w.plan_id:
        plan = db.get(MaintenancePlan, w.plan_id)
        if plan:
            plan.last_done = body.end_date
            plan.next_due = body.end_date + timedelta(days=plan.cycle_days)
            db.commit()
    return {"ok": True}


@router.delete("/works/{work_id}")
def delete_work(work_id: int, db: Session = Depends(get_db)):
    w = db.get(MaintenanceWork, work_id)
    if not w:
        raise HTTPException(404)
    db.delete(w); db.commit()
    return {"ok": True}


# ── 대시보드 ──────────────────────────────────────────────────────────

@router.get("/dashboard")
def pm_dashboard(db: Session = Depends(get_db)):
    today = date.today()
    total_equip = db.query(func.count(Equipment.id)).filter(Equipment.status != "폐기").scalar() or 0
    all_plans = db.query(MaintenancePlan).filter(MaintenancePlan.is_active == True).all()
    overdue = [p for p in all_plans if p.next_due and p.next_due < today]
    due_soon = [p for p in all_plans if p.next_due and today <= p.next_due <= today + timedelta(days=7)]
    this_month_works = db.query(MaintenanceWork).filter(
        func.extract("year", MaintenanceWork.start_date) == today.year,
        func.extract("month", MaintenanceWork.start_date) == today.month,
    ).all()
    total_cost = sum(float(w.cost or 0) for w in this_month_works)
    total_downtime = sum(w.downtime_min or 0 for w in this_month_works)

    # 기한 초과 목록
    overdue_list = []
    for p in overdue:
        eq = db.get(Equipment, p.equip_id)
        overdue_list.append({
            "plan_id": p.id, "equip_id": p.equip_id,
            "equip_name": eq.name if eq else None, "equip_no": eq.equip_no if eq else None,
            "plan_type": p.plan_type, "title": p.title,
            "next_due": p.next_due,
            "dday": (p.next_due - today).days,
            "assignee": p.assignee,
        })
    due_soon_list = []
    for p in due_soon:
        eq = db.get(Equipment, p.equip_id)
        due_soon_list.append({
            "plan_id": p.id, "equip_id": p.equip_id,
            "equip_name": eq.name if eq else None, "equip_no": eq.equip_no if eq else None,
            "plan_type": p.plan_type, "title": p.title,
            "next_due": p.next_due,
            "dday": (p.next_due - today).days,
            "assignee": p.assignee,
        })
    overdue_list.sort(key=lambda x: x["dday"])
    due_soon_list.sort(key=lambda x: x["dday"])

    return {
        "total_equip": total_equip,
        "total_plans": len(all_plans),
        "overdue_count": len(overdue),
        "due_soon_count": len(due_soon),
        "this_month_work_count": len(this_month_works),
        "this_month_cost": round(total_cost, 0),
        "this_month_downtime_min": total_downtime,
        "overdue_list": overdue_list,
        "due_soon_list": due_soon_list,
    }
