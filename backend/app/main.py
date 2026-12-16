import os, hashlib  # noqa
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from app.database import engine, Base, SessionLocal
from app.routers import master, purchase, ledger, sales, quality, production, dashboard
from app.routers import purchase_group, invoice, auto_order, import_ls, bom, reports, cost, mold, mes_sync
from app.routers import auth, portal, admin_import, monthly_sales, monthly_purchase, sales_target
from app.routers import material, mrp, cost_actual
from app.routers import taxbill as taxbill_router
from app.routers import project as project_router
from app.models import project as _project_models  # noqa: ensure project tables
from app.routers import kpi_target
from app.routers import receivable as receivable_router
from app.models.sales import Payment as _payment_model  # noqa: ensure payment table
from app.models import kpi as _kpi_models  # noqa: ensure kpi_target table
from app.routers import inventory_adj
from app.routers import quality_advanced
from app.routers import lot
from app.routers import supplier_score, audit as audit_router
from app.routers import tps as tps_router, kaizen as kaizen_router
from app.routers import improvement as improvement_router
from app.routers import purchase_request as pr_router
from app.routers import general_purchase as gpr_router
from app.routers import admin_maintenance
from app.routers import mes_floor as mes_floor_router
from app.routers import mes_monitor as mes_monitor_router
from app.models import mes_floor as _mes_floor_models  # noqa: ensure MES tables
from app.routers import plant_maintenance as pm_router
from app.models import plant_maintenance as _pm_models  # noqa: ensure PM tables
from app.routers import hr as hr_router
from app.models import hr as _hr_models  # noqa: ensure HR tables
from app.models.production import WeeklyPlan as _weekly_plan_model  # noqa: ensure weekly_plan table
from app.models import improvement as _improvement_models  # noqa: ensure table
from app.models import quality_advanced as _qa_models  # noqa: ensure tables
from app.models import inventory_adj as _inv_adj_models  # noqa: ensure tables registered
from app.models import audit as _audit_models  # noqa: ensure audit_log table
from app.models import tps as _tps_models  # noqa: ensure TPS tables
from app.models.quality import OqcInspection as _oqc_model  # noqa: ensure oqc_inspection table

Base.metadata.create_all(bind=engine, checkfirst=True)

