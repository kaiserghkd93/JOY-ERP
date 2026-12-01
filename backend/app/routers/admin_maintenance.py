"""
관리자 전용 유지보수 엔드포인트
- 테스트 데이터 삭제 (2026-10 이전)
- 나라엠텍 BOM 아이템 업로드
- 임포트 오류 데이터 삭제
- 주간 DB 최적화 (VACUUM ANALYZE + 오래된 로그 정리)
"""
from datetime import date, datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text, func
from app.database import get_db, engine, Base
from app.models.master import Item, ItemType
from app.models import hr as _hr_models  # noqa

import os

router = APIRouter(prefix="/admin", tags=["admin-maintenance"])

# 주간 유지보수 전용 키 (Railway 환경변수 MAINTENANCE_KEY로 설정, 없으면 기본값 사용)
_MAINTENANCE_KEY = os.getenv("MAINTENANCE_KEY", "")


@router.post("/init-hr-tables")
def init_hr_tables():
    """HR 테이블(hr_employee, hr_attendance, hr_payroll) 없으면 생성"""
    created = []
    with engine.connect() as conn:
        for tbl in ["hr_employee", "hr_attendance", "hr_payroll"]:
            exists = conn.execute(text(
                "SELECT EXISTS (SELECT 1 FROM information_schema.tables "
                "WHERE table_name=:t)"
            ), {"t": tbl}).scalar()
            created.append({"table": tbl, "existed": bool(exists)})
    # create_all은 존재하는 테이블은 건드리지 않으므로 안전
    Base.metadata.create_all(bind=engine)
    return {"ok": True, "tables": created}

CUTOFF = date(2026, 11, 1)   # 2026-10-31 이전 모두 삭제 (= < 2026-11-01)

# 외주처 파트너 서브쿼리 (receipt/inspection/PO 유지용)
_OUTSOURCE_PARTNER_SQ = (
    "SELECT partner_id FROM partner WHERE partner_type = 'supplier'"
)
# 외주 입고 gr_no 목록 (keep)
_KEEP_GR_SQ = (
    f"SELECT gr_no FROM receipt "
    f"WHERE partner_id IN ({_OUTSOURCE_PARTNER_SQ})"
)
# 외주 PO no 목록 (keep)
_KEEP_PO_SQ = (
    f"SELECT DISTINCT po_no FROM receipt "
    f"WHERE po_no IS NOT NULL AND partner_id IN ({_OUTSOURCE_PARTNER_SQ})"
)


