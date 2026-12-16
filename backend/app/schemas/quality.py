from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, field_validator
from app.models.quality import InspectionResult, DisposalType, ClaimStatus, M4Category, ApprovalStatus, StandardStatus

# 구버전 DB에 영문 키 이름으로 저장된 값 → 현재 한글 값 enum으로 변환
_RESULT_LEGACY = {"pending_insp": "검사대기", "pass_": "합격", "fail": "불합격", "partial": "부분합격"}
_DISPOSAL_LEGACY = {"return_": "반품", "scrap": "폐기", "concession": "특채", "pending": "보류", "accepted": "합격"}
_APPROVAL_LEGACY = {"draft": "작성중", "pending": "승인대기", "rejected": "반려", "approved": "승인완료", "confirmed": "최종확정"}


class InspectionCreate(BaseModel):
    gr_no: str
    inspect_date: date
    pass_qty: int
    fail_qty: int
    disposal: DisposalType = DisposalType.pending
    defect_note: str | None = None
    standard_id: int | None = None   # 검사기준 연결 (있으면 자동판정)
    lot_size: int | None = None      # 입고수량 (샘플링 근거 저장용)


class InspectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    gr_no: str
    inspect_date: date
    inspect_qty: int
    pass_qty: int
    fail_qty: int
    result: InspectionResult | None = None
    disposal: DisposalType | None = None
    defect_note: str | None
    approval_status: ApprovalStatus | None = None

    @field_validator("result", mode="before")
    @classmethod
    def _coerce_result(cls, v):
        return _RESULT_LEGACY.get(str(v), v) if v is not None else v

    @field_validator("disposal", mode="before")
    @classmethod
    def _coerce_disposal(cls, v):
        return _DISPOSAL_LEGACY.get(str(v), v) if v is not None else v

    @field_validator("approval_status", mode="before")
    @classmethod
    def _coerce_approval(cls, v):
        return _APPROVAL_LEGACY.get(str(v), v) if v is not None else v
    inspector_id: str | None = None
    requested_at: datetime | None = None
    approver_id: str | None = None
    approved_at: datetime | None = None
    rejection_reason: str | None = None
    confirmer_id: str | None = None
    confirmed_at: datetime | None = None
    standard_id: int | None = None
    lot_size: int | None = None
    sample_size: int | None = None
    ac: int | None = None
    re: int | None = None
    inspect_type: str | None = None
    insp_items: str | None = None
    part_no: str | None = None
    part_name: str | None = None
    partner_id: str | None = None
    partner_name: str | None = None


class ClaimCreate(BaseModel):
    partner_id: str
    part_no: str
    occur_date: date
    defect_type: str
    defect_qty: int = 0
    m4_category: M4Category | None = None
    why1: str | None = None
    why2: str | None = None
    why3: str | None = None
    why4: str | None = None
    why5: str | None = None
    corrective_action: str | None = None
    preventive_action: str | None = None


class ClaimUpdate(BaseModel):
    m4_category: M4Category | None = None
    why1: str | None = None
    why2: str | None = None
    why3: str | None = None
    why4: str | None = None
    why5: str | None = None
    corrective_action: str | None = None
    preventive_action: str | None = None
    # 8D 필드
    d1_team: str | None = None
    d2_desc: str | None = None
    d3_containment: str | None = None
    d4_root_cause: str | None = None
    d5_corrective: str | None = None
    d6_implemented: str | None = None
    d7_preventive: str | None = None
    d8_verification: str | None = None
    d1_date: date | None = None
    d2_date: date | None = None
    d3_date: date | None = None
    d4_date: date | None = None
    d5_date: date | None = None
    d6_date: date | None = None
    d7_date: date | None = None
    d8_date: date | None = None
    status: ClaimStatus | None = None


class ClaimOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    claim_no: str
    partner_id: str
    part_no: str
    occur_date: date
    defect_type: str
    defect_qty: int
    m4_category: M4Category | None
    why1: str | None
    why2: str | None
    why3: str | None
    why4: str | None
    why5: str | None
    corrective_action: str | None
    preventive_action: str | None
    # 8D 필드
    d1_team: str | None = None
    d2_desc: str | None = None
    d3_containment: str | None = None
    d4_root_cause: str | None = None
    d5_corrective: str | None = None
    d6_implemented: str | None = None
    d7_preventive: str | None = None
    d8_verification: str | None = None
    d1_date: date | None = None
    d2_date: date | None = None
    d3_date: date | None = None
    d4_date: date | None = None
    d5_date: date | None = None
    d6_date: date | None = None
    d7_date: date | None = None
    d8_date: date | None = None
    status: ClaimStatus