from sqlalchemy import text as _text
with engine.connect() as _conn:
    for _sql in [
        "ALTER TABLE \"user\" ADD COLUMN IF NOT EXISTS phone VARCHAR(30)",
        "ALTER TABLE purchase_order_group ADD COLUMN IF NOT EXISTS created_by VARCHAR(50)",
        "ALTER TABLE invoice ADD COLUMN IF NOT EXISTS closing_type VARCHAR(10)",
        "ALTER TABLE invoice ADD COLUMN IF NOT EXISTS due_date DATE",
        "ALTER TABLE purchase_order ADD COLUMN IF NOT EXISTS po_type VARCHAR(20) DEFAULT 'outsource'",
        "ALTER TABLE purchase_order ADD COLUMN IF NOT EXISTS approval_status VARCHAR(20) DEFAULT '작성중'",
        "ALTER TABLE purchase_order ADD COLUMN IF NOT EXISTS approval_comment TEXT",
        "ALTER TABLE item ADD COLUMN IF NOT EXISTS avg_cost NUMERIC(15,4) DEFAULT 0",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS approval_status VARCHAR(20) DEFAULT '작성중'",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS inspector_id VARCHAR(50)",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS requested_at TIMESTAMP",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS approver_id VARCHAR(50)",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS rejection_reason TEXT",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS confirmer_id VARCHAR(50)",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMP",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS standard_id INTEGER",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS lot_size INTEGER",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS sample_size INTEGER",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS ac INTEGER",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS re INTEGER",
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS inspect_type VARCHAR(20)",
        # 담당자 FK 제약 해제 — 실명(원현/신우성/김필수) 직접 저장
        "ALTER TABLE inspection DROP CONSTRAINT IF EXISTS inspection_inspector_id_fkey",
        "ALTER TABLE inspection DROP CONSTRAINT IF EXISTS inspection_approver_id_fkey",
        "ALTER TABLE inspection DROP CONSTRAINT IF EXISTS inspection_confirmer_id_fkey",
        # 기존 데이터 담당자명 일괄 치환
        "UPDATE inspection SET inspector_id = '원현이' WHERE inspector_id IS NOT NULL",
        "UPDATE inspection SET approver_id = '신우성' WHERE approver_id IS NOT NULL",
        "UPDATE inspection SET confirmer_id = '김필수' WHERE confirmer_id IS NOT NULL",
        "ALTER TABLE mold ADD COLUMN IF NOT EXISTS lent_to_partner_id VARCHAR(50)",
        "ALTER TABLE mold ADD COLUMN IF NOT EXISTS lent_date DATE",
        # BOM 사출 특화 확장
        "ALTER TABLE bom_line ADD COLUMN IF NOT EXISTS net_weight_g NUMERIC(12,4) DEFAULT 0",
        "ALTER TABLE bom_line ADD COLUMN IF NOT EXISTS runner_weight_g NUMERIC(12,4) DEFAULT 0",
        "ALTER TABLE bom_line ADD COLUMN IF NOT EXISTS std_defect_rate NUMERIC(6,3) DEFAULT 0",
        "ALTER TABLE bom_line ADD COLUMN IF NOT EXISTS std_purge_loss_kg NUMERIC(10,4) DEFAULT 0",
        "ALTER TABLE bom_line ADD COLUMN IF NOT EXISTS std_startup_loss_kg NUMERIC(10,4) DEFAULT 0",
        "ALTER TABLE bom_line ADD COLUMN IF NOT EXISTS regrind_ratio NUMERIC(6,3) DEFAULT 0",
        "ALTER TABLE bom_line ADD COLUMN IF NOT EXISTS plan_std_qty NUMERIC(15,4)",
        "ALTER TABLE bom_line ADD COLUMN IF NOT EXISTS actual_deduct_base NUMERIC(15,4)",
        # 외주 납품수량 추적 (거래명세표 기준)
        "ALTER TABLE receipt ADD COLUMN IF NOT EXISTS delivered_qty INTEGER DEFAULT 0",
        "ALTER TABLE receipt ADD COLUMN IF NOT EXISTS return_qty INTEGER DEFAULT 0",
        "ALTER TABLE receipt ADD COLUMN IF NOT EXISTS return_reason VARCHAR(200)",
        # 포털 수동 납품(발주 없는 품목)을 위해 po_no nullable 허용
        "ALTER TABLE receipt ALTER COLUMN po_no DROP NOT NULL",
        # 공정/출하 불량 — 발생경로 구분 (자체생산/외주)
        "ALTER TABLE process_outgoing_defect ADD COLUMN IF NOT EXISTS source_type VARCHAR(20) DEFAULT '자체생산'",
        "ALTER TABLE process_outgoing_defect ADD COLUMN IF NOT EXISTS partner_id VARCHAR(50)",
        # 수입검사 결과 Enum에 검사대기 추가는 DDL AUTOCOMMIT 블록에서 처리
        # NCR / 이의신청 (Base.metadata.create_all로 테이블 자동 생성)
        # LOT 번호 관리
        "ALTER TABLE receipt ADD COLUMN IF NOT EXISTS lot_no VARCHAR(50)",
        "ALTER TABLE stock_ledger ADD COLUMN IF NOT EXISTS lot_no VARCHAR(50)",
        "ALTER TABLE shipment ADD COLUMN IF NOT EXISTS lot_no VARCHAR(50)",
        # 클레임 8D 필드
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d1_team TEXT",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d2_desc TEXT",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d3_containment TEXT",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d4_root_cause TEXT",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d5_corrective TEXT",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d6_implemented TEXT",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d7_preventive TEXT",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d8_verification TEXT",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d1_date DATE",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d2_date DATE",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d3_date DATE",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d4_date DATE",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d5_date DATE",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d6_date DATE",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d7_date DATE",
        "ALTER TABLE quality_claim ADD COLUMN IF NOT EXISTS d8_date DATE",
        # 공정/출하 불량 단가 (로스 금액 계산용)
        "ALTER TABLE process_outgoing_defect ADD COLUMN IF NOT EXISTS unit_price INTEGER DEFAULT 0",
        # 공수 로스 (분) = 불량수량 × 품목 manual_ct_sec / 60
        "ALTER TABLE process_outgoing_defect ADD COLUMN IF NOT EXISTS labor_loss_min FLOAT DEFAULT 0",
        # MES 불량 공수 로스 (분) = defect_qty × std_labor_min / 60
        "ALTER TABLE mes_defect_detail ADD COLUMN IF NOT EXISTS labor_loss_min FLOAT DEFAULT 0",
        # 불량 개선 워크플로우
        "ALTER TABLE process_outgoing_defect ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT '등록'",
        "ALTER TABLE process_outgoing_defect ADD COLUMN IF NOT EXISTS improvement_note TEXT",
        "ALTER TABLE process_outgoing_defect ADD COLUMN IF NOT EXISTS reviewer VARCHAR(50)",
        "ALTER TABLE process_outgoing_defect ADD COLUMN IF NOT EXISTS reviewed_at DATE",
        # TPS — C/T 필드 (자체생산 기준)
        "ALTER TABLE item ADD COLUMN IF NOT EXISTS machine_ct_sec FLOAT",
        "ALTER TABLE item ADD COLUMN IF NOT EXISTS manual_ct_sec FLOAT",
        # TPS — MES 실제 C/T & 로스코드
        "ALTER TABLE mes_production_log ADD COLUMN IF NOT EXISTS actual_ct_sec FLOAT",
        "ALTER TABLE mes_production_log ADD COLUMN IF NOT EXISTS loss_code VARCHAR(2)",
        # TPS — 월간계획 가동시간, 일실적 비가동/로스
        "ALTER TABLE monthly_plan ADD COLUMN IF NOT EXISTS work_time_min FLOAT DEFAULT 480",
        "ALTER TABLE daily_actual ADD COLUMN IF NOT EXISTS stop_time_min FLOAT",
        "ALTER TABLE daily_actual ADD COLUMN IF NOT EXISTS loss_code VARCHAR(2)",
        # 성능 최적화 인덱스
        "CREATE INDEX IF NOT EXISTS ix_stock_ledger_part_no ON stock_ledger(part_no)",
        "CREATE INDEX IF NOT EXISTS ix_stock_ledger_txn_date ON stock_ledger(txn_date)",
        "CREATE INDEX IF NOT EXISTS ix_stock_ledger_type ON stock_ledger(ledger_type)",
        "CREATE INDEX IF NOT EXISTS ix_receipt_partner ON receipt(partner_id)",
        "CREATE INDEX IF NOT EXISTS ix_receipt_date ON receipt(receipt_date)",
        "CREATE INDEX IF NOT EXISTS ix_shipment_date ON shipment(ship_date)",
        "CREATE INDEX IF NOT EXISTS ix_process_defect_date ON process_outgoing_defect(defect_date)",
        "CREATE INDEX IF NOT EXISTS ix_process_defect_status ON process_outgoing_defect(status)",
        # MRP 개선 — 리드타임, 구매요청(PR)
        "ALTER TABLE item ADD COLUMN IF NOT EXISTS lead_time_days INTEGER DEFAULT 7",
        "CREATE INDEX IF NOT EXISTS ix_purchase_request_part_no ON purchase_request(part_no)",
        "CREATE INDEX IF NOT EXISTS ix_purchase_request_status ON purchase_request(status)",
        "CREATE INDEX IF NOT EXISTS ix_purchase_request_need_date ON purchase_request(need_date)",
        # 수주/출하/명세서 — 조회 속도 개선
        "CREATE INDEX IF NOT EXISTS ix_sales_order_partner ON sales_order(partner_id)",
        "CREATE INDEX IF NOT EXISTS ix_sales_order_status ON sales_order(status)",
        "CREATE INDEX IF NOT EXISTS ix_sales_order_due_date ON sales_order(due_date)",
        "CREATE INDEX IF NOT EXISTS ix_sales_order_part_no ON sales_order(part_no)",
        "CREATE INDEX IF NOT EXISTS ix_shipment_so_no ON shipment(so_no)",
        "CREATE INDEX IF NOT EXISTS ix_shipment_part_no ON shipment(part_no)",
        "CREATE INDEX IF NOT EXISTS ix_invoice_partner ON invoice(partner_id)",
        "CREATE INDEX IF NOT EXISTS ix_invoice_date ON invoice(issue_date)",
        "CREATE INDEX IF NOT EXISTS ix_invoice_status ON invoice(status)",
        "CREATE INDEX IF NOT EXISTS ix_invoice_line_inv_no ON invoice_line(inv_no)",
        "CREATE INDEX IF NOT EXISTS ix_invoice_line_part_no ON invoice_line(part_no)",
        "CREATE INDEX IF NOT EXISTS ix_purchase_order_partner ON purchase_order(partner_id)",
        "CREATE INDEX IF NOT EXISTS ix_purchase_order_status ON purchase_order(status)",
        "CREATE INDEX IF NOT EXISTS ix_purchase_order_part_no ON purchase_order(part_no)",
        "CREATE INDEX IF NOT EXISTS ix_payment_partner ON payment(partner_id)",
        "CREATE INDEX IF NOT EXISTS ix_payment_date ON payment(pay_date)",
        # stock_ledger 복합 인덱스 (재고 조회 최적화)
        "CREATE INDEX IF NOT EXISTS ix_stock_ledger_part_date ON stock_ledger(part_no, txn_date)",
        # HR — 소속 법인 컬럼
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS company VARCHAR(50) DEFAULT '조이산업'",
        # HR — ot_rate NOT NULL 제약 완화 (모델에서 제거된 컬럼이지만 DB에 잔존)
        "ALTER TABLE hr_employee ALTER COLUMN ot_rate SET DEFAULT 0",
        # HR — hr_attendance 누락 컬럼 추가
        "ALTER TABLE hr_attendance ADD COLUMN IF NOT EXISTS ot_min INTEGER DEFAULT 0",
        "ALTER TABLE hr_attendance ADD COLUMN IF NOT EXISTS night_hrs INTEGER DEFAULT 0",
        "ALTER TABLE hr_attendance ADD COLUMN IF NOT EXISTS night_min INTEGER DEFAULT 0",
        "ALTER TABLE hr_attendance ADD COLUMN IF NOT EXISTS holiday_hrs INTEGER DEFAULT 0",
        "ALTER TABLE hr_attendance ADD COLUMN IF NOT EXISTS holiday_min INTEGER DEFAULT 0",
        "ALTER TABLE hr_attendance ADD COLUMN IF NOT EXISTS half_day BOOLEAN DEFAULT FALSE",
        "ALTER TABLE hr_attendance ADD COLUMN IF NOT EXISTS note VARCHAR(200)",
        "ALTER TABLE hr_attendance ADD COLUMN IF NOT EXISTS source VARCHAR(20) DEFAULT 'manual'",
        "ALTER TABLE hr_attendance ADD COLUMN IF NOT EXISTS absent BOOLEAN DEFAULT FALSE",
        "ALTER TABLE hr_attendance ADD COLUMN IF NOT EXISTS holiday BOOLEAN DEFAULT FALSE",
        # HR — hr_payroll 잔존 NOT NULL 컬럼 기본값 설정
        "ALTER TABLE hr_payroll ALTER COLUMN trans_allow SET DEFAULT 0",
        # HR — hr_payroll 누락 컬럼 추가
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS std_hrs INTEGER DEFAULT 209",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS std_hourly NUMERIC(10,2) DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS pay_ot_hrs INTEGER DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS pay_ot_min INTEGER DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS pay_night_hrs INTEGER DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS pay_holiday_hrs INTEGER DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS pay_holiday_min INTEGER DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS night_pay NUMERIC(15,2) DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS holiday_pay NUMERIC(15,2) DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS meal_allow NUMERIC(15,2) DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS vehicle_allow NUMERIC(15,2) DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS bonus NUMERIC(15,2) DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS deduct_lcare NUMERIC(15,2) DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS deduct_local_tax NUMERIC(15,2) DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMP",
        # HR — 추후 추가된 컬럼들
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS weekly_hours INTEGER DEFAULT 40",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS std_monthly_hours INTEGER DEFAULT 209",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS meal_allow_fixed NUMERIC(15,2) DEFAULT 0",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS vehicle_allow_fixed NUMERIC(15,2) DEFAULT 200000",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS fixed_ot_hrs INTEGER DEFAULT 0",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS fixed_holiday_hrs INTEGER DEFAULT 0",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS fixed_income_tax INTEGER DEFAULT 0",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS fixed_local_tax INTEGER DEFAULT 0",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS birth_date DATE",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS job_grade VARCHAR(10)",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS foreman_allow_fixed NUMERIC(15,2) DEFAULT 0",
        "ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS foreman_allow NUMERIC(15,2) DEFAULT 0",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS resident_no VARCHAR(14)",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS phone VARCHAR(20)",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS bank VARCHAR(30)",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS bank_account VARCHAR(30)",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS email VARCHAR(100)",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS note TEXT",
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS retire_date DATE",
        # HR — 정보 미입력 사원 기본값 일괄 세팅 (부서=생산, 직급=사원, 호봉=CL5)
        """UPDATE hr_employee SET
             dept     = CASE WHEN dept     IS NULL OR dept     = '' THEN '생산' ELSE dept     END,
             position = CASE WHEN position IS NULL OR position = '' THEN '사원' ELSE position END,
             job_grade= CASE WHEN job_grade IS NULL OR job_grade= '' THEN 'CL5'  ELSE job_grade END
           WHERE (dept IS NULL OR dept = '' OR position IS NULL OR position = '' OR job_grade IS NULL OR job_grade = '')""",
        # 품목 — 캐비티 수 (BOM/MES 이론생산량 계산)
        "ALTER TABLE item ADD COLUMN IF NOT EXISTS cavity_count INTEGER DEFAULT 1",
        # 작업지시 — 담당 작업자 지정
        "ALTER TABLE mes_work_order ADD COLUMN IF NOT EXISTS assigned_worker_id VARCHAR(50)",
        # 작업 세션 — 주야 교대 (주간 08:30~20:30 / 야간 20:30~08:30)
        "ALTER TABLE worker_session ADD COLUMN IF NOT EXISTS shift VARCHAR(10)",
        # 설비 통신 연동 설정 (사출기/CNC/방전기/자동화장비 공통)
        "ALTER TABLE machine ADD COLUMN IF NOT EXISTS protocol_type VARCHAR(20)",
        "ALTER TABLE machine ADD COLUMN IF NOT EXISTS comm_host VARCHAR(100)",
        "ALTER TABLE machine ADD COLUMN IF NOT EXISTS modbus_slave_id INTEGER DEFAULT 1",
        "ALTER TABLE machine ADD COLUMN IF NOT EXISTS counter_register_addr INTEGER",
        "ALTER TABLE machine ADD COLUMN IF NOT EXISTS counter_register_count INTEGER DEFAULT 2",
        # 작업 세션 — 사출기 숏트수 연동
        "ALTER TABLE worker_session ADD COLUMN IF NOT EXISTS shot_count INTEGER DEFAULT 0",
        "ALTER TABLE worker_session ADD COLUMN IF NOT EXISTS shot_base INTEGER",
        # 품목 — 파렛트 기준수량
        "ALTER TABLE item ADD COLUMN IF NOT EXISTS pallet_std_qty INTEGER DEFAULT 0",
        # 등록자 FK 제약 제거 (varchar 텍스트로 자유 사용)
        "ALTER TABLE process_outgoing_defect DROP CONSTRAINT IF EXISTS process_outgoing_defect_registered_by_fkey",
        # admin으로 등록된 불량 → 김의진으로 일괄 변경
        "UPDATE process_outgoing_defect SET registered_by = '김의진' WHERE registered_by = 'admin'",
        # HR — 근태 처리 유형 (CAPS 업로드 근무룰 구분)
        "ALTER TABLE hr_employee ADD COLUMN IF NOT EXISTS schedule_type VARCHAR(20)",
        # HR — 지각 여부 (생산직만 체크)
        "ALTER TABLE hr_attendance ADD COLUMN IF NOT EXISTS late BOOLEAN DEFAULT FALSE",
        "ALTER TABLE hr_attendance ADD COLUMN IF NOT EXISTS leave_type VARCHAR(10)",
        # 금형 — MES 연동 생산 샷수 누적 + PM 주기 관리
        "ALTER TABLE mold_order ADD COLUMN IF NOT EXISTS production_shot_count INTEGER DEFAULT 0",
        "ALTER TABLE mold_order ADD COLUMN IF NOT EXISTS pm_cycle_shot INTEGER DEFAULT 500000",
        "ALTER TABLE mold_order ADD COLUMN IF NOT EXISTS last_pm_shot INTEGER DEFAULT 0",
        "ALTER TABLE item ADD COLUMN IF NOT EXISTS purchase_type VARCHAR(20)",
        # 도면관리
        "ALTER TABLE item ADD COLUMN IF NOT EXISTS drawing_no VARCHAR(100)",
        "ALTER TABLE item ADD COLUMN IF NOT EXISTS drawing_rev VARCHAR(20)",
        "ALTER TABLE item ADD COLUMN IF NOT EXISTS drawing_filename VARCHAR(255)",
        "ALTER TABLE item ADD COLUMN IF NOT EXISTS drawing_updated_at TIMESTAMP",
        """CREATE TABLE IF NOT EXISTS item_drawing (
            part_no VARCHAR(50) PRIMARY KEY,
            file_data BYTEA NOT NULL,
            content_type VARCHAR(100) DEFAULT 'application/pdf',
            uploaded_by VARCHAR(50),
            uploaded_at TIMESTAMP DEFAULT NOW()
        )""",
        # 작업지시 상태 — native PostgreSQL enum → VARCHAR 변환 (한국어 값 저장 가능하도록)
        "ALTER TABLE mes_work_order DROP CONSTRAINT IF EXISTS mes_work_order_status_check",
        "ALTER TABLE mes_work_order ALTER COLUMN status TYPE VARCHAR(20) USING status::TEXT",
        "UPDATE mes_work_order SET status = '대기'    WHERE status = 'pending'",
        "UPDATE mes_work_order SET status = '자재확인' WHERE status = 'material_check'",
        "UPDATE mes_work_order SET status = '발행'    WHERE status = 'issued'",
        "UPDATE mes_work_order SET status = '진행'    WHERE status = 'running'",
        "UPDATE mes_work_order SET status = '완료'    WHERE status = 'completed'",
        "UPDATE mes_work_order SET status = '마감'    WHERE status = 'closed'",
        "UPDATE mes_work_order SET status = '취소'    WHERE status = 'cancelled'",
        # 작업세션 상태 — native PostgreSQL enum → VARCHAR 변환
        "ALTER TABLE worker_session DROP CONSTRAINT IF EXISTS worker_session_status_check",
        "ALTER TABLE worker_session ALTER COLUMN status TYPE VARCHAR(20) USING status::TEXT",
        "UPDATE worker_session SET status = '진행'  WHERE status = 'running'",
        "UPDATE worker_session SET status = '완료'  WHERE status = 'completed'",
        "UPDATE worker_session SET status = '중단'  WHERE status = 'stopped'",
        # BOM 단위 g → kg 일괄 변환 (qty_per ÷ 1000, unit = 'kg')
        "UPDATE bom_line SET qty_per = ROUND(qty_per / 1000, 4), unit = 'kg' WHERE unit = 'g'",
        # 주단위 실적 — 작업자/설비 컬럼
        "ALTER TABLE daily_actual ADD COLUMN IF NOT EXISTS worker VARCHAR(50)",
        "ALTER TABLE daily_actual ADD COLUMN IF NOT EXISTS machine_no VARCHAR(50)",
        # 주단위 실적 — 사원 FK + 노무비
        "ALTER TABLE daily_actual ADD COLUMN IF NOT EXISTS worker_id VARCHAR(20)",
        "ALTER TABLE daily_actual ADD COLUMN IF NOT EXISTS labor_cost_won NUMERIC(15,2) DEFAULT 0",
        # ── 이번 세션에서 추가된 컬럼 ──────────────────────────────────────
        "ALTER TABLE inspection ADD COLUMN IF NOT EXISTS insp_items TEXT",
        "ALTER TABLE non_conformance ADD COLUMN IF NOT EXISTS inspection_id INTEGER",
        "ALTER TABLE oqc_inspection ADD COLUMN IF NOT EXISTS measurements TEXT",
        # 세금계산서 볼타 연동
        "ALTER TABLE invoice ADD COLUMN IF NOT EXISTS taxbill_issuance_key VARCHAR(100)",
        "ALTER TABLE invoice ADD COLUMN IF NOT EXISTS taxbill_nts_no VARCHAR(100)",
        "ALTER TABLE invoice ADD COLUMN IF NOT EXISTS taxbill_status VARCHAR(20)",
        # 거래처 세금계산서용 추가 필드
        "ALTER TABLE partner ADD COLUMN IF NOT EXISTS representative_name VARCHAR(100)",
        "ALTER TABLE partner ADD COLUMN IF NOT EXISTS biz_type VARCHAR(100)",
        "ALTER TABLE partner ADD COLUMN IF NOT EXISTS biz_item VARCHAR(100)",
        # NCR CAPA (재발방지대책서) 워크플로우
        "ALTER TABLE non_conformance ADD COLUMN IF NOT EXISTS capa_status VARCHAR(20) DEFAULT 'pending'",
        "ALTER TABLE non_conformance ADD COLUMN IF NOT EXISTS due_date DATE",
        "ALTER TABLE non_conformance ADD COLUMN IF NOT EXISTS capa_submitted_at TIMESTAMP",
        "ALTER TABLE non_conformance ADD COLUMN IF NOT EXISTS capa_approved_at TIMESTAMP",
        "ALTER TABLE non_conformance ADD COLUMN IF NOT EXISTS capa_reviewer_id VARCHAR(50)",
        "ALTER TABLE non_conformance ADD COLUMN IF NOT EXISTS capa_review_note TEXT",
    ]:
        try:
            _conn.execute(_text(_sql))
            _conn.commit()
        except Exception:
            _conn.rollback()  # 트랜잭션 error state 초기화 — 없으면 이후 모든 migration이 조용히 실패