@router.post("/cleanup-pre-nov2026")
def cleanup_pre_nov2026(confirm: str):
    """
    2026-11-01 이전 트랜잭션 데이터 삭제 (= 10월31일 기준).
    외주처(외주 매입) 입고·발주·검사 기록은 유지.
    confirm="DELETE_TEST_DATA" 를 전달해야 실행됨.
    """
    if confirm != "DELETE_TEST_DATA":
        raise HTTPException(400, "confirm 파라미터에 'DELETE_TEST_DATA' 를 전달하세요")

    deleted = {}
    errors = {}

    # engine.connect()를 직접 사용해 세션 상태 오염 방지
    # 각 SQL마다 savepoint로 개별 에러 격리
    conn = engine.connect()
    sp_idx = [0]

    def run(label: str, sql: str, params: dict = {}):
        sp = f"sp{sp_idx[0]}"
        sp_idx[0] += 1
        try:
            conn.execute(text(f"SAVEPOINT {sp}"))
            r = conn.execute(text(sql), params)
            deleted[label] = r.rowcount
            conn.execute(text(f"RELEASE SAVEPOINT {sp}"))
        except Exception as e:
            errors[label] = str(e)
            try:
                conn.execute(text(f"ROLLBACK TO SAVEPOINT {sp}"))
            except Exception:
                pass

    # ── 1. 품질 하위 ──────────────────────────────────────────────
    # NCR 중 외주 입고와 무관한 것 삭제
    run("ncr_appeal",
        f"DELETE FROM ncr_appeal WHERE ncr_no IN ("
        f"  SELECT ncr_no FROM non_conformance "
        f"  WHERE created_at < :c "
        f"  AND (gr_no IS NULL OR gr_no NOT IN ({_KEEP_GR_SQ}))"
        f")", {"c": CUTOFF})

    run("non_conformance",
        f"DELETE FROM non_conformance "
        f"WHERE created_at < :c "
        f"AND (gr_no IS NULL OR gr_no NOT IN ({_KEEP_GR_SQ}))",
        {"c": CUTOFF})

    run("quality_claim",
        "DELETE FROM quality_claim WHERE created_at < :c", {"c": CUTOFF})

    run("process_outgoing_defect",
        "DELETE FROM process_outgoing_defect WHERE defect_date < :c", {"c": CUTOFF})

    # ── 2. 검사 — 외주 입고 연결된 검사는 유지 ──────────────────
    run("inspection",
        f"DELETE FROM inspection "
        f"WHERE inspect_date < :c "
        f"AND gr_no NOT IN ({_KEEP_GR_SQ})",
        {"c": CUTOFF})

    # ── 3. MES ───────────────────────────────────────────────────
    run("mes_production_cost",
        "DELETE FROM mes_production_cost WHERE id IN "
        "(SELECT c.id FROM mes_production_cost c "
        " JOIN mes_production_log l ON c.mes_log_id = l.id WHERE l.prod_date < :c)",
        {"c": CUTOFF})

    run("mes_defect_detail",
        "DELETE FROM mes_defect_detail WHERE id IN "
        "(SELECT d.id FROM mes_defect_detail d "
        " JOIN mes_production_log l ON d.mes_log_id = l.id WHERE l.prod_date < :c)",
        {"c": CUTOFF})

    run("mes_production_log",
        "DELETE FROM mes_production_log WHERE prod_date < :c", {"c": CUTOFF})

    run("mes_sync_log",
        "DELETE FROM mes_sync_log WHERE target_date < :c", {"c": CUTOFF})

    # ── 4. 생산 ───────────────────────────────────────────────────
    run("oee_daily",
        "DELETE FROM oee_daily WHERE prod_date < :c", {"c": CUTOFF})

    run("production_loss",
        "DELETE FROM production_loss WHERE loss_date < :c", {"c": CUTOFF})

    run("andon_alert",
        "DELETE FROM andon_alert WHERE alert_at < :c", {"c": CUTOFF})

    run("daily_actual",
        "DELETE FROM daily_actual WHERE prod_date < :c", {"c": CUTOFF})

    run("monthly_plan",
        "DELETE FROM monthly_plan WHERE (year < 2026) OR (year = 2026 AND month < 11)")

    run("production_order",
        "DELETE FROM production_order WHERE plan_date < :c", {"c": CUTOFF})

    # ── 5. 영업 ───────────────────────────────────────────────────
    run("invoice_line",
        "DELETE FROM invoice_line WHERE inv_no IN "
        "(SELECT inv_no FROM invoice WHERE issue_date < :c)", {"c": CUTOFF})

    run("invoice",
        "DELETE FROM invoice WHERE issue_date < :c", {"c": CUTOFF})

    run("shipment",
        "DELETE FROM shipment WHERE ship_date < :c", {"c": CUTOFF})

    run("sales_order",
        "DELETE FROM sales_order WHERE order_date < :c", {"c": CUTOFF})

    # ── 6. 구매 / 입고 — 외주 매입 유지 ─────────────────────────
    run("receipt (비외주)",
        f"DELETE FROM receipt "
        f"WHERE receipt_date < :c "
        f"AND (partner_id IS NULL OR partner_id NOT IN ({_OUTSOURCE_PARTNER_SQ}))",
        {"c": CUTOFF})

    run("purchase_order (비외주)",
        f"DELETE FROM purchase_order "
        f"WHERE order_date < :c "
        f"AND po_no NOT IN ({_KEEP_PO_SQ})",
        {"c": CUTOFF})

    run("purchase_order_group",
        "DELETE FROM purchase_order_group WHERE created_at < :c "
        "AND (group_no IS NULL OR group_no NOT IN ("
        "  SELECT DISTINCT group_no FROM purchase_order WHERE group_no IS NOT NULL"
        "))", {"c": CUTOFF})

    run("purchase_request",
        "DELETE FROM purchase_request WHERE created_at < :c", {"c": CUTOFF})

    run("carryover",
        "DELETE FROM carryover WHERE source_ym < '2026-11'")

    # ── 7. 재고 ───────────────────────────────────────────────────
    run("stock_ledger",
        "DELETE FROM stock_ledger WHERE txn_date < :c", {"c": CUTOFF})

    run("inventory_adjustment",
        "DELETE FROM inventory_adjustment WHERE adj_date < :c", {"c": CUTOFF})

    # ── 8. 금형 수주 ──────────────────────────────────────────────
    run("mold_trial",
        "DELETE FROM mold_trial WHERE mold_no IN "
        "(SELECT mold_no FROM mold_order WHERE order_date < :c)",
        {"c": CUTOFF})

    run("mold_order",
        "DELETE FROM mold_order WHERE order_date < :c", {"c": CUTOFF})

    # ── 9. 개선 / 원가 ────────────────────────────────────────────
    run("kaizen_task",
        "DELETE FROM kaizen_task WHERE created_at < :c", {"c": CUTOFF})

    run("improvement_request",
        "DELETE FROM improvement_request WHERE created_at < :c", {"c": CUTOFF})

    run("overhead_entry",
        "DELETE FROM overhead_entry WHERE created_at < :c", {"c": CUTOFF})

    try:
        conn.commit()
    finally:
        conn.close()

    total = sum(deleted.values())
    return {
        "ok": len(errors) == 0,
        "cutoff": str(CUTOFF),
        "note": "외주처 입고·발주·검사는 유지됨",
        "total_deleted": total,
        "detail": deleted,
        "errors": errors,
    }


