"""설비보전(PM) 모델 — 설비 등록, 점검계획, 작업이력"""
from datetime import date, datetime
from sqlalchemy import String, Integer, Numeric, Boolean, Date, DateTime, Text, ForeignKey
from sqlalchemy import Enum as SAEnum
from sqlalchemy.orm import Mapped, mapped_column
from app.database import Base
import enum


class EquipStatus(str, enum.Enum):
    active   = "가동중"
    idle     = "대기"
    repair   = "수리중"
    obsolete = "폐기"


class Equipment(Base):
    """설비 마스터"""
    __tablename__ = "equipment"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    equip_no: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    model: Mapped[str | None] = mapped_column(String(100))
    manufacturer: Mapped[str | None] = mapped_column(String(100))
    location: Mapped[str | None] = mapped_column(String(100))
    dept: Mapped[str | None] = mapped_column(String(50))
    install_date: Mapped[date | None] = mapped_column(Date)
    status: Mapped[EquipStatus] = mapped_column(SAEnum(EquipStatus, native_enum=False), default=EquipStatus.active)
    asset_no: Mapped[str | None] = mapped_column(String(50))
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)


class PlanType(str, enum.Enum):
    pm = "예방보전"
    check = "정기점검"
    lubrication = "윤활"
    calibration = "교정"


class MaintenancePlan(Base):
    """점검계획 마스터 — 설비별 주기·담당자"""
    __tablename__ = "maintenance_plan"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    equip_id: Mapped[int] = mapped_column(ForeignKey("equipment.id"), nullable=False, index=True)
    plan_type: Mapped[PlanType] = mapped_column(SAEnum(PlanType, native_enum=False), default=PlanType.check)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    cycle_days: Mapped[int] = mapped_column(Integer, default=30)
    last_done: Mapped[date | None] = mapped_column(Date)
    next_due: Mapped[date | None] = mapped_column(Date)
    assignee: Mapped[str | None] = mapped_column(String(50))
    std_work_min: Mapped[int] = mapped_column(Integer, default=60)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)


class WorkStatus(str, enum.Enum):
    planned   = "계획"
    ongoing   = "진행중"
    done      = "완료"
    cancelled = "취소"


class MaintenanceWork(Base):
    """보전작업 실적"""
    __tablename__ = "maintenance_work"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    equip_id: Mapped[int] = mapped_column(ForeignKey("equipment.id"), nullable=False, index=True)
    plan_id: Mapped[int | None] = mapped_column(ForeignKey("maintenance_plan.id"), nullable=True)
    work_no: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    work_type: Mapped[str] = mapped_column(String(30), default="정기점검")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date | None] = mapped_column(Date)
    status: Mapped[WorkStatus] = mapped_column(SAEnum(WorkStatus, native_enum=False), default=WorkStatus.planned)
    assignee: Mapped[str | None] = mapped_column(String(50))
    description: Mapped[str | None] = mapped_column(Text)
    result: Mapped[str | None] = mapped_column(Text)
    cost: Mapped[float] = mapped_column(Numeric(15, 2), default=0)
    downtime_min: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)