# DDL must run outside transactions for PostgreSQL enum operations
with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as _ddl:
    for _role in ['executive','manager','accounting','sales','purchase',
                  'shipping','quality','quality_manager','production','material','manufacturing','supplier','owner']:
        try:
            _ddl.execute(_text(f"ALTER TYPE userrole ADD VALUE IF NOT EXISTS '{_role}'"))
        except Exception:
            pass
    for _dst in ['자체생산','외주']:
        try:
            _ddl.execute(_text(f"ALTER TYPE defectsourcetype ADD VALUE IF NOT EXISTS '{_dst}'"))
        except Exception:
            pass
    # inspectionresult: SQLAlchemy가 str enum name(키)으로 저장 → 키 이름으로 ADD VALUE
    for _ir in ['pending_insp', 'pass_', 'fail', 'partial', '검사대기', '합격', '불합격', '부분합격']:
        try:
            _ddl.execute(_text(f"ALTER TYPE inspectionresult ADD VALUE IF NOT EXISTS '{_ir}'"))
        except Exception:
            pass
    for _dt in ['반품','폐기','특채','보류','합격']:
        try:
            _ddl.execute(_text(f"ALTER TYPE disposaltype ADD VALUE IF NOT EXISTS '{_dt}'"))
        except Exception:
            pass
    for _lt in ['퍼지손실','시동로스','러너폐기','재분쇄재입고','재분쇄재소모','원재료폐기']:
        try:
            _ddl.execute(_text(f"ALTER TYPE ledgertype ADD VALUE IF NOT EXISTS '{_lt}'"))
        except Exception:
            pass
    try:
        _ddl.execute(_text('ALTER TABLE "user" ALTER COLUMN role TYPE VARCHAR(20) USING role::VARCHAR(20)'))
    except Exception:
        pass