# ─── 나라엠텍 BOM 업로드 ─────────────────────────────────────────────────────
NARAEMTEC_BOM = [
    # (part_no, name, unit_price, item_type)
    # ── 원자재 ────────────────────────────────────────────────────
    ("LLGP1007-KA02F",   "LLGP1007-KA02F",                              3300,  "raw"),
    ("PS000023",          "JH4,Cooling Plate",                            510,   "raw"),
    ("LOFB2106F-BK",     "MPPO+G/F10% LUMILOY FB2106F",                 6300,  "raw"),
    ("TA000041",         "THERMAL_BARRIER_DOUBLE-SIDE-TAPE",              440,  "raw"),
    ("LLGP1000FC-KA02P", "LLGP1000FC-KA02P",                            4390,  "raw"),
    ("CC-LUMILOY-0539",  "MPPO+G/F10% LUMILOY FB2106F O0539",           7000,  "raw"),
    ("LYEF1006F-E6056",  "PC,LUPOY EF1006F(LIGHT GRAY)",                3500,  "raw"),
    ("LYEF1006F-K1343P", "PC,LUPOY EF1006F(BLACK)",                     3500,  "raw"),
    ("EFC-5048B",        "EFC-5048(BLACK)",                              3170,  "raw"),
    ("OT000044",         "Mica_Sheet A(0.3)/258*114",                     873,  "raw"),
    ("OT000046",         "Mica_Sheet C(1.0)/312*119.8",                   766,  "raw"),
    ("OT000047-1",       "Mica_Sheet D(1.0)/256.5*22.2(4M)",              395,  "raw"),
    ("PS000061",         "Terminal Busbar POS-A",                        1801,  "raw"),
    ("PS000062",         "Terminal Busbar NEG-A",                        3075,  "raw"),
    ("PS000063",         "Terminal Busbar NEG-B",                        4194,  "raw"),
    ("OT000043",         "Fuse,NH5KM(500A)",                            13200,  "raw"),
    # ── 부자재 ────────────────────────────────────────────────────
    ("BT000038-2",       "INSERT BOLT M5*12",                              64,  "sub"),
    ("NT000082",         "INSERT NUT M4*L8(비관통)",                        59,  "sub"),
    ("BT000039-1",       "INSERT BOLT M10*23",                            157,  "sub"),
    ("BT000040-2",       "사각머리_Bolt M5*19(수소취성제거)",                  68,  "sub"),
    ("NT000083",         "Flange Nut M10*P1.25",                           65,  "sub"),
    ("NM-001",           "OMRON GEN3 카톤박스",                             670,  "sub"),
    ("NM-002",           "GRID-JF2 PAD",                                  280,  "sub"),
    ("NM-003",           "지퍼백(350*400)",                                  116,  "sub"),
    ("NM-004",           "TRAY JF2 Connector Cover",                      500,  "sub"),
    ("NM-005",           "HD 봉투(20*120*120)",                             210,  "sub"),
    ("NM-006",           "GRID-JF2 키톤박스",                              1765,  "sub"),
    ("NM-007",           "GRID-JF2 패드",                                  280,  "sub"),
    ("NM-008",           "PP Pallet A급(1100*1100)",                     10000,  "sub"),
]

