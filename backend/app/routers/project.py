from __future__ import annotations
from typing import Optional, List
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text

from app.database import get_db
from app.models.project import Project, ProjectTask, ProjectLink
from app.services.doc_no import next_doc_no

router = APIRouter(prefix="/project", tags=["project"])


# ── Pydantic schemas ────────────────────────────────────────────────

class ProjectIn(BaseModel):
    name: str
    description: Optional[str] = None
    customer_id: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    budget: Optional[float] = None
    status: str = '계획'
    manager: Optional[str] = None
    dept: Optional[str] = None
    created_by: Optional[str] = None


class TaskIn(BaseModel):
    project_id: int
    parent_id: Optional[int] = None
    seq: int = 0
    title: str
    task_type: str = 'WBS'
    dept: Optional[str] = None
    assignee: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    progress: int = 0
    budget_amt: Optional[float] = None
    actual_amt: Optional[float] = None
    status: str = '대기'
    notes: Optional[str] = None


class LinkIn(BaseModel):
    project_id: int
    link_type: str
    ref_no: str
    description: Optional[str] = None


# ── 프로젝트 CRUD ───────────────────────────────────────────────────

@router.get("")
def list_projects(
    status: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    q = db.query(Project)
    if status:
        q = q.filter(Project.status == status)
    rows = q.order_by(Project.created_at.desc()).all()
    result = []
    for p in rows:
        # 태스크 집계
        tasks = db.query(ProjectTask).filter(ProjectTask.project_id == p.id).all()
        total = len(tasks)
        done = sum(1 for t in tasks if t.status == '완료')
        avg_prog = int(sum(t.progress for t in tasks) / total) if total else 0
        # 연계 수
        links = db.query(ProjectLink).filter(ProjectLink.project_id == p.id).count()
        result.append({
            "id": p.id,
            "project_no": p.project_no,
            "name": p.name,
            "description": p.description,
            "customer_id": p.customer_id,
            "start_date": str(p.start_date) if p.start_date else None,
            "end_date": str(p.end_date) if p.end_date else None,
            "budget": float(p.budget) if p.budget else 0,
            "status": p.status,
            "manager": p.manager,
            "dept": p.dept,
            "created_by": p.created_by,
            "created_at": str(p.created_at),
            "task_total": total,
            "task_done": done,
            "progress": avg_prog,
            "link_count": links,
        })
    return result


@router.get("/{project_id}")
def get_project(project_id: int, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "프로젝트 없음")
    tasks = db.query(ProjectTask).filter(
        ProjectTask.project_id == project_id
    ).order_by(ProjectTask.seq).all()
    links = db.query(ProjectLink).filter(ProjectLink.project_id == project_id).all()

    # 고객사명 조회
    customer_name = None
    if p.customer_id:
        row = db.execute(
            text("SELECT name FROM partner WHERE partner_id = :pid"),
            {"pid": p.customer_id}
        ).fetchone()
        if row:
            customer_name = row[0]

    # 예산 대비 실적 집계
    total_budget = sum(float(t.budget_amt or 0) for t in tasks)
    total_actual = sum(float(t.actual_amt or 0) for t in tasks)

    return {
        "id": p.id,
        "project_no": p.project_no,
        "name": p.name,
        "description": p.description,
        "customer_id": p.customer_id,
        "customer_name": customer_name,
        "start_date": str(p.start_date) if p.start_date else None,
        "end_date": str(p.end_date) if p.end_date else None,
        "budget": float(p.budget) if p.budget else 0,
        "status": p.status,
        "manager": p.manager,
        "dept": p.dept,
        "created_by": p.created_by,
        "created_at": str(p.created_at),
        "tasks": [_task_dict(t) for t in tasks],
        "links": [_link_dict(l) for l in links],
        "total_budget": total_budget,
        "total_actual": total_actual,
    }


@router.post("")
def create_project(body: ProjectIn, db: Session = Depends(get_db)):
    pno = next_doc_no(db, "PS", "project", "project_no")
    p = Project(project_no=pno, **body.model_dump())
    db.add(p)
    db.commit()
    db.refresh(p)
    return {"id": p.id, "project_no": p.project_no}


@router.patch("/{project_id}")
def update_project(project_id: int, body: dict, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "프로젝트 없음")
    for k, v in body.items():
        if hasattr(p, k):
            setattr(p, k, v)
    db.commit()
    return {"ok": True}


@router.delete("/{project_id}")
def delete_project(project_id: int, db: Session = Depends(get_db)):
    db.query(ProjectLink).filter(ProjectLink.project_id == project_id).delete()
    db.query(ProjectTask).filter(ProjectTask.project_id == project_id).delete()
    p = db.get(Project, project_id)
    if p:
        db.delete(p)
    db.commit()
    return {"ok": True}


# ── WBS/태스크 CRUD ─────────────────────────────────────────────────

@router.get("/{project_id}/tasks")
def get_tasks(project_id: int, db: Session = Depends(get_db)):
    tasks = db.query(ProjectTask).filter(
        ProjectTask.project_id == project_id
    ).order_by(ProjectTask.seq).all()
    return [_task_dict(t) for t in tasks]


@router.post("/tasks")
def create_task(body: TaskIn, db: Session = Depends(get_db)):
    t = ProjectTask(**body.model_dump())
    db.add(t)
    db.commit()
    db.refresh(t)
    return _task_dict(t)


@router.patch("/tasks/{task_id}")
def update_task(task_id: int, body: dict, db: Session = Depends(get_db)):
    t = db.get(ProjectTask, task_id)
    if not t:
        raise HTTPException(404, "태스크 없음")
    for k, v in body.items():
        if hasattr(t, k):
            setattr(t, k, v)
    db.commit()
    return _task_dict(t)


@router.delete("/tasks/{task_id}")
def delete_task(task_id: int, db: Session = Depends(get_db)):
    t = db.get(ProjectTask, task_id)
    if t:
        db.delete(t)
        db.commit()
    return {"ok": True}


# ── 연계 관리 ───────────────────────────────────────────────────────

@router.get("/{project_id}/links")
def get_links(project_id: int, db: Session = Depends(get_db)):
    links = db.query(ProjectLink).filter(ProjectLink.project_id == project_id).all()
    result = []
    for lk in links:
        d = _link_dict(lk)
        # 연계 항목 상세 보강
        if lk.link_type == 'PO':
            row = db.execute(
                text("SELECT part_no, item_name, partner_id, due_date FROM purchase_order WHERE po_no=:n"),
                {"n": lk.ref_no}
            ).fetchone()
            if row:
                d["detail"] = {"part_no": row[0], "item_name": row[1], "partner_id": row[2], "due_date": str(row[3]) if row[3] else None}
        elif lk.link_type == 'SO':
            row = db.execute(
                text("SELECT part_no, item_name, partner_id, due_date FROM sales_order WHERE so_no=:n"),
                {"n": lk.ref_no}
            ).fetchone()
            if row:
                d["detail"] = {"part_no": row[0], "item_name": row[1], "partner_id": row[2], "due_date": str(row[3]) if row[3] else None}
        elif lk.link_type == '개선과제':
            row = db.execute(
                text("SELECT title, status, target_date FROM improvement_request WHERE id=:n"),
                {"n": lk.ref_no}
            ).fetchone()
            if row:
                d["detail"] = {"title": row[0], "status": row[1], "target_date": str(row[2]) if row[2] else None}
        result.append(d)
    return result


@router.post("/links")
def create_link(body: LinkIn, db: Session = Depends(get_db)):
    lk = ProjectLink(**body.model_dump())
    db.add(lk)
    db.commit()
    db.refresh(lk)
    return _link_dict(lk)


@router.delete("/links/{link_id}")
def delete_link(link_id: int, db: Session = Depends(get_db)):
    lk = db.get(ProjectLink, link_id)
    if lk:
        db.delete(lk)
        db.commit()
    return {"ok": True}


# ── 대시보드 집계 ────────────────────────────────────────────────────

@router.get("/dashboard/summary")
def dashboard(db: Session = Depends(get_db)):
    projects = db.query(Project).all()
    status_counts = {}
    for p in projects:
        status_counts[p.status] = status_counts.get(p.status, 0) + 1

    # 마감 임박 태스크 (D-7 이내)
    upcoming = db.execute(text("""
        SELECT pt.id, pt.title, pt.end_date, pt.status, p.project_no, p.name as pname, pt.assignee
        FROM project_task pt
        JOIN project p ON p.id = pt.project_id
        WHERE pt.end_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '7 days'
          AND pt.status != '완료'
        ORDER BY pt.end_date
        LIMIT 20
    """)).fetchall()

    # D-day 초과 태스크
    overdue = db.execute(text("""
        SELECT pt.id, pt.title, pt.end_date, pt.status, p.project_no, p.name as pname, pt.assignee
        FROM project_task pt
        JOIN project p ON p.id = pt.project_id
        WHERE pt.end_date < CURRENT_DATE AND pt.status != '완료'
        ORDER BY pt.end_date
        LIMIT 20
    """)).fetchall()

    return {
        "total": len(projects),
        "status_counts": status_counts,
        "upcoming_tasks": [
            {"id": r[0], "title": r[1], "end_date": str(r[2]), "status": r[3],
             "project_no": r[4], "project_name": r[5], "assignee": r[6]}
            for r in upcoming
        ],
        "overdue_tasks": [
            {"id": r[0], "title": r[1], "end_date": str(r[2]), "status": r[3],
             "project_no": r[4], "project_name": r[5], "assignee": r[6]}
            for r in overdue
        ],
    }


# ── 헬퍼 ─────────────────────────────────────────────────────────────

def _task_dict(t: ProjectTask) -> dict:
    return {
        "id": t.id,
        "project_id": t.project_id,
        "parent_id": t.parent_id,
        "seq": t.seq,
        "title": t.title,
        "task_type": t.task_type,
        "dept": t.dept,
        "assignee": t.assignee,
        "start_date": str(t.start_date) if t.start_date else None,
        "end_date": str(t.end_date) if t.end_date else None,
        "progress": t.progress,
        "budget_amt": float(t.budget_amt) if t.budget_amt else 0,
        "actual_amt": float(t.actual_amt) if t.actual_amt else 0,
        "status": t.status,
        "notes": t.notes,
    }


def _link_dict(lk: ProjectLink) -> dict:
    return {
        "id": lk.id,
        "project_id": lk.project_id,
        "link_type": lk.link_type,
        "ref_no": lk.ref_no,
        "description": lk.description,
        "created_at": str(lk.created_at),
    }