# ── 환경변수 기반 계정 초기화 ─────────────────────────────────────────
with SessionLocal() as _s:
    from app.models.auth import User as _User
    from app.routers.auth import _hash as _pw_hash
    _ou = os.environ.get("INIT_OWNER_USER", "")
    _op = os.environ.get("INIT_OWNER_PASS", "")
    _ap = os.environ.get("INIT_ADMIN_PASS", "")
    if _ou and _op:
        if not _s.query(_User).filter(_User.username == _ou).first():
            _s.add(_User(username=_ou, password_hash=_pw_hash(_op), name="오너", role="owner"))
    if _ap:
        _adm = _s.query(_User).filter(_User.username == "admin").first()
        if _adm:
            _adm.password_hash = _pw_hash(_ap)
    _s.commit()

# ── 주용하(N011)/김영일(S001) 매니저 포지션 보정 ─────────────────────────
# 금형 부서 소속이지만 관리자급 처우 (고정OT 50h, 고정특근 16h)
with SessionLocal() as _hs:
    from app.models.hr import Employee as _HrEmployee
    for _eid, _pos in [('N011', '매니저'), ('S001', '매니저')]:
        _he = _hs.get(_HrEmployee, _eid)
        if _he:
            if not _he.position or _he.position in ('사원', '고정직', '금형 고정직', ''):
                _he.position = _pos
            if hasattr(_he, 'fixed_ot_hrs') and (_he.fixed_ot_hrs or 0) < 50:
                _he.fixed_ot_hrs = 50
            if hasattr(_he, 'fixed_holiday_hrs') and (_he.fixed_holiday_hrs or 0) < 16:
                _he.fixed_holiday_hrs = 16
    _hs.commit()