TYPE_MAP = {"raw": ItemType.raw, "sub": ItemType.sub}


@router.post("/upload-bom-naraemtec")
def upload_bom_naraemtec(db: Session = Depends(get_db)):
    """나라엠텍 부자재 BOM → 품목 마스터 등록 (원자재/부자재 분류)"""
    created = []
    skipped = []

    for part_no, name, unit_price, itype in NARAEMTEC_BOM:
        existing = db.get(Item, part_no)
        if existing:
            skipped.append(part_no)
            continue
        item = Item(
            part_no=part_no,
            name=name,
            std_buy_price=unit_price,
            item_type=TYPE_MAP[itype],
            supplier="나라엠텍",
            unit="EA",
        )
        db.add(item)
        created.append(part_no)

    db.commit()
    return {
        "ok": True,
        "created": len(created),
        "skipped": len(skipped),
        "created_list": created,
        "skipped_list": skipped,
    }


@router.post("/init-machines")
def init_machines():
    """호기 20대 초기 등록"""
    from app.models.mes_floor import Machine
    conn = engine.connect()
    try:
        created = []
        for i in range(1, 21):
            mid = f"M{i:02d}"
            exists = conn.execute(text("SELECT 1 FROM machine WHERE machine_id=:m"), {"m": mid}).first()
            if not exists:
                conn.execute(text(
                    "INSERT INTO machine(machine_id,name,std_cycle_sec,cavity_count,is_active) "
                    "VALUES(:mid,:name,30.0,1,true)"
                ), {"mid": mid, "name": f"{i}호기"})
                created.append(mid)
        conn.commit()
    finally:
        conn.close()
    return {"ok": True, "created": created}


