# -*- coding: utf-8 -*-
"""볼타 전자세금계산서 연동 라우터"""
import os, base64, httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text

from app.database import get_db
from app.models.sales import Invoice, InvoiceLine, InvoiceStatus
from app.models.master import Partner
from app.routers.auth import get_current_user
from app.models.auth import User, UserRole

router = APIRouter(prefix="/taxbill", tags=["taxbill"])

TAXBILL_ROLES = {UserRole.admin, UserRole.accounting, UserRole.purchase}

def require_taxbill_permission(user: User = Depends(get_current_user)) -> User:
    if user.role not in TAXBILL_ROLES:
        raise HTTPException(status_code=403, detail="세금계산서 발행 권한이 없습니다 (경리·구매·관리자)")
    return user

BOLTA_BASE = "https://xapi.bolta.io/v1"

# 발급자(우리 회사) 정보 — Railway 환경변수
COMPANY_BIZ_NO   = os.environ.get("COMPANY_BIZ_NO", "")       # 사업자등록번호 10자리
COMPANY_NAME     = os.environ.get("COMPANY_NAME", "주식회사 넥스젬")
COMPANY_CEO      = os.environ.get("COMPANY_CEO", "")           # 대표자명
COMPANY_EMAIL    = os.environ.get("COMPANY_EMAIL", "")         # 담당자 이메일
COMPANY_BIZ_TYPE = os.environ.get("COMPANY_BIZ_TYPE", "")     # 업태
COMPANY_BIZ_ITEM = os.environ.get("COMPANY_BIZ_ITEM", "")     # 종목


def _bolta_auth() -> str:
    """볼타 Basic 인증 헤더값 반환"""
    api_key = os.environ.get("BOLTA_TEST_API_KEY") or os.environ.get("BOLTA_API_KEY", "")
    if not api_key:
        raise HTTPException(503, "BOLTA_API_KEY 환경변수 미설정")
    token = base64.b64encode(f"{api_key}:".encode()).decode()
    return f"Basic {token}"


def _bolta_headers() -> dict:
    return {
        "Authorization": _bolta_auth(),
        "Content-Type": "application/json",
    }


@router.post("/{inv_no}/issue")
async def issue_taxbill(
    inv_no: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_taxbill_permission),
):
    """Invoice → 볼타 전자세금계산서 정발행"""
    inv: Invoice = db.get(Invoice, inv_no)
    if not inv:
        raise HTTPException(404, "Invoice 없음")
    if inv.status != InvoiceStatus.issued:
        raise HTTPException(400, "발행완료 상태 Invoice만 세금계산서 발행 가능")

    # 이미 발행된 경우
    row = db.execute(
        text("SELECT taxbill_issuance_key FROM invoice WHERE inv_no = :n"),
        {"n": inv_no},
    ).fetchone()
    if row and row[0]:
        raise HTTPException(400, f"이미 발행됨 (issuanceKey: {row[0]})")

    partner: Partner = db.get(Partner, inv.partner_id)
    if not partner:
        raise HTTPException(404, "거래처 없음")
    if not partner.business_no:
        raise HTTPException(400, f"거래처 {inv.partner_id} 사업자등록번호 미등록")
    if not partner.email:
        raise HTTPException(400, f"거래처 {inv.partner_id} 이메일 미등록 (세금계산서 수신 필수)")

    # 품목 목록 구성
    items = []
    for ln in inv.lines:
        supply_cost = int(round(ln.qty * float(ln.unit_price)))
        tax = int(round(supply_cost * 0.1))
        item_name = ln.item.name if hasattr(ln, "item") and ln.item else ln.part_no
        items.append({
            "date": inv.issue_date.strftime("%Y-%m-%d"),
            "name": item_name[:100],
            "unitPrice": int(float(ln.unit_price)),
            "quantity": ln.qty,
            "supplyCost": supply_cost,
            "tax": tax,
        })

    if not items:
        raise HTTPException(400, "Invoice 품목이 없음")

    biz_no_clean = (partner.business_no or "").replace("-", "").replace(" ", "")
    company_biz_no_clean = COMPANY_BIZ_NO.replace("-", "").replace(" ", "")

    payload = {
        "date": inv.issue_date.strftime("%Y-%m-%d"),
        "purpose": "CLAIM",
        "taxType": "TAXABLE",
        "supplier": {
            "identificationNumber": company_biz_no_clean,
            "organizationName": COMPANY_NAME,
            "representativeName": COMPANY_CEO,
            "businessType": COMPANY_BIZ_TYPE or None,
            "businessItem": COMPANY_BIZ_ITEM or None,
            "manager": {"email": COMPANY_EMAIL},
        },
        "supplied": {
            "identificationNumber": biz_no_clean,
            "organizationName": partner.name,
            "representativeName": getattr(partner, "representative_name", None) or partner.name,
            "managers": [{"email": partner.email}],
        },
        "items": items,
        "description": inv_no,
    }

    async with httpx.AsyncClient(timeout=30) as client:
        res = await client.post(
            f"{BOLTA_BASE}/taxInvoices/issue",
            headers=_bolta_headers(),
            json=payload,
        )

    if res.status_code != 200:
        raise HTTPException(502, f"볼타 API 오류: {res.status_code} {res.text[:300]}")

    issuance_key = res.json().get("issuanceKey", "")

    # Invoice에 issuanceKey 저장
    db.execute(
        text("""
            UPDATE invoice
            SET taxbill_issuance_key = :k, taxbill_status = 'issued'
            WHERE inv_no = :n
        """),
        {"k": issuance_key, "n": inv_no},
    )
    db.commit()

    return {"inv_no": inv_no, "issuanceKey": issuance_key, "status": "issued"}


@router.get("/{inv_no}/status")
async def get_taxbill_status(
    inv_no: str,
    db: Session = Depends(get_db),
):
    """볼타에서 세금계산서 발행 상태 및 국세청 승인번호 조회"""
    row = db.execute(
        text("SELECT taxbill_issuance_key, taxbill_status, taxbill_nts_no FROM invoice WHERE inv_no = :n"),
        {"n": inv_no},
    ).fetchone()

    if not row or not row[0]:
        raise HTTPException(404, "세금계산서 발행 이력 없음")

    issuance_key = row[0]

    async with httpx.AsyncClient(timeout=30) as client:
        res = await client.get(
            f"{BOLTA_BASE}/taxInvoices/{issuance_key}",
            headers=_bolta_headers(),
        )

    if res.status_code != 200:
        return {"inv_no": inv_no, "issuanceKey": issuance_key, "status": row[1], "ntsNo": row[2]}

    data = res.json()
    nts_no = data.get("ntsTransactionId")

    if nts_no and nts_no != row[2]:
        db.execute(
            text("UPDATE invoice SET taxbill_nts_no = :nts WHERE inv_no = :n"),
            {"nts": nts_no, "n": inv_no},
        )
        db.commit()

    return {
        "inv_no": inv_no,
        "issuanceKey": issuance_key,
        "ntsNo": nts_no,
        "issuedAt": data.get("issuedAt"),
        "status": row[1],
    }