app = FastAPI(title="넥스젬 ERP", version="0.2.0")

_ALLOWED_ORIGINS = [
    "https://joy-erp-production.up.railway.app",
    "http://localhost:5173",
    "http://localhost:8000",
]
_extra = os.environ.get("EXTRA_ORIGINS", "")
if _extra:
    _ALLOWED_ORIGINS += [o.strip() for o in _extra.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET","POST","PUT","PATCH","DELETE","OPTIONS"],
    allow_headers=["Authorization","Content-Type","Accept"],
)

app.include_router(auth.router)
app.include_router(portal.router)
app.include_router(admin_import.router)
app.include_router(monthly_sales.router)
app.include_router(monthly_purchase.router)
app.include_router(master.router)
app.include_router(purchase.router)
app.include_router(ledger.router)
app.include_router(kpi_target.router)
app.include_router(sales.router)
app.include_router(quality.router)
app.include_router(production.router)
app.include_router(dashboard.router)
app.include_router(purchase_group.router)
app.include_router(invoice.router)
app.include_router(auto_order.router)
app.include_router(import_ls.router)
app.include_router(bom.router)
app.include_router(inventory_adj.router)
app.include_router(quality_advanced.router)
app.include_router(reports.router)
app.include_router(cost.router)
app.include_router(mold.router)
app.include_router(mes_sync.router)
app.include_router(sales_target.router)
app.include_router(material.router)
app.include_router(mrp.router)
app.include_router(pr_router.router)
app.include_router(gpr_router.router)
app.include_router(cost_actual.router)
app.include_router(lot.router)
app.include_router(supplier_score.router)
app.include_router(audit_router.router)
app.include_router(tps_router.router)
app.include_router(kaizen_router.router)
app.include_router(improvement_router.router)
app.include_router(admin_maintenance.router)
app.include_router(mes_floor_router.router)
app.include_router(mes_monitor_router.router)
app.include_router(hr_router.router)
app.include_router(pm_router.router)
app.include_router(receivable_router.router)
app.include_router(taxbill_router.router)
app.include_router(project_router.router)