@router.post("/migrate-inspection-enums-to-varchar")
def migrate_inspection_enums_to_varchar(confirm: str):
    """
    inspection 테이블의 PG native enum 컬럼 → VARCHAR 변환.
    confirm="MIGRATE_ENUMS" 를 전달해야 실행됨.

    배경: result/disposal/approval_status 컬럼이 PG native enum(영문 이름)으로
    생성되어 있어 한글 값 저장 시 "invalid input value for enum" 오류 발생.
    VARCHAR로 변환하면 기존 영문값(레거시) + 신규 한글값 모두 저장 가능.
    """
    if confirm != "MIGRATE_ENUMS":
        raise HTTPException(400, "confirm='MIGRATE_ENUMS' 를 전달하세요")

    results = {}
    conn = engine.connect()
    try:
        # inspection 테이블 enum 컬럼 → varchar
        for col in ("result", "disposal", "approval_status"):
            try:
                conn.execute(text(
                    f"ALTER TABLE inspection "
                    f"ALTER COLUMN {col} TYPE varchar(30) USING {col}::text"
                ))
                results[f"inspection.{col}"] = "varchar 변환 완료"
            except Exception as e:
                results[f"inspection.{col}"] = f"SKIP: {str(e)[:120]}"

        # inspection_standard 테이블 status 컬럼도 확인
        for col in ("status",):
            try:
                conn.execute(text(
                    f"ALTER TABLE inspection_standard "
                    f"ALTER COLUMN {col} TYPE varchar(30) USING {col}::text"
                ))
                results[f"inspection_standard.{col}"] = "varchar 변환 완료"
            except Exception as e:
                results[f"inspection_standard.{col}"] = f"SKIP: {str(e)[:120]}"

        conn.commit()
    finally:
        conn.close()

    return {"ok": True, "results": results}


@router.post("/migrate-all-enums-to-varchar")
def migrate_all_enums_to_varchar(confirm: str):
    """
    PG native enum 컬럼 → VARCHAR 전체 변환 (한글값 저장 오류 근본 해결).
    confirm="MIGRATE_ALL_ENUMS" 를 전달해야 실행됨.
    """
    if confirm != "MIGRATE_ALL_ENUMS":
        raise HTTPException(400, "confirm='MIGRATE_ALL_ENUMS' 를 전달하세요")

    targets = [
        ("stock_ledger", "ledger_type"),
        ("purchase_order_group", "status"),
        ("purchase_order", "status"),
        ("receipt", "status"),
        ("non_conformance", "occur_type"),
        ("non_conformance", "disposal"),
        ("non_conformance", "status"),
        ("ncr_appeal", "status"),
        ("quality_claim", "status"),
        ("quality_claim", "m4_category"),
        ("process_outgoing_defect", "inspect_type"),
        ("process_outgoing_defect", "source_type"),
        # 이미 완료된 것도 idempotent하게 포함
        ("inspection", "result"),
        ("inspection", "disposal"),
        ("inspection", "approval_status"),
        ("inspection_standard", "status"),
    ]

    results = {}
    conn = engine.connect()
    try:
        for table, col in targets:
            key = f"{table}.{col}"
            try:
                conn.execute(text(
                    f"ALTER TABLE {table} "
                    f"ALTER COLUMN {col} TYPE varchar(50) USING {col}::text"
                ))
                results[key] = "완료"
            except Exception as e:
                results[key] = f"SKIP: {str(e)[:120]}"
        conn.commit()
    finally:
        conn.close()

    return {"ok": True, "results": results}


@router.post("/delete-hyundai-nov-shipments")
def delete_hyundai_nov_shipments(confirm: str):
    """
    HD현대일렉트릭 2026-11-09 임포트 출고 29건 완전 삭제.
    confirm="DELETE_HYUNDAI_NOV" 를 전달해야 실행됨.
    삭제 대상: SH-20261109-017 ~ SH-20261109-045 (shipment + stock_ledger + sales_order)
    """
    if confirm != "DELETE_HYUNDAI_NOV":
        raise HTTPException(400, "confirm='DELETE_HYUNDAI_NOV' 를 전달하세요")

    sh_nos = [f"SH-20261109-{i:03d}" for i in range(17, 46)]  # 17 ~ 45 = 29건
    so_nos = [f"SO-20261109-{i:03d}" for i in range(17, 46)]

    deleted: dict = {}
    errors: dict = {}
    sp_idx = [0]

    conn = engine.connect()

    def run(label: str, sql: str, params: dict = {}):
        sp = f"sp{sp_idx[0]}"
        sp_idx[0] += 1
        try:
            conn.execute(text(f"SAVEPOINT {sp}"))
            r = conn.execute(text(sql), params)
            deleted[label] = r.rowcount
            conn.execute(text(f"RELEASE SAVEPOINT {sp}"))
        except Exception as e:
            errors[label] = str(e)
            try:
                conn.execute(text(f"ROLLBACK TO SAVEPOINT {sp}"))
            except Exception:
                pass

    # 1. stock_ledger (출고 항목)
    run("stock_ledger",
        "DELETE FROM stock_ledger WHERE ref_type = 'SH' AND ref_no = ANY(:shnos)",
        {"shnos": sh_nos})

    # 2. shipment (FK → sales_order, 먼저 삭제)
    run("shipment",
        "DELETE FROM shipment WHERE sh_no = ANY(:shnos)",
        {"shnos": sh_nos})

    # 3. sales_order
    run("sales_order",
        "DELETE FROM sales_order WHERE so_no = ANY(:sonos)",
        {"sonos": so_nos})

    try:
        conn.commit()
    finally:
        conn.close()

    return {
        "ok": len(errors) == 0,
        "deleted": deleted,
        "errors": errors,
        "note": f"SH-20261109-017 ~ SH-20261109-045 ({len(sh_nos)}건)",
    }