class SamplingPlanOut(BaseModel):
    lot_size: int
    level: str
    aql: float
    code_letter: str
    sample_size: int
    ac: int | None
    re: int | None
    aql_used: float


class DefectRateOut(BaseModel):
    partner_id: str
    total_inspect: int
    total_fail: int
    defect_rate: float


# ── NCR + 이의신청 ──────────────────────────────────────────────────

from app.models.quality import NcrOccurType, NcrStatus, NcrDisposal, AppealStatus  # noqa (conditional import ok)


class AppealOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    ncr_no: str
    partner_id: str
    appeal_reason: str
    evidence_text: str | None
    status: AppealStatus
    reviewer_id: str | None
    review_note: str | None
    reviewed_at: datetime | None
    created_at: datetime


class NcrCreate(BaseModel):
    part_no: str
    partner_id: str | None = None
    gr_no: str | None = None
    inspection_id: int | None = None
    occur_type: NcrOccurType = NcrOccurType.receipt
    defect_type: str
    defect_qty: int = 0
    disposal: NcrDisposal = NcrDisposal.pending
    note: str | None = None


class NcrUpdate(BaseModel):
    disposal: NcrDisposal | None = None
    status: NcrStatus | None = None
    d1_team: str | None = None
    d2_desc: str | None = None
    d3_containment: str | None = None
    d4_root_cause: str | None = None
    d5_corrective: str | None = None
    d6_implemented: str | None = None
    d7_preventive: str | None = None
    d8_verification: str | None = None
    note: str | None = None
    due_date: date | None = None


class NcrOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    ncr_no: str
    gr_no: str | None
    inspection_id: int | None
    part_no: str
    item_name: str | None = None
    partner_id: str | None
    partner_name: str | None = None
    occur_type: NcrOccurType
    defect_type: str
    defect_qty: int
    disposal: NcrDisposal
    status: NcrStatus
    d1_team: str | None
    d2_desc: str | None
    d3_containment: str | None
    d4_root_cause: str | None
    d5_corrective: str | None
    d6_implemented: str | None
    d7_preventive: str | None
    d8_verification: str | None
    note: str | None
    notified_at: datetime | None
    created_at: datetime
    closed_at: datetime | None
    due_date: date | None = None
    capa_status: str | None = None
    capa_submitted_at: datetime | None = None
    capa_approved_at: datetime | None = None
    capa_review_note: str | None = None
    appeals: list[AppealOut] = []


# ── 검사기준 마스터 ─────────────────────────────────────────────────

class InspectionItemCreate(BaseModel):
    item_name: str
    measure_position: str | None = None
    spec_nominal: float | None = None
    spec_upper: float | None = None
    spec_lower: float | None = None
    unit: str = "mm"
    is_critical: bool = False
    is_special: bool = False
    method: str | None = None
    equipment: str | None = None
    frequency: str = "매회"
    skip_condition: str | None = None
    inspect_condition: str | None = None
    sort_order: int = 0


class InspectionItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    standard_id: int
    item_name: str
    measure_position: str | None
    spec_nominal: float | None
    spec_upper: float | None
    spec_lower: float | None
    unit: str
    is_critical: bool
    is_special: bool
    method: str | None
    equipment: str | None
    frequency: str
    skip_condition: str | None
    inspect_condition: str | None
    sort_order: int


class StandardCreate(BaseModel):
    part_no: str
    partner_id: str | None = None
    drawing_no: str | None = None
    drawing_rev: str | None = None
    sampling_level: str = "II"
    aql: float = 1.0
    note: str | None = None
    effective_date: date | None = None
    items: list[InspectionItemCreate] = []


class StandardOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    std_no: str
    std_rev: str
    part_no: str
    partner_id: str | None
    drawing_no: str | None
    drawing_rev: str | None
    sampling_level: str
    aql: float
    status: StandardStatus
    approver_id: str | None
    approved_at: datetime | None
    effective_date: date | None
    note: str | None
    created_at: datetime
    items: list[InspectionItemOut] = []