@app.on_event("startup")
def _init_admin():
    """최초 실행 시 admin 계정 없으면 자동 생성 (bcrypt)"""
    from app.models.auth import User, UserRole
    from app.routers.auth import _hash as _bcrypt_hash
    ADMIN_PW = os.environ.get("ADMIN_PASSWORD", "admin1234")
    db = SessionLocal()
    try:
        if not db.query(User).filter(User.role == UserRole.admin).first():
            db.add(User(username="admin", password_hash=_bcrypt_hash(ADMIN_PW),
                        name="관리자", role=UserRole.admin))
            db.commit()
    finally:
        db.close()


# ── 협력사 포털 정적 파일 서빙 ────────────────────────────────────
_portal = os.path.join(os.path.dirname(__file__), "..", "portal_static")
if os.path.isdir(_portal):
    app.mount("/portal-app", StaticFiles(directory=_portal, html=True), name="portal")

# ── 프론트엔드 정적 파일 서빙 (배포 시) ──────────────────────────
_dist = os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist")
if os.path.isdir(_dist):
    app.mount("/assets", StaticFiles(directory=os.path.join(_dist, "assets")), name="assets")

    @app.get("/", include_in_schema=False)
    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str = ""):
        if full_path.startswith("portal-app"):
            portal_index = os.path.join(_portal, "index.html")
            if os.path.isfile(portal_index):
                return FileResponse(portal_index)
        index = os.path.join(_dist, "index.html")
        if os.path.isfile(index):
            return FileResponse(index)
        return {"error": "frontend not built"}


@app.get("/health")
def health():
    return {"status": "ok", "version": "0.2.0"}