@router.post("/weekly-optimize")
def weekly_optimize(key: str = "", db: Session = Depends(get_db)):
    """
    주간 DB 최적화 루틴 (매주 월요일 자동 호출).
    - key: 유지보수 전용 키 (쿼리파라미터) 또는 관리자 로그인 토큰으로도 접근 가능
    1. VACUUM ANALYZE — 주요 테이블 통계 갱신 + 불필요 블록 회수
    2. audit_log 90일 초과 레코드 삭제
    3. 주요 테이블 행수 리포트 반환
    """
    if not _MAINTENANCE_KEY or key != _MAINTENANCE_KEY:
        raise HTTPException(status_code=403, detail="maintenance key 불일치 또는 미설정")
    result: dict = {"started_at": datetime.utcnow().isoformat(), "steps": {}}

    # 1. VACUUM ANALYZE (autocommit 필요 — 트랜잭션 밖에서 실행)
    vacuum_tables = [
        "stock_ledger", "shipment", "sales_order", "invoice", "invoice_line",
        "receipt", "purchase_order", "audit_log", "mes_production_log",
        "inspection", "production_order",
    ]
    vacuum_ok = []
    vacuum_errors = {}
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        for tbl in vacuum_tables:
            try:
                conn.execute(text(f"VACUUM ANALYZE {tbl}"))
                vacuum_ok.append(tbl)
            except Exception as e:
                vacuum_errors[tbl] = str(e)[:120]
    result["steps"]["vacuum_analyze"] = {
        "ok": vacuum_ok,
        "errors": vacuum_errors,
    }

    # 2. audit_log 90일 초과 삭제
    cutoff_audit = datetime.utcnow() - timedelta(days=90)
    try:
        r = db.execute(
            text("DELETE FROM audit_log WHERE changed_at < :c"),
            {"c": cutoff_audit},
        )
        db.commit()
        result["steps"]["audit_log_cleanup"] = {
            "deleted_rows": r.rowcount,
            "cutoff": cutoff_audit.date().isoformat(),
        }
    except Exception as e:
        db.rollback()
        result["steps"]["audit_log_cleanup"] = {"error": str(e)[:120]}

    # 3. 주요 테이블 행수 조회
    report_tables = ["stock_ledger", "shipment", "sales_order", "audit_log",
                     "mes_production_log", "receipt"]
    table_stats = {}
    with engine.connect() as conn:
        for tbl in report_tables:
            try:
                cnt = conn.execute(text(f"SELECT COUNT(*) FROM {tbl}")).scalar()
                table_stats[tbl] = cnt
            except Exception:
                table_stats[tbl] = "unknown"
    result["steps"]["table_row_counts"] = table_stats
    result["finished_at"] = datetime.utcnow().isoformat()
    result["ok"] = not any("error" in v for v in result["steps"].values() if isinstance(v, dict))
    return result


