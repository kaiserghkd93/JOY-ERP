import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import QRCode from 'qrcode'

const API = import.meta.env.VITE_API_URL || ''
const tok = () => sessionStorage.getItem('jwt_token') || ''
const hdr = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${tok()}` })

const STATUS_LABEL = { pending: '검사대기', confirmed: '입고확정', cancelled: '취소' }
const STATUS_CLASS = { pending: 'badge badge-amber', confirmed: 'badge badge-green', cancelled: 'badge badge-red' }

function fmt(n) { return Number(n || 0).toLocaleString() }
function fmtDate(s) { return s ? s.slice(0, 10) : '—' }

// ── 납품 명세표 모달 (SupplierPortal 형식 — 품목별 QR) ──────────────
function DeliveryStatementModal({ receipts, partnerName, onClose }) {
  const [qrUrls, setQrUrls] = useState({})

  useEffect(() => {
    const baseUrl = window.location.origin
    receipts.forEach(r => {
      const url = `${baseUrl}/api/portal/receipt/${r.gr_no}/view`
      QRCode.toDataURL(url, { width: 160, margin: 1, errorCorrectionLevel: 'M' })
        .then(dataUrl => setQrUrls(prev => ({ ...prev, [r.gr_no]: dataUrl })))
        .catch(() => {})
    })
  }, [receipts])

  const totalAmount = receipts.reduce((s, r) => s + (r.amount || 0), 0)

  const printStatement = () => {
    const baseUrl = window.location.origin
    const win = window.open('', '_blank', 'width=700,height=900')
    const rows = receipts.map(r => `
      <tr>
        <td>${r.part_no}</td><td>${r.item_name || r.part_no}</td>
        <td style="text-align:right">${fmt(r.qty)} ${r.item_unit || 'EA'}</td>
        <td style="text-align:right">₩${fmt(r.unit_price)}</td>
        <td style="text-align:right">₩${fmt(r.amount)}</td>
        <td style="font-family:monospace;font-size:11px">${r.lot_no || '-'}</td>
      </tr>`).join('')
    const qrHtml = receipts.map(r =>
      qrUrls[r.gr_no]
        ? `<div style="text-align:center;margin:4px 8px;display:inline-block">
             <img src="${qrUrls[r.gr_no]}" style="width:100px;height:100px"/>
             <div style="font-size:9px;margin-top:3px">${r.gr_no}</div>
             <div style="font-size:8px;color:#94a3b8">${baseUrl}/api/portal/receipt/${r.gr_no}/view</div>
           </div>` : '').join('')
    win.document.write(`<html><head><title>납품명세서</title>
      <style>body{font-family:'Malgun Gothic',sans-serif;padding:30px;font-size:12px}
      h2{text-align:center;font-size:16px;margin-bottom:16px}
      table{width:100%;border-collapse:collapse;margin-bottom:16px}
      th,td{border:1px solid #ccc;padding:6px 8px}
      th{background:#f1f5f9;font-weight:700}.total{font-weight:700;text-align:right}
      .info{display:flex;gap:24px;margin-bottom:16px;font-size:12px}
      .info-box{flex:1;background:#f8fafc;padding:10px;border-radius:6px}
      .qr-row{margin-top:16px;border-top:1px solid #e2e8f0;padding-top:12px}</style>
      </head><body>
      <h2>납품 명세서</h2>
      <div class="info">
        <div class="info-box"><strong>수신:</strong> (주)조이산업<br/><strong>발신:</strong> ${partnerName}</div>
        <div class="info-box"><strong>납품일:</strong> ${receipts[0]?.receipt_date || '-'}<br/><strong>품목 수:</strong> ${receipts.length}건</div>
      </div>
      <table><thead><tr><th>품번</th><th>품명</th><th style="text-align:right">수량</th><th style="text-align:right">단가</th><th style="text-align:right">금액</th><th>LOT</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><td colspan="4" class="total">합계</td><td style="text-align:right;font-weight:700">₩${fmt(totalAmount)}</td><td></td></tr></tfoot></table>
      <div class="qr-row"><strong>QR 코드 (스캔 → LOT 추적)</strong><br/>${qrHtml}</div>
      <div style="margin-top:12px;font-size:10px;color:#888">※ 본 명세서는 수입검사 완료 후 입고 처리됩니다.</div>
      </body></html>`)
    win.document.close()
    win.print()
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: '#fff', borderRadius: 12, padding: 24, width: '100%', maxWidth: 680, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
        {/* 헤더 */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#1d4ed8' }}>납품 명세서</div>
          <span style={{ background: '#dcfce7', color: '#15803d', fontSize: 11, padding: '3px 10px', borderRadius: 20, fontWeight: 700 }}>협력사: {partnerName}</span>
        </div>

        {/* 품목별 카드 (QR 포함) */}
        {receipts.map((r, i) => (
          <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: '#f8fafc', borderRadius: 8, padding: '12px 14px', marginBottom: 10, border: '1px solid #e2e8f0' }}>
            <div style={{ flex: 1, fontSize: 12 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                <span style={{ fontFamily: 'monospace', fontSize: 11, background: '#dbeafe', color: '#1d4ed8', padding: '2px 7px', borderRadius: 4, fontWeight: 700 }}>{r.gr_no}</span>
                <span style={{ fontFamily: 'monospace', fontSize: 11, background: '#fef3c7', color: '#92400e', padding: '2px 7px', borderRadius: 4, fontWeight: 700 }}>LOT: {r.lot_no || '-'}</span>
              </div>
              <div><strong>품번:</strong> {r.part_no} &nbsp; <strong>품명:</strong> {r.item_name || r.part_no}</div>
              <div style={{ marginTop: 2 }}>
                <strong>수량:</strong> {fmt(r.qty)} {r.item_unit || 'EA'} &nbsp;
                <strong>단가:</strong> ₩{fmt(r.unit_price)} &nbsp;
                <strong>금액:</strong> <span style={{ color: '#1d4ed8', fontWeight: 700 }}>₩{fmt(r.amount)}</span>
              </div>
              <div style={{ marginTop: 2, color: '#64748b' }}><strong>납품일:</strong> {r.receipt_date}</div>
            </div>
            <div style={{ textAlign: 'center', flexShrink: 0 }}>
              {qrUrls[r.gr_no]
                ? <img src={qrUrls[r.gr_no]} alt="QR" style={{ width: 80, height: 80 }} />
                : <div style={{ width: 80, height: 80, background: '#e2e8f0', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: '#94a3b8' }}>QR 생성중...</div>
              }
              <div style={{ fontSize: 9, color: '#64748b', marginTop: 2 }}>스캔 → LOT 추적</div>
            </div>
          </div>
        ))}

        {/* 합계 */}
        <div style={{ textAlign: 'right', fontSize: 13, fontWeight: 700, padding: '8px 14px', background: '#eff6ff', borderRadius: 6, marginBottom: 16 }}>
          합계: ₩{totalAmount.toLocaleString()}
        </div>

        <div style={{ fontSize: 11, color: '#64748b', marginBottom: 16, padding: '8px 12px', background: '#fefce8', borderRadius: 6, border: '1px solid #fde68a' }}>
          ※ QR 코드 스캔 시 입고번호·LOT번호·품번·수량·납품일 정보가 표시됩니다.<br/>
          ※ 납품물에 명세서를 부착해 주세요. 수입검사 완료 후 입고 처리됩니다.
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={printStatement}
            style={{ flex: 2, background: '#1d4ed8', color: '#fff', border: 'none', borderRadius: 7, padding: '10px', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            🖨️ 명세서 인쇄
          </button>
          <button onClick={onClose}
            style={{ flex: 1, background: '#f1f5f9', color: '#475569', border: '1px solid #e2e8f0', borderRadius: 7, padding: '10px', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
            닫기
          </button>
        </div>
      </div>
    </div>
  )
}

// ── 품목 검색 자동완성 ───────────────────────────────────────────────
function ItemSearch({ value, onChange, onSelect, items, placeholder }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState(value || '')
  const ref = useRef(null)

  useEffect(() => { setQuery(value || '') }, [value])

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const filtered = useMemo(() => {
    if (!query.trim()) return items.slice(0, 100)
    const q = query.toLowerCase()
    return items.filter(it =>
      it.item_name.toLowerCase().includes(q) || it.part_no.toLowerCase().includes(q)
    ).slice(0, 100)
  }, [query, items])

  const handleInput = (e) => {
    const v = e.target.value
    setQuery(v)
    onChange(v)
    setOpen(true)
  }

  const handleSelect = (item) => {
    setQuery(item.item_name)
    onSelect(item)
    setOpen(false)
  }

  return (
    <div ref={ref} style={{ position: 'relative', width: '100%' }}>
      <input
        value={query}
        onChange={handleInput}
        onFocus={() => setOpen(true)}
        placeholder={placeholder || '품목명 검색...'}
        style={{ width: '100%', padding: '4px 6px', borderRadius: 4,
          border: `1px solid ${open ? '#2563eb' : 'var(--border)'}`,
          fontSize: 12, boxSizing: 'border-box' }}
      />
      {open && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, zIndex: 9999,
          minWidth: 480, width: 'max-content', maxWidth: '90vw',
          background: '#fff', border: '1px solid #2563eb', borderRadius: 8,
          boxShadow: '0 12px 32px rgba(0,0,0,0.18)',
          maxHeight: 320, overflowY: 'auto', marginTop: 2,
        }}>
          {filtered.length === 0 ? (
            <div style={{ padding: '12px 16px', fontSize: 13, color: '#94a3b8' }}>검색 결과 없음</div>
          ) : filtered.map(it => (
            <div key={it.part_no}
              onMouseDown={(e) => { e.preventDefault(); handleSelect(it) }}
              style={{
                padding: '9px 16px', fontSize: 13, cursor: 'pointer',
                borderBottom: '1px solid #f1f5f9',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                gap: 16,
              }}
              onMouseEnter={e => e.currentTarget.style.background = '#eff6ff'}
              onMouseLeave={e => e.currentTarget.style.background = ''}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{it.item_name}</span>
                <span style={{ color: '#94a3b8', fontFamily: 'monospace', fontSize: 11, whiteSpace: 'nowrap' }}>
                  {it.part_no}
                </span>
              </div>
              {it.unit_price > 0 && (
                <span style={{ color: '#1e40af', fontSize: 12, fontWeight: 600, flexShrink: 0, whiteSpace: 'nowrap' }}>
                  {fmt(it.unit_price)}원
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── 협력사 현황 카드 ────────────────────────────────────────────────
function PartnersTab({ partners, onSelectPartner }) {
  if (!partners.length) return <p style={{ color: 'var(--text-xs)', padding: 24 }}>협력사 없음</p>
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16, padding: '16px 0' }}>
      {partners.map(p => (
        <div
          key={p.partner_id}
          className="card"
          style={{ padding: 16, cursor: 'pointer' }}
          onClick={() => onSelectPartner(p.partner_id)}
        >
          <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 15 }}>{p.partner_name}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className={p.pending_po_count > 0 ? 'badge badge-amber' : 'badge badge-green'}>
              미납 발주 {p.pending_po_count}건
            </span>
            <span className="badge badge-blue" style={{ '--badge-bg': '#e0f2fe', '--badge-txt': '#0369a1' }}>
              미납 수량 {fmt(p.pending_po_qty)}
            </span>
          </div>
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-xs)' }}>
            최근 30일 납품: {p.recent_receipt_count}건
            (검사대기 {p.pending_receipt_count} / 확정 {p.confirmed_receipt_count})
          </div>
          <button
            className="btn-sm btn-primary"
            style={{ marginTop: 12, width: '100%' }}
            onClick={e => { e.stopPropagation(); onSelectPartner(p.partner_id) }}
          >
            상세 보기 →
          </button>
        </div>
      ))}
    </div>
  )
}

// ── 납품 이력 월별 탭 뷰 (체크박스 + 역분개 삭제) ───────────────────────
function ReceiptsByMonth({ grouped, months, onRefresh }) {
  const [selMonth, setSelMonth] = useState(months[0] || '')
  const [checked, setChecked] = useState(new Set())
  const [cancelling, setCancelling] = useState(false)

  const rows = grouped[selMonth] || []
  const totalAmt = rows.reduce((s, r) => s + Number(r.amount || 0), 0)
  const totalQty = rows.reduce((s, r) => s + Number(r.qty || 0), 0)

  // 월 탭 변경 시 체크 초기화
  const switchMonth = (ym) => { setSelMonth(ym); setChecked(new Set()) }

  // 체크 토글 — 같은 po_no 는 묶음 처리
  const toggleRow = (r) => {
    const siblings = r.po_no
      ? rows.filter(x => x.po_no && x.po_no === r.po_no).map(x => x.gr_no)
      : [r.gr_no]
    setChecked(prev => {
      const next = new Set(prev)
      const allChecked = siblings.every(gn => next.has(gn))
      if (allChecked) siblings.forEach(gn => next.delete(gn))
      else siblings.forEach(gn => next.add(gn))
      return next
    })
  }

  const toggleAll = () => {
    if (checked.size === rows.length) setChecked(new Set())
    else setChecked(new Set(rows.map(r => r.gr_no)))
  }

  const handleBatchCancel = async () => {
    if (!checked.size) return
    const grList = [...checked]
    if (!window.confirm(`선택된 ${grList.length}건을 역분개(취소전표) 처리합니다.\n\n재고에서 차감됩니다. 계속하시겠습니까?`)) return
    setCancelling(true)
    try {
      const res = await fetch(`${API}/purchase/receipts/batch-cancel`, {
        method: 'POST',
        headers: hdr(),
        body: JSON.stringify(grList),
      })
      const data = await res.json()
      if (!res.ok) {
        const msg = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail)
        throw new Error(msg || '처리 실패')
      }
      const total = (data.cancelled?.length || 0) + (data.reversed?.length || 0)
      alert(`완료: ${total}건 처리 (취소 ${data.cancelled?.length || 0}건, 역분개 ${data.reversed?.length || 0}건)${data.errors?.length ? '\n오류: ' + data.errors.map(e => e.gr_no + ' - ' + e.error).join(', ') : ''}`)
      setChecked(new Set())
      onRefresh?.()
    } catch (e) {
      alert('오류: ' + (e.message || String(e)))
    } finally {
      setCancelling(false)
    }
  }

  return (
    <div>
      {/* 월 탭 */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
        {months.map(ym => {
          const [y, m] = ym.split('-')
          const cnt = grouped[ym].length
          const active = ym === selMonth
          return (
            <button
              key={ym}
              onClick={() => switchMonth(ym)}
              style={{
                padding: '5px 14px', borderRadius: 20, fontSize: 12, fontWeight: active ? 700 : 400,
                border: active ? '2px solid var(--accent)' : '1px solid var(--border)',
                background: active ? 'var(--accent)' : 'var(--bg-subtle)',
                color: active ? '#fff' : 'var(--text-sm)',
                cursor: 'pointer',
              }}
            >
              {y}.{m} <span style={{ opacity: 0.75, fontSize: 11 }}>({cnt})</span>
            </button>
          )
        })}
      </div>

      {/* 선택 월 헤더 + 역분개 버튼 */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        padding: '8px 14px', background: 'var(--table-head)',
        borderRadius: '8px 8px 0 0', borderBottom: '2px solid var(--accent)',
        fontWeight: 700, fontSize: 13,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span>{selMonth.replace('-', '년 ')}월</span>
          <span style={{ fontSize: 12, color: 'var(--text-xs)', fontWeight: 400 }}>
            {rows.length}건 &nbsp;|&nbsp; 합계 ₩{fmt(totalAmt)}
          </span>
        </div>
        {checked.size > 0 && (
          <button
            onClick={handleBatchCancel}
            disabled={cancelling}
            style={{
              padding: '5px 14px', background: '#dc2626', color: '#fff',
              border: 'none', borderRadius: 7, fontWeight: 700, fontSize: 12, cursor: 'pointer',
            }}
          >
            {cancelling ? '처리 중...' : `🗑️ 선택 ${checked.size}건 취소처리`}
          </button>
        )}
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table className="tbl" style={{ borderRadius: '0 0 8px 8px', marginTop: 0 }}>
          <thead>
            <tr>
              <th style={{ width: 32 }}>
                <input
                  type="checkbox"
                  checked={rows.length > 0 && checked.size === rows.length}
                  onChange={toggleAll}
                  style={{ cursor: 'pointer' }}
                />
              </th>
              <th>입고번호</th><th>LOT번호</th><th>협력사</th><th>품목</th>
              <th>수량</th><th>단가</th><th>금액</th><th>납품일</th><th>상태</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => {
              const isChecked = checked.has(r.gr_no)
              return (
                <tr
                  key={r.gr_no}
                  style={{ background: isChecked ? '#fef2f2' : undefined, cursor: 'pointer' }}
                  onClick={() => toggleRow(r)}
                >
                  <td onClick={e => e.stopPropagation()} style={{ textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleRow(r)}
                      style={{ cursor: 'pointer' }}
                    />
                  </td>
                  <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{r.gr_no}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: 11, color: '#6366f1' }}>{r.lot_no || '—'}</td>
                  <td>{r.partner_name}</td>
                  <td>{r.item_name}<br /><span style={{ fontSize: 11, color: 'var(--text-xs)' }}>{r.part_no}</span></td>
                  <td style={{ textAlign: 'right' }}>{fmt(r.qty)} {r.item_unit}</td>
                  <td style={{ textAlign: 'right' }}>{fmt(r.unit_price)}</td>
                  <td style={{ textAlign: 'right' }}>{fmt(r.amount)}</td>
                  <td>{fmtDate(r.receipt_date)}</td>
                  <td><span className={STATUS_CLASS[r.status] || 'badge'}>{STATUS_LABEL[r.status] || r.status}</span></td>
                </tr>
              )
            })}
            <tr style={{ background: 'var(--table-head)', fontWeight: 700 }}>
              <td />
              <td colSpan={4} style={{ textAlign: 'right', fontSize: 12, color: 'var(--text-xs)' }}>월 합계</td>
              <td style={{ textAlign: 'right' }}>{fmt(totalQty)}</td>
              <td />
              <td style={{ textAlign: 'right', color: '#16a34a' }}>₩{fmt(totalAmt)}</td>
              <td colSpan={2} />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── 발주·납품 현황 테이블 ───────────────────────────────────────────
function OrdersReceiptsTab({ partners }) {
  const [tab, setTab] = useState('orders')
  const [partnerId, setPartnerId] = useState('')
  const [orders, setOrders] = useState([])
  const [receipts, setReceipts] = useState([])
  const [loading, setLoading] = useState(false)
  const [stmtReceipts, setStmtReceipts] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    const qs = partnerId ? `?partner_id=${encodeURIComponent(partnerId)}` : ''
    try {
      const [oRes, rRes] = await Promise.all([
        fetch(`${API}/portal/admin/orders${qs}`, { headers: hdr() }),
        fetch(`${API}/portal/admin/receipts${qs}`, { headers: hdr() }),
      ])
      if (oRes.ok) setOrders(await oRes.json())
      if (rRes.ok) setReceipts(await rRes.json())
    } finally {
      setLoading(false)
    }
  }, [partnerId])

  useEffect(() => { load() }, [load])

  const handlePurgeAll = async () => {
    if (!partnerId) { alert('거래처를 먼저 선택하세요'); return }
    const p = partners.find(x => String(x.partner_id) === String(partnerId))
    const name = p?.partner_name || partnerId
    if (!window.confirm(`⚠️ [${name}]의 입고 내역을 전부 삭제하고 발주를 초기화합니다.\n\n이 작업은 되돌릴 수 없습니다. 계속하시겠습니까?`)) return
    try {
      const res = await fetch(`${API}/purchase/admin/partner/${partnerId}/purge-all`, {
        method: 'DELETE', headers: hdr(),
      })
      const data = await res.json()
      if (!res.ok) {
        const msg = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail)
        throw new Error(msg || '삭제 실패')
      }
      alert(`완료: 입고 ${data.purged}건 삭제, 발주 ${data.reset_pos?.length || 0}건 초기화`)
      load()
    } catch (e) { alert('오류: ' + (e.message || String(e))) }
  }

  const handleBulkStatement = () => {
    if (!partnerId) { alert('거래처를 먼저 선택하세요'); return }
    const confirmed = receipts.filter(r => r.status === 'confirmed' && r.qty > 0)
    if (!confirmed.length) { alert('확정된 납품 내역이 없습니다'); return }
    setStmtReceipts(confirmed)
  }

  const partnerName = partners.find(x => String(x.partner_id) === String(partnerId))?.partner_name || '전체'

  return (
    <div>
      {stmtReceipts && (
        <DeliveryStatementModal
          receipts={stmtReceipts}
          partnerName={partnerName}
          onClose={() => setStmtReceipts(null)}
        />
      )}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        <select
          value={partnerId}
          onChange={e => setPartnerId(e.target.value)}
          style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13 }}
        >
          <option value="">전체 협력사</option>
          {partners.map(p => (
            <option key={p.partner_id} value={p.partner_id}>{p.partner_name}</option>
          ))}
        </select>
        <div style={{ display: 'flex', gap: 4 }}>
          <button className={tab === 'orders' ? 'btn-sm btn-primary' : 'btn-sm'} onClick={() => setTab('orders')}>
            발주 현황 ({orders.length})
          </button>
          <button className={tab === 'receipts' ? 'btn-sm btn-primary' : 'btn-sm'} onClick={() => setTab('receipts')}>
            납품 이력 ({receipts.length})
          </button>
        </div>
        <button className="btn-sm" onClick={load} disabled={loading}>↻ 새로고침</button>
        {partnerId && (
          <>
            <div style={{ width: 1, height: 20, background: 'var(--border)', margin: '0 2px' }} />
            <button
              className="btn-sm"
              style={{ background: '#eff6ff', color: '#1e40af', border: '1px solid #bfdbfe', fontWeight: 700 }}
              onClick={handleBulkStatement}
            >🖨️ 일괄 명세서 재발행</button>
            <button
              className="btn-sm"
              style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', fontWeight: 700 }}
              onClick={handlePurgeAll}
            >🗑️ 입고 전체 초기화</button>
          </>
        )}
      </div>

      {loading && <p style={{ color: 'var(--text-xs)', fontSize: 13 }}>로딩 중...</p>}

      {tab === 'orders' && !loading && (
        <div style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>발주번호</th><th>협력사</th><th>품목</th><th>발주수량</th>
                <th>확정수량</th><th>잔여수량</th><th>단가</th>
                <th>납기일</th><th>상태</th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 && (
                <tr><td colSpan={9} style={{ textAlign: 'center', color: 'var(--text-xs)' }}>발주 없음</td></tr>
              )}
              {orders.map(o => (
                <tr key={o.po_no}>
                  <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{o.po_no}</td>
                  <td>{o.partner_name}</td>
                  <td>{o.item_name}<br /><span style={{ fontSize: 11, color: 'var(--text-xs)' }}>{o.part_no}</span></td>
                  <td style={{ textAlign: 'right' }}>{fmt(o.qty)} {o.item_unit}</td>
                  <td style={{ textAlign: 'right' }}>{fmt(o.confirmed_qty)}</td>
                  <td style={{ textAlign: 'right', color: o.remaining_qty > 0 ? '#d97706' : '#16a34a', fontWeight: 600 }}>
                    {fmt(o.remaining_qty)}
                  </td>
                  <td style={{ textAlign: 'right' }}>{fmt(o.unit_price)}</td>
                  <td>{fmtDate(o.due_date)}</td>
                  <td>
                    <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10,
                      background: o.status.includes('open') ? '#fef3c7' : o.status.includes('closed') ? '#dcfce7' : '#e0f2fe',
                      color: o.status.includes('open') ? '#92400e' : o.status.includes('closed') ? '#15803d' : '#0369a1',
                    }}>
                      {o.status.replace('POStatus.', '')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'receipts' && !loading && (() => {
        const grouped = {}
        receipts.forEach(r => {
          const ym = (r.receipt_date || '').slice(0, 7)
          if (!grouped[ym]) grouped[ym] = []
          grouped[ym].push(r)
        })
        const months = Object.keys(grouped).sort((a, b) => b.localeCompare(a))
        if (!months.length) return (
          <p style={{ color: 'var(--text-xs)', fontSize: 13, padding: 12 }}>납품 이력 없음</p>
        )
        // selectedMonth는 이 IIFE 밖 state가 없으므로 별도 컴포넌트로 렌더
        return <ReceiptsByMonth grouped={grouped} months={months} onRefresh={load} />
      })()}
    </div>
  )
}

// ── 납품 등록 (관리자용) ────────────────────────────────────────────
const EMPTY_LINE = { po_no: '', part_no: '', item_name: '', qty: '', unit_price: '', direct: false }

function DeliverAdminTab({ partners, onDone }) {
  const [partnerId, setPartnerId] = useState('')
  const [deliveryDate, setDeliveryDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [note, setNote] = useState('')
  const [lines, setLines] = useState([{ ...EMPTY_LINE }])
  const [partnerOrders, setPartnerOrders] = useState([])
  const [allItems, setAllItems] = useState([])
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState(null)
  const [showStatement, setShowStatement] = useState(false)
  const [err, setErr] = useState('')

  // 전체 품목 목록 (관리자용, 협력사 선택 시 해당 업체 등록 품목만)
  useEffect(() => {
    const url = partnerId
      ? `${API}/portal/all-items?partner_id=${encodeURIComponent(partnerId)}&partner_only=true`
      : `${API}/portal/all-items`
    fetch(url, { headers: hdr() })
      .then(r => r.ok ? r.json() : [])
      .then(data => setAllItems(data))
      .catch(() => setAllItems([]))
  }, [partnerId])

  useEffect(() => {
    if (!partnerId) { setPartnerOrders([]); return }
    fetch(`${API}/portal/admin/orders?partner_id=${encodeURIComponent(partnerId)}`, { headers: hdr() })
      .then(r => r.ok ? r.json() : [])
      .then(data => setPartnerOrders(data.filter(o => o.remaining_qty > 0)))
      .catch(() => setPartnerOrders([]))
  }, [partnerId])

  const setLine = (idx, field, val) => {
    setLines(prev => {
      const next = [...prev]
      next[idx] = { ...next[idx], [field]: val }
      if (field === 'po_no' && val) {
        const po = partnerOrders.find(o => o.po_no === val)
        if (po) {
          next[idx].part_no = po.part_no
          next[idx].item_name = po.item_name
          const itemPrice = allItems.find(i => i.part_no === po.part_no)?.unit_price || 0
          next[idx].unit_price = String(po.unit_price || itemPrice || '')
          next[idx].qty = String(po.remaining_qty)
          next[idx].direct = false
        }
      }
      return next
    })
  }

  const handleSubmit = async () => {
    if (!partnerId) { setErr('협력사를 선택하세요'); return }
    if (lines.some(l => !l.qty || Number(l.qty) <= 0)) { setErr('수량을 입력하세요'); return }
    setSaving(true); setErr('')
    try {
      const payload = {
        partner_id: partnerId,
        delivery_date: deliveryDate,
        note,
        lines: lines.map(l => ({
          po_no: l.direct ? null : l.po_no || null,
          part_no: l.part_no || null,
          item_name: l.item_name || null,
          qty: Number(l.qty),
          unit_price: l.unit_price ? Number(l.unit_price) : null,
        })),
      }
      const res = await fetch(`${API}/portal/admin/deliver`, {
        method: 'POST', headers: hdr(), body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || '오류')
      setResult(data.receipts)
      setLines([{ ...EMPTY_LINE }])
      setNote('')
      if (onDone) onDone()
    } catch (e) {
      setErr(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ maxWidth: 900 }}>
      {result && (
        <>
          {showStatement && (
            <DeliveryStatementModal
              receipts={result}
              partnerName={partners.find(p => p.partner_id === partnerId)?.partner_name || partnerId}
              onClose={() => setShowStatement(false)}
            />
          )}
          <div style={{ background: '#f0fdf4', border: '1px solid #86efac', borderRadius: 8, padding: 16, marginBottom: 20 }}>
            <div style={{ fontWeight: 700, color: '#15803d', marginBottom: 8 }}>✅ 납품 등록 완료</div>
            {result.map(r => (
              <div key={r.gr_no} style={{ fontSize: 13, marginBottom: 4 }}>
                <span style={{ fontFamily: 'monospace', marginRight: 8 }}>{r.gr_no}</span>
                <span style={{ color: '#6366f1', fontFamily: 'monospace', marginRight: 8 }}>{r.lot_no}</span>
                {r.item_name} {fmt(r.qty)}{r.item_unit} — {fmt(r.amount)}원
              </div>
            ))}
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button
                onClick={() => setShowStatement(true)}
                style={{ padding: '8px 20px', background: '#1e40af', color: '#fff',
                  border: 'none', borderRadius: 8, fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>
                🖨️ 납품 명세표 발행
              </button>
              <button className="btn-sm" onClick={() => { setResult(null); setShowStatement(false) }}>닫기</button>
            </div>
          </div>
        </>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 20 }}>
        <label style={{ fontSize: 13 }}>
          협력사 <span style={{ color: '#ef4444' }}>*</span>
          <select
            value={partnerId}
            onChange={e => { setPartnerId(e.target.value); setLines([{ ...EMPTY_LINE }]) }}
            style={{ display: 'block', width: '100%', marginTop: 4, padding: '6px 10px', borderRadius: 6,
              border: '1px solid var(--border)', fontSize: 13 }}
          >
            <option value="">— 선택 —</option>
            {partners.map(p => (
              <option key={p.partner_id} value={p.partner_id}>{p.partner_name}</option>
            ))}
          </select>
        </label>
        <label style={{ fontSize: 13 }}>
          납품일
          <input type="date" value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)}
            style={{ display: 'block', width: '100%', marginTop: 4, padding: '6px 10px', borderRadius: 6,
              border: '1px solid var(--border)', fontSize: 13 }} />
        </label>
        <label style={{ fontSize: 13 }}>
          비고
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="관리자 메모"
            style={{ display: 'block', width: '100%', marginTop: 4, padding: '6px 10px', borderRadius: 6,
              border: '1px solid var(--border)', fontSize: 13 }} />
        </label>
      </div>

      {/* 납품 품목 라인 */}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 12 }}>
        <thead>
          <tr style={{ background: 'var(--table-head)', fontSize: 12 }}>
            <th style={{ padding: '6px 10px', textAlign: 'center', border: '1px solid var(--border)', width: 70 }}>
              직접입고
            </th>
            <th style={{ padding: '6px 10px', textAlign: 'left', border: '1px solid var(--border)', minWidth: 160 }}>발주번호</th>
            <th style={{ padding: '6px 10px', textAlign: 'left', border: '1px solid var(--border)', width: 110 }}>품번</th>
            <th style={{ padding: '6px 10px', textAlign: 'left', border: '1px solid var(--border)' }}>품목명</th>
            <th style={{ padding: '6px 10px', textAlign: 'right', border: '1px solid var(--border)', width: 90 }}>수량</th>
            <th style={{ padding: '6px 10px', textAlign: 'right', border: '1px solid var(--border)', width: 110 }}>단가</th>
            <th style={{ padding: '6px 10px', border: '1px solid var(--border)', width: 36 }}></th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, idx) => (
            <tr key={idx}>
              <td style={{ padding: '4px 8px', border: '1px solid var(--border)', textAlign: 'center' }}>
                <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer' }}>
                  <input type="checkbox" checked={line.direct}
                    onChange={e => setLine(idx, 'direct', e.target.checked)} />
                  {line.direct && (
                    <span style={{ fontSize: 10, color: '#1e40af', fontWeight: 700 }}>직접</span>
                  )}
                </label>
              </td>
              <td style={{ padding: '4px 8px', border: '1px solid var(--border)' }}>
                {line.direct ? (
                  <span style={{ color: 'var(--text-xs)', fontSize: 12, padding: '4px 6px', display: 'block' }}>
                    발주 없음
                  </span>
                ) : (
                  <select
                    value={line.po_no}
                    onChange={e => setLine(idx, 'po_no', e.target.value)}
                    disabled={!partnerId}
                    style={{ width: '100%', padding: '4px 6px', borderRadius: 4,
                      border: '1px solid var(--border)', fontSize: 12 }}
                  >
                    <option value="">— 발주 선택 —</option>
                    {partnerOrders.map(o => (
                      <option key={o.po_no} value={o.po_no}>
                        {o.po_no} · {o.item_name} (잔여 {fmt(o.remaining_qty)})
                      </option>
                    ))}
                  </select>
                )}
              </td>
              <td style={{ padding: '4px 8px', border: '1px solid var(--border)' }}>
                <input
                  value={line.part_no}
                  onChange={e => setLine(idx, 'part_no', e.target.value)}
                  placeholder={line.direct ? '품번 입력' : '자동'}
                  readOnly={!line.direct && !!line.po_no}
                  style={{ width: '100%', padding: '4px 6px', borderRadius: 4,
                    border: '1px solid var(--border)', fontSize: 12,
                    background: !line.direct && line.po_no ? 'var(--bg-subtle)' : undefined }}
                />
              </td>
              <td style={{ padding: '4px 8px', border: '1px solid var(--border)' }}>
                {line.direct ? (
                  <ItemSearch
                    value={line.item_name}
                    onChange={v => setLine(idx, 'item_name', v)}
                    onSelect={item => {
                      setLines(prev => {
                        const next = [...prev]
                        next[idx] = {
                          ...next[idx],
                          item_name: item.item_name,
                          part_no: item.part_no,
                          unit_price: String(item.unit_price || ''),
                        }
                        return next
                      })
                    }}
                    items={allItems.filter(it => (it.unit_price || 0) > 0)}
                    placeholder="품목명 또는 품번 검색"
                  />
                ) : (
                  <input
                    value={line.item_name}
                    onChange={e => setLine(idx, 'item_name', e.target.value)}
                    placeholder="자동입력"
                    readOnly={!!line.po_no}
                    style={{ width: '100%', padding: '4px 6px', borderRadius: 4,
                      border: '1px solid var(--border)', fontSize: 12,
                      background: line.po_no ? 'var(--bg-subtle)' : undefined }}
                  />
                )}
              </td>
              <td style={{ padding: '4px 8px', border: '1px solid var(--border)' }}>
                <input
                  type="number" value={line.qty}
                  onChange={e => setLine(idx, 'qty', e.target.value)}
                  style={{ width: '100%', padding: '4px 6px', borderRadius: 4,
                    border: '1px solid var(--border)', fontSize: 12, textAlign: 'right' }}
                />
              </td>
              <td style={{ padding: '4px 8px', border: '1px solid var(--border)' }}>
                <input
                  type="number" value={line.unit_price}
                  onChange={e => setLine(idx, 'unit_price', e.target.value)}
                  placeholder="0"
                  style={{ width: '100%', padding: '4px 6px', borderRadius: 4,
                    border: '1px solid var(--border)', fontSize: 12, textAlign: 'right' }}
                />
              </td>
              <td style={{ padding: '4px 8px', border: '1px solid var(--border)', textAlign: 'center' }}>
                {lines.length > 1 && (
                  <button onClick={() => setLines(prev => prev.filter((_, i) => i !== idx))}
                    style={{ color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', fontSize: 15 }}>
                    ×
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn-sm" onClick={() => setLines(prev => [...prev, { ...EMPTY_LINE }])}>
          + 품목 추가
        </button>
        <button
          className="btn-primary"
          style={{ padding: '8px 24px', borderRadius: 8, fontWeight: 700 }}
          onClick={handleSubmit}
          disabled={saving || !partnerId}
        >
          {saving ? '처리 중...' : '납품 등록'}
        </button>
        {err && <span style={{ color: '#ef4444', fontSize: 13, alignSelf: 'center' }}>{err}</span>}
      </div>
    </div>
  )
}

// ── 메인 컴포넌트 ───────────────────────────────────────────────────
export default function AdminPortal() {
  const [tab, setTab] = useState('partners')
  const [partners, setPartners] = useState([])
  const [loading, setLoading] = useState(true)
  const [filterPartner, setFilterPartner] = useState('')

  const loadPartners = useCallback(() => {
    setLoading(true)
    fetch(`${API}/portal/admin/partners`, { headers: hdr() })
      .then(r => r.ok ? r.json() : [])
      .then(data => setPartners(data))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { loadPartners() }, [loadPartners])

  const TABS = [
    { id: 'partners', label: '협력사 현황' },
    { id: 'orders', label: '발주·납품 현황' },
    { id: 'deliver', label: '납품 등록' },
  ]

  return (
    <div style={{ padding: '20px 24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>외주협력 관리자 포탈</h2>
        <span className="badge badge-amber">관리자 전용</span>
        {loading && <span style={{ fontSize: 12, color: 'var(--text-xs)' }}>로딩 중...</span>}
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 20, borderBottom: '1px solid var(--border)', paddingBottom: 0 }}>
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: '8px 20px', border: 'none', cursor: 'pointer',
              borderBottom: tab === t.id ? '2px solid var(--accent)' : '2px solid transparent',
              background: 'none', fontWeight: tab === t.id ? 700 : 400,
              color: tab === t.id ? 'var(--accent)' : 'var(--text-sm)',
              fontSize: 14, marginBottom: -1,
            }}
          >
            {t.label}
            {t.id === 'partners' && partners.length > 0 && (
              <span style={{ marginLeft: 6, background: 'var(--accent)', color: '#fff',
                borderRadius: 10, padding: '1px 7px', fontSize: 11 }}>
                {partners.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'partners' && (
        <PartnersTab
          partners={partners}
          onSelectPartner={id => { setFilterPartner(id); setTab('orders') }}
        />
      )}
      {tab === 'orders' && (
        <OrdersReceiptsTab partners={partners} initialPartner={filterPartner} />
      )}
      {tab === 'deliver' && (
        <DeliverAdminTab partners={partners} onDone={loadPartners} />
      )}
    </div>
  )
}