@router.post("/fix-naraemtec-item-types")
def fix_naraemtec_item_types():
    """
    spec='나라엠텍'인 품목 중 item_type='finished'(완제품)으로 잘못 분류된 것을
    'outsourced'(외주품)로 일괄 수정 + MPL02871AA 삭제
    """
    try:
        conn = engine.connect()
        try:
            r = conn.execute(text(
                "UPDATE item SET item_type='outsourced' "
                "WHERE spec LIKE :spec_pat AND item_type='finished'"
            ), {"spec_pat": "%나라엠텍%"})
            updated_count = r.rowcount
            conn.execute(text("UPDATE mold SET part_no = NULL WHERE part_no = :pno"), {"pno": "MPL02871AA"})
            r2 = conn.execute(text("DELETE FROM item WHERE part_no = :pno"), {"pno": "MPL02871AA"})
            deleted_count = r2.rowcount
            conn.commit()
        finally:
            conn.close()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    return {
        "ok": True,
        "updated_to_outsourced": updated_count,
        "deleted_MPL02871AA": deleted_count,
    }


@router.post("/bom-bulk")
def bom_bulk_register(payload: dict, db: Session = Depends(get_db)):
    """
    BOM 일괄 등록 (MAINTENANCE_KEY 인증)
    body: {"key": "...", "entries": [{"product_part_no": ..., "component_part_no": ...,
            "qty_per": ..., "unit": ..., "net_weight_g": ..., "note": ...}, ...]}
    """
    if not _MAINTENANCE_KEY or payload.get("key") != _MAINTENANCE_KEY:
        raise HTTPException(status_code=403, detail="유지보수 키가 올바르지 않습니다")

    from app.models.master import BomLine
    entries = payload.get("entries", [])
    registered, skipped, errors = [], [], []

    for e in entries:
        prod = e.get("product_part_no", "").strip()
        comp = e.get("component_part_no", "").strip()
        if not prod or not comp:
            errors.append({"prod": prod, "comp": comp, "err": "품번 누락"})
            continue
        # 중복 체크
        exists = db.query(BomLine).filter(
            BomLine.product_part_no == prod,
            BomLine.component_part_no == comp
        ).first()
        if exists:
            skipped.append({"product": prod, "component": comp})
            continue
        try:
            line = BomLine(
                product_part_no=prod,
                component_part_no=comp,
                qty_per=float(e.get("qty_per", 1)),
                unit=e.get("unit", "ea"),
                net_weight_g=float(e["net_weight_g"]) if e.get("net_weight_g") else None,
                note=e.get("note"),
            )
            db.add(line)
            db.flush()
            registered.append({"product": prod, "component": comp, "qty": line.qty_per})
        except Exception as ex:
            db.rollback()
            errors.append({"prod": prod, "comp": comp, "err": str(ex)[:80]})
            continue

    db.commit()
    return {"ok": True, "registered": len(registered), "skipped": len(skipped),
            "errors": len(errors), "detail": registered, "skip_detail": skipped,
            "err_detail": errors}


@router.post("/delete-yuhan-nov-duplicates")
def delete_yuhan_nov_duplicates(confirm: str):
    """
    유한 11월 중복 GR (GR-20261201-001~120) 완전 삭제.
    GR-121~150은 올바른 최종본이므로 유지.
    confirm="DELETE_YUHAN_DUP" 를 전달해야 실행됨.
    """
    if confirm != "DELETE_YUHAN_DUP":
        raise HTTPException(400, "confirm='DELETE_YUHAN_DUP' 를 전달하세요")

    gr_nos = [f"GR-20261201-{i:03d}" for i in range(1, 121)]  # 001 ~ 120

    deleted: dict = {}
    errors: dict = {}
    sp_idx = [0]
    conn = engine.connect()

    def run(label: str, sql: str, params: dict = {}):
        sp = f"sp{sp_idx[0]}"
        sp_idx[0] += 1
        try:
            conn.execute(text(f"SAVEPOINT {sp}"))
            r = conn.execute(text(sql), params)
            deleted[label] = r.rowcount
            conn.execute(text(f"RELEASE SAVEPOINT {sp}"))
        except Exception as e:
            errors[label] = str(e)
            try:
                conn.execute(text(f"ROLLBACK TO SAVEPOINT {sp}"))
            except Exception:
                pass

    # 1. inspection 먼저 삭제 (FK)
    run("inspection",
        "DELETE FROM inspection WHERE gr_no = ANY(:grs)",
        {"grs": gr_nos})

    # 2. stock_ledger (입고 반영분)
    run("stock_ledger",
        "DELETE FROM stock_ledger WHERE ref_no = ANY(:grs)",
        {"grs": gr_nos})

    # 3. receipt
    run("receipt",
        "DELETE FROM receipt WHERE gr_no = ANY(:grs)",
        {"grs": gr_nos})

    try:
        conn.commit()
    finally:
        conn.close()

    return {
        "ok": len(errors) == 0,
        "deleted": deleted,
        "errors": errors,
        "note": "GR-20261201-001~120 삭제 완료, GR-121~150 유지",
    }


@router.get("/bom-missing/midas")
def bom_missing_midas(db: Session = Depends(get_db)):
    """마이더스 9-10월 매입 품목 중 BOM 미등록 목록"""
    rows = db.execute(text("""
        SELECT r.part_no,
               i.name,
               SUM(r.qty) AS total_qty,
               MAX(r.receipt_date)::text AS last_receipt
        FROM receipt r
        LEFT JOIN item i ON i.part_no = r.part_no
        JOIN partner p ON p.partner_id = r.partner_id
        WHERE p.name ILIKE '%마이더스%'
          AND r.receipt_date BETWEEN '2026-09-01' AND '2026-10-31'
          AND r.part_no NOT IN (SELECT DISTINCT component_part_no FROM bom_line)
        GROUP BY r.part_no, i.name
        ORDER BY total_qty DESC
    """)).fetchall()
    return [{"part_no": r[0], "name": r[1], "total_qty": float(r[2] or 0), "last_receipt": r[3]} for r in rows]


from pydantic import BaseModel as _BM


class ReceiptPriceFix(_BM):
    gr_no: str
    unit_price: float


@router.post("/fix-receipt-prices")
def fix_receipt_prices(items: list[ReceiptPriceFix], confirm: str, db: Session = Depends(get_db)):
    """
    입고 단가 일괄 수정 (관리자 전용).
    confirm="FIX_PRICE" 를 전달해야 실행됨.
    receipt + stock_ledger(qty×단가 차이분 반영) 함께 수정.
    """
    if confirm != "FIX_PRICE":
        raise HTTPException(400, "confirm='FIX_PRICE' 를 전달하세요")

    results = []
    for item in items:
        row = db.execute(
            text("SELECT unit_price, qty FROM receipt WHERE gr_no = :gr"),
            {"gr": item.gr_no}
        ).first()
        if not row:
            results.append({"gr_no": item.gr_no, "ok": False, "err": "GR 없음"})
            continue
        old_price, qty = float(row[0] or 0), int(row[1] or 0)
        price_diff = (item.unit_price - old_price) * qty

        db.execute(
            text("UPDATE receipt SET unit_price = :p WHERE gr_no = :gr"),
            {"p": item.unit_price, "gr": item.gr_no}
        )
        # stock_ledger 금액(amount) 보정 — amount 컬럼이 있으면 갱신
        try:
            db.execute(
                text("UPDATE stock_ledger SET amount = qty * :p WHERE ref_no = :gr"),
                {"p": item.unit_price, "gr": item.gr_no}
            )
        except Exception:
            pass

        results.append({
            "gr_no": item.gr_no,
            "ok": True,
            "old_price": old_price,
            "new_price": item.unit_price,
            "qty": qty,
            "amount_diff": price_diff,
        })

    db.commit()
    return {"ok": True, "results": results}
