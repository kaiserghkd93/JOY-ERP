import React, { useEffect, useState, useCallback, useRef } from 'react'
import api from '../api'
import { downloadQualityReport } from '../utils/reportPptx'
import { getRole, isMaster } from '../auth'
import { SpcPanel, ControlPlanPanel, PfmeaPanel, CalibrationPanel, AuditPanel, PpapPanel, MsaPanel } from './QualityAdvanced'
import SearchableSelect from '../components/SearchableSelect'
import { printIqcReport, printIpqcReport, printOqcReport, printNcr8D } from './QualityPrint'
import QualityProcedures from './QualityProcedures'
import QualityFormsLibrary from './QualityFormsLibrary'

const AQL_OPTIONS = [0.065, 0.1, 0.15, 0.25, 0.4, 0.65, 1.0, 1.5, 2.5, 4.0, 6.5]

const NCR_STATUS_BADGE = { '접수': 'badge-amber', '처리중': 'badge-blue', '완료': 'badge-green' }
const CAPA_STATUS_LABEL = { pending: '대책서 미제출', submitted: '검토 대기', approved: '승인', revision_requested: '재작성 요청' }
const CAPA_STATUS_BADGE = { pending: 'badge-gray', submitted: 'badge-amber', approved: 'badge-green', revision_requested: 'badge-red' }
const APPEAL_STATUS_BADGE = { '접수': 'badge-amber', '검토중': 'badge-blue', '인정': 'badge-green', '기각': 'badge-red' }

function NcrPanel({ ncrList, isManager, onRefresh, onDetail }) {
  const reviewAppeal = async (ncrNo, appealId, status, note) => {
    await api.patch(`/quality/ncr/${ncrNo}/appeal/${appealId}`, { status, review_note: note })
      .catch(e => alert(e.response?.data?.detail || '오류'))
    onRefresh()
  }

  return (
    <>
    <div className="result-bar">
      <span className="result-bar-title">부적합 통보(NCR) 목록</span>
      <span className="result-bar-count">{ncrList.length}건</span>
    </div>
    <div className="table-wrap">
      <table>
        <thead><tr>
          <th>NCR번호</th><th>품번</th><th>발생경로</th><th>불량내용</th><th>수량</th>
          <th>처리방법</th><th>상태</th><th>CAPA</th><th>이의신청</th><th>통보일</th><th>액션</th>
        </tr></thead>
        <tbody>
          {ncrList.length === 0 && <tr><td colSpan={11} className="empty">부적합 통보 없음</td></tr>}
          {ncrList.map(n => (
            <tr key={n.ncr_no}>
              <td style={{fontFamily:'monospace',fontSize:11}}>{n.ncr_no}</td>
              <td style={{fontSize:12}}>{n.part_no}</td>
              <td><span className="badge badge-purple" style={{fontSize:10}}>{n.occur_type}</span></td>
              <td style={{maxWidth:160,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:12}}>{n.defect_type}</td>
              <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{n.defect_qty?.toLocaleString()}</td>
              <td style={{fontSize:12}}>{n.disposal}</td>
              <td><span className={`badge ${NCR_STATUS_BADGE[n.status]||'badge-gray'}`}>{n.status}</span></td>
              <td>
                <span className={`badge ${CAPA_STATUS_BADGE[n.capa_status||'pending']}`} style={{fontSize:10}}>
                  {CAPA_STATUS_LABEL[n.capa_status||'pending']}
                </span>
                {n.due_date && <div style={{fontSize:10,color:'var(--text-sm)',marginTop:2}}>기한 {n.due_date}</div>}
              </td>
              <td>
                {n.appeals?.length > 0 ? (
                  <div style={{display:'flex',flexDirection:'column',gap:3}}>
                    {n.appeals.map(a => (
                      <div key={a.id} style={{display:'flex',gap:4,alignItems:'center'}}>
                        <span className={`badge ${APPEAL_STATUS_BADGE[a.status]||'badge-gray'}`} style={{fontSize:10}}>{a.status}</span>
                        {isManager && a.status === '접수' && (
                          <>
                            <button className="btn btn-sm btn-success" style={{fontSize:10,padding:'2px 6px'}}
                              onClick={()=>reviewAppeal(n.ncr_no, a.id, '인정', null)}>인정</button>
                            <button className="btn btn-sm btn-danger" style={{fontSize:10,padding:'2px 6px'}}
                              onClick={()=>{const note=prompt('기각 사유');if(note!==null)reviewAppeal(n.ncr_no,a.id,'기각',note)}}>기각</button>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                ) : <span style={{color:'var(--text-sm)',fontSize:11}}>없음</span>}
              </td>
              <td style={{fontSize:11,color:'var(--text-sm)'}}>{n.notified_at?.slice(0,10) || n.created_at?.slice(0,10)}</td>
              <td>
                <button className="btn btn-sm btn-outline" onClick={()=>onDetail(n)}>8D 상세</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  )
}

function NcrCreateModal({ onClose, onSaved }) {
  const [allItems, setAllItems] = useState([])
  const [partners, setPartners] = useState([])
  const [receipts, setReceipts] = useState([])
  const [form, setForm] = useState({
    part_no: '', partner_id: '', gr_no: '', occur_type: '입고검사',
    defect_type: '', defect_qty: '', disposal: '미결', note: '',
  })

  useEffect(() => {
    api.get('/master/items').then(r => setAllItems(r.data)).catch(() => {})
    api.get('/master/partners').then(r => setPartners(r.data)).catch(() => {})
    api.get('/purchase/receipts').then(r => setReceipts(Array.isArray(r.data) ? r.data : [])).catch(() => {})
  }, [])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleGrChange = async (gr_no) => {
    const rc = receipts.find(r => r.gr_no === gr_no)
    setForm(f => ({
      ...f,
      gr_no,
      part_no: rc?.part_no || f.part_no,
      partner_id: rc?.partner_id || f.partner_id,
    }))
    if (!gr_no) return
    try {
      const r = await api.get(`/quality/inspections/${gr_no}`)
      const insp = r.data
      setForm(f => ({
        ...f,
        defect_type: insp.defect_note || f.defect_type,
        defect_qty: insp.fail_qty > 0 ? String(insp.fail_qty) : f.defect_qty,
        disposal: (insp.disposal && insp.disposal !== '보류' && insp.disposal !== '미결') ? insp.disposal : f.disposal,
      }))
    } catch { /* 검사결과 없음 */ }
  }

  const submit = async () => {
    if (!form.part_no || !form.defect_type) return alert('품번과 불량내용은 필수입니다')
    await api.post('/quality/ncr', {
      ...form,
      defect_qty: +form.defect_qty || 0,
      gr_no: form.gr_no || null,
      partner_id: form.partner_id || null,
    }).catch(e => { alert(e.response?.data?.detail || '저장 실패'); throw e })
    onSaved()
  }

  return (
    <div className="modal-overlay">
      <div className="modal" style={{maxWidth:520}}>
        <h3>부적합 통보 등록</h3>
        <div className="form-group">
          <label>입고번호 (선택하면 품번·불량정보 자동완성)</label>
          <select value={form.gr_no} onChange={e => handleGrChange(e.target.value)}>
            <option value="">— 입고번호 선택 —</option>
            {receipts.map(r => <option key={r.gr_no} value={r.gr_no}>{r.gr_no} — {r.part_no} ({r.qty?.toLocaleString()}개)</option>)}
          </select>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label>품번 *</label>
            <SearchableSelect
              value={form.part_no}
              onChange={v=>set('part_no',v)}
              options={allItems.map(i=>({ value: i.part_no, label: `${i.part_no} — ${i.name}` }))}
              placeholder="선택"
            />
          </div>
          <div className="form-group">
            <label>협력업체</label>
            <select value={form.partner_id} onChange={e=>set('partner_id',e.target.value)}>
              <option value="">없음</option>
              {partners.map(p=><option key={p.partner_id} value={p.partner_id}>{p.name}</option>)}
            </select>
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label>발생경로</label>
            <select value={form.occur_type} onChange={e=>set('occur_type',e.target.value)}>
              {['입고검사','공정검사','출하검사','고객클레임'].map(v=><option key={v}>{v}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>처리방법</label>
            <select value={form.disposal} onChange={e=>set('disposal',e.target.value)}>
              {['미결','반품','폐기','특채','수리'].map(v=><option key={v}>{v}</option>)}
            </select>
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label>불량내용 *</label>
            <input value={form.defect_type} onChange={e=>set('defect_type',e.target.value)} placeholder="치수불량, 외관불량..." />
          </div>
          <div className="form-group">
            <label>불량수량</label>
            <input type="number" value={form.defect_qty} onChange={e=>set('defect_qty',e.target.value)} />
          </div>
        </div>
        <div className="form-group">
          <label>비고</label>
          <textarea rows={2} value={form.note} onChange={e=>set('note',e.target.value)} style={{width:'100%',padding:8,borderRadius:6,border:'1px solid var(--border)'}} />
        </div>
        <div className="modal-footer">
          <button className="btn btn-outline" onClick={onClose}>취소</button>
          <button className="btn btn-primary" onClick={submit}>등록 (업체 통보)</button>
        </div>
      </div>
    </div>
  )
}

function printReturnSlip(ncr) {
  const date = (ncr.notified_at || ncr.created_at || '').slice(0, 10)
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>반품명세서 ${ncr.ncr_no}</title>
<style>
  body { font-family: '맑은 고딕', Arial, sans-serif; margin: 0; padding: 32px; color: #111; font-size: 13px; }
  h1 { text-align: center; font-size: 22px; letter-spacing: 6px; margin-bottom: 4px; }
  .sub { text-align: center; font-size: 12px; color: #555; margin-bottom: 24px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
  th, td { border: 1px solid #333; padding: 7px 10px; font-size: 12px; }
  th { background: #f0f0f0; font-weight: 700; width: 130px; text-align: left; }
  .item-table th { background: #0d1f3c; color: #fff; text-align: center; }
  .item-table td { text-align: center; }
  .item-table td.left { text-align: left; }
  .total { font-size: 14px; font-weight: 700; text-align: right; margin-bottom: 32px; }
  .sign { display: flex; justify-content: flex-end; gap: 40px; margin-top: 48px; }
  .sign-box { text-align: center; width: 120px; }
  .sign-line { border-bottom: 1px solid #333; height: 48px; margin-bottom: 4px; }
  .sign-label { font-size: 11px; color: #555; }
  @media print { body { padding: 20px; } }
</style></head><body>
<h1>반 품 명 세 서</h1>
<div class="sub">RETURN / REJECTION NOTICE</div>

<table>
  <tr><th>문서번호</th><td>${ncr.ncr_no}</td><th>발행일</th><td>${date}</td></tr>
  <tr><th>협력업체</th><td colspan="3">${ncr.partner_name || ncr.partner_id || '—'}</td></tr>
  <tr><th>입고번호</th><td>${ncr.gr_no || '—'}</td><th>발생유형</th><td>${ncr.occur_type}</td></tr>
</table>

<table class="item-table">
  <thead><tr><th>#</th><th>품번</th><th class="left">품목명</th><th>반품수량</th><th>불량내용</th><th>처리방법</th></tr></thead>
  <tbody>
    <tr>
      <td>1</td>
      <td>${ncr.part_no}</td>
      <td class="left">${ncr.item_name || ncr.part_no}</td>
      <td><strong>${ncr.defect_qty.toLocaleString()}</strong> EA</td>
      <td class="left">${ncr.defect_type}</td>
      <td><strong>${ncr.disposal}</strong></td>
    </tr>
  </tbody>
</table>

<div class="total">반품 합계 수량: ${ncr.defect_qty.toLocaleString()} EA</div>

<table>
  <tr><th>반품 사유</th><td>${ncr.defect_type}</td></tr>
  <tr><th>처리 요청사항</th><td>${ncr.disposal === '반품' ? '상기 수량을 즉시 반품 처리하여 주시기 바랍니다.' : ncr.disposal === '폐기' ? '상기 수량을 폐기 처리하여 주시기 바랍니다.' : '상기 수량에 대하여 조치 바랍니다.'}</td></tr>
  ${ncr.d3_containment ? `<tr><th>봉쇄조치</th><td>${ncr.d3_containment}</td></tr>` : ''}
</table>

<div class="sign">
  <div class="sign-box"><div class="sign-line"></div><div class="sign-label">담당자</div></div>
  <div class="sign-box"><div class="sign-line"></div><div class="sign-label">팀장</div></div>
  <div class="sign-box"><div class="sign-line"></div><div class="sign-label">품질책임자</div></div>
</div>

<script>window.onload=function(){window.print()}</script>
</body></html>`
  const w = window.open('', '_blank', 'width=900,height=700')
  w.document.write(html)
  w.document.close()
}

function NcrDetailModal({ ncr, isManager, onClose, onSaved }) {
  const [form, setForm] = useState({
    d1_team: ncr.d1_team||'', d2_desc: ncr.d2_desc||'',
    d3_containment: ncr.d3_containment||'', d4_root_cause: ncr.d4_root_cause||'',
    d5_corrective: ncr.d5_corrective||'', d6_implemented: ncr.d6_implemented||'',
    d7_preventive: ncr.d7_preventive||'', d8_verification: ncr.d8_verification||'',
    disposal: ncr.disposal, status: ncr.status,
    due_date: ncr.due_date || '',
  })
  const [capaReview, setCapaReview] = useState({ review_note: '', d8_verification: '' })
  const [submitting, setSubmitting] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const capaStatus = ncr.capa_status || 'pending'

  const save = async () => {
    await api.patch(`/quality/ncr/${ncr.ncr_no}`, form).catch(e=>alert(e.response?.data?.detail||'오류'))
    onSaved()
  }

  const approveCapa = async () => {
    if (!capaReview.d8_verification.trim()) return alert('D8 효과검증 내용을 입력하세요')
    setSubmitting(true)
    try {
      await api.post(`/quality/ncr/${ncr.ncr_no}/approve-capa`, capaReview)
      alert('CAPA가 승인되었습니다')
      onSaved()
    } catch(e) { alert(e.response?.data?.detail||'오류') }
    finally { setSubmitting(false) }
  }

  const rejectCapa = async () => {
    const note = window.prompt('재작성 요청 사유를 입력하세요')
    if (note === null) return
    setSubmitting(true)
    try {
      await api.post(`/quality/ncr/${ncr.ncr_no}/reject-capa`, { review_note: note })
      alert('재작성 요청이 전달되었습니다')
      onSaved()
    } catch(e) { alert(e.response?.data?.detail||'오류') }
    finally { setSubmitting(false) }
  }

  const D_LABELS = [
    ['d1_team','D1 팀 구성'],['d2_desc','D2 문제 기술'],['d3_containment','D3 봉쇄조치'],
    ['d4_root_cause','D4 근본원인'],['d5_corrective','D5 시정조치'],
    ['d6_implemented','D6 실행 확인'],['d7_preventive','D7 재발방지'],
  ]

  return (
    <div className="modal-overlay">
      <div className="modal modal-lg" style={{maxWidth:720,maxHeight:'92vh',overflowY:'auto'}}>
        <h3>NCR 상세 — {ncr.ncr_no}</h3>

        {/* 기본정보 */}
        <div style={{display:'flex',gap:12,marginBottom:12,flexWrap:'wrap',fontSize:13}}>
          <span><strong>품번:</strong> {ncr.part_no}</span>
          <span><strong>불량:</strong> {ncr.defect_type} ({ncr.defect_qty}개)</span>
          <span><strong>통보일:</strong> {ncr.notified_at?.slice(0,10)||ncr.created_at?.slice(0,10)}</span>
        </div>

        {/* CAPA 상태 배너 */}
        <div style={{
          background: capaStatus==='approved'?'#f0fdf4':capaStatus==='submitted'?'#fffbeb':capaStatus==='revision_requested'?'#fef2f2':'#f8fafc',
          border: `1px solid ${capaStatus==='approved'?'#86efac':capaStatus==='submitted'?'#fcd34d':capaStatus==='revision_requested'?'#fca5a5':'#e2e8f0'}`,
          borderRadius:8, padding:'10px 14px', marginBottom:12,
          display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:8,
        }}>
          <div style={{display:'flex',alignItems:'center',gap:8}}>
            <span className={`badge ${CAPA_STATUS_BADGE[capaStatus]}`} style={{fontSize:12}}>
              {CAPA_STATUS_LABEL[capaStatus]}
            </span>
            {ncr.capa_submitted_at && <span style={{fontSize:12,color:'#64748b'}}>제출일: {ncr.capa_submitted_at?.slice(0,16)}</span>}
            {ncr.capa_approved_at && <span style={{fontSize:12,color:'#16a34a'}}>승인일: {ncr.capa_approved_at?.slice(0,16)}</span>}
          </div>
          {isManager && (
            <div style={{display:'flex',gap:6,alignItems:'center'}}>
              <label style={{fontSize:12,fontWeight:600}}>대책서 기한</label>
              <input type="date" style={{fontSize:12,padding:'3px 8px',border:'1px solid #d1d5db',borderRadius:5}}
                value={form.due_date} onChange={e=>set('due_date',e.target.value)} />
            </div>
          )}
        </div>
        {ncr.capa_review_note && (
          <div style={{background:'#fef2f2',border:'1px solid #fca5a5',borderRadius:6,padding:'8px 12px',marginBottom:10,fontSize:13,color:'#dc2626'}}>
            <strong>검토 의견:</strong> {ncr.capa_review_note}
          </div>
        )}

        {/* 처리방법 / 상태 */}
        {isManager && (
          <div className="grid-2" style={{marginBottom:12}}>
            <div className="form-group">
              <label>처리방법</label>
              <select value={form.disposal} onChange={e=>set('disposal',e.target.value)}>
                {['미결','반품','폐기','특채','수리'].map(v=><option key={v}>{v}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>상태</label>
              <select value={form.status} onChange={e=>set('status',e.target.value)}>
                {['접수','처리중','완료'].map(v=><option key={v}>{v}</option>)}
              </select>
            </div>
          </div>
        )}

        {/* D1~D7 (협력사 작성) */}
        <div style={{borderTop:'1px solid var(--border)',paddingTop:12}}>
          <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:10}}>
            <div className="section-title" style={{margin:0}}>8D 재발방지대책서</div>
            <span style={{fontSize:11,color:'#64748b',background:'#f1f5f9',padding:'2px 8px',borderRadius:20}}>D1~D7 협력사 작성</span>
          </div>
          {D_LABELS.map(([key, label]) => (
            <div className="form-group" key={key}>
              <label style={{fontSize:12,fontWeight:600,color:'var(--primary)'}}>{label}</label>
              <textarea rows={2} style={{width:'100%',padding:8,borderRadius:6,border:'1px solid var(--border)',resize:'vertical',
                background: capaStatus==='approved'?'#f9fafb':'',
              }}
                value={form[key]} onChange={e=>set(key,e.target.value)}
                disabled={!isManager} placeholder={isManager ? '내용 입력...' : '—'} />
            </div>
          ))}
        </div>

        {/* D8 (내부 검증) + CAPA 승인 */}
        <div style={{borderTop:'1px solid var(--border)',paddingTop:12,marginTop:4}}>
          <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:10}}>
            <div className="section-title" style={{margin:0}}>D8 효과 검증</div>
            <span style={{fontSize:11,color:'#64748b',background:'#f1f5f9',padding:'2px 8px',borderRadius:20}}>품질팀 작성</span>
          </div>
          {capaStatus === 'submitted' && isManager ? (
            <div>
              <textarea rows={3} style={{width:'100%',padding:8,borderRadius:6,border:'1px solid #fbbf24',resize:'vertical',marginBottom:10}}
                value={capaReview.d8_verification}
                onChange={e=>setCapaReview(r=>({...r,d8_verification:e.target.value}))}
                placeholder="효과검증 내용 입력 후 승인하세요" />
              <div style={{display:'flex',gap:8}}>
                <button disabled={submitting} onClick={rejectCapa}
                  style={{flex:1,background:'#fff',border:'1px solid #dc2626',color:'#dc2626',borderRadius:6,padding:'8px',fontWeight:700,cursor:'pointer'}}>
                  재작성 요청
                </button>
                <button disabled={submitting} onClick={approveCapa}
                  style={{flex:2,background:'#16a34a',color:'#fff',border:'none',borderRadius:6,padding:'8px',fontWeight:700,cursor:'pointer',opacity:submitting?0.6:1}}>
                  {submitting ? '처리 중...' : '✓ CAPA 승인'}
                </button>
              </div>
            </div>
          ) : (
            <div className="form-group">
              <textarea rows={2} style={{width:'100%',padding:8,borderRadius:6,border:'1px solid var(--border)',resize:'vertical'}}
                value={form.d8_verification} onChange={e=>set('d8_verification',e.target.value)}
                disabled={!isManager} placeholder={isManager?'효과검증 내용 입력...':'—'} />
            </div>
          )}
        </div>

        {/* 이의신청 목록 */}
        {ncr.appeals?.length > 0 && (
          <div style={{borderTop:'1px solid var(--border)',paddingTop:12,marginTop:4}}>
            <div className="section-title" style={{marginBottom:8}}>이의신청 내역</div>
            {ncr.appeals.map(a => (
              <div key={a.id} style={{background:'var(--surface)',border:'1px solid var(--border)',borderRadius:6,padding:'10px 14px',marginBottom:8}}>
                <div style={{display:'flex',justifyContent:'space-between',marginBottom:4}}>
                  <span className={`badge ${APPEAL_STATUS_BADGE[a.status]||'badge-gray'}`}>{a.status}</span>
                  <span style={{fontSize:11,color:'var(--text-sm)'}}>{a.created_at?.slice(0,10)}</span>
                </div>
                <div style={{fontSize:13,marginBottom:4}}><strong>사유:</strong> {a.appeal_reason}</div>
                {a.evidence_text && <div style={{fontSize:12,color:'var(--text-sm)'}}><strong>근거:</strong> {a.evidence_text}</div>}
                {a.review_note && <div style={{fontSize:12,color:'var(--danger)',marginTop:4}}><strong>검토의견:</strong> {a.review_note}</div>}
              </div>
            ))}
          </div>
        )}

        <div className="modal-footer">
          <button className="btn btn-outline" onClick={onClose}>닫기</button>
          <button className="btn btn-outline" style={{borderColor:'var(--primary)',color:'var(--primary)'}} onClick={() => printNcr8D(ncr)}>🖨 8D 보고서</button>
          {['반품','폐기','특채'].includes(ncr.disposal) && (
            <button className="btn btn-outline" style={{borderColor:'var(--primary)',color:'var(--primary)'}} onClick={() => printReturnSlip(ncr)}>🖨 반품명세서 출력</button>
          )}
          {isManager && <button className="btn btn-primary" onClick={save}>저장</button>}
        </div>
      </div>
    </div>
  )
}

function InspectionModal({ onClose, onSaved, prefill }) {
  const [receipts, setReceipts] = useState([])
  const [standards, setStandards] = useState([])
  const [form, setForm] = useState({
    gr_no: prefill?.gr_no || '', inspect_date: new Date().toISOString().slice(0,10),
    pass_qty: prefill?.inspect_qty ? String(prefill.inspect_qty) : '',
    fail_qty: '', disposal: '보류', defect_note: '',
    standard_id: '', lot_size: prefill?.inspect_qty ? String(prefill.inspect_qty) : '',
  })
  const [plan, setPlan] = useState(null)
  const [autoJudge, setAutoJudge] = useState(null)

  useEffect(() => {
    // 검사 대기 입고 목록
    api.get('/purchase/receipts').then(r => {
      const pending = (Array.isArray(r.data) ? r.data : []).filter(rc => rc.status === 'pending')
      setReceipts(pending)
    }).catch(() => {})
    api.get('/quality/standards?active_only=true').then(r => setStandards(r.data)).catch(() => {})
  }, [])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const fetchPlan = async (lot, stdId) => {
    if (!lot || !stdId) { setPlan(null); setAutoJudge(null); return }
    const std = standards.find(s => s.id === +stdId)
    if (!std) return
    try {
      const r = await api.get(`/quality/sampling-plan?lot_size=${lot}&level=${std.sampling_level}&aql=${std.aql}`)
      setPlan(r.data)
    } catch { setPlan(null) }
  }

  useEffect(() => {
    fetchPlan(form.lot_size, form.standard_id)
  }, [form.lot_size, form.standard_id])

  useEffect(() => {
    if (!plan) { setAutoJudge(null); return }
    const fail = +form.fail_qty || 0
    if (plan.ac === null) { setAutoJudge(null); return }
    if (fail <= plan.ac) setAutoJudge('합격')
    else if (fail >= plan.re) setAutoJudge('불합격')
    else setAutoJudge('부분합격')
  }, [plan, form.fail_qty])

  const handleGrChange = (gr_no) => {
    set('gr_no', gr_no)
    const rc = receipts.find(r => r.gr_no === gr_no)
    if (rc) set('lot_size', String(rc.qty || ''))
  }

  const submit = async () => {
    if (!form.gr_no || !form.inspect_date) return alert('입고번호와 검사일은 필수입니다')
    const payload = {
      gr_no: form.gr_no,
      inspect_date: form.inspect_date,
      pass_qty: +form.pass_qty || 0,
      fail_qty: +form.fail_qty || 0,
      disposal: form.disposal,
      defect_note: form.defect_note || null,
      standard_id: form.standard_id ? +form.standard_id : null,
      lot_size: form.lot_size ? +form.lot_size : null,
    }
    try {
      await api.post('/quality/inspections', payload)
      const NCR_AUTO = ['반품', '폐기', '특채']
      const failQty = +form.fail_qty || 0
      if (failQty > 0 && NCR_AUTO.includes(form.disposal)) {
        onSaved({ ncrCreated: true, disposal: form.disposal, failQty })
      } else {
        onSaved()
      }
    } catch (e) {
      const d = e.response?.data
      const detail = d?.detail
      const msg = Array.isArray(detail)
        ? JSON.stringify(detail)
        : (typeof detail === 'string' ? detail
          : (d ? (typeof d === 'string' ? d : JSON.stringify(d)) : (e.message || '저장 실패')))
      alert(`[${e.response?.status ?? 'NET'}] ${msg}`)
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal" style={{ maxWidth: 600 }}>
        <h3>입고검사 등록</h3>
        <div className="grid-2">
          <div className="form-group">
            <label>입고번호 *</label>
            <select value={form.gr_no} onChange={e => handleGrChange(e.target.value)}>
              <option value="">선택</option>
              {receipts.map(r => <option key={r.gr_no} value={r.gr_no}>{r.gr_no} — {r.part_no} ({r.qty}개)</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>검사일 *</label>
            <input type="date" value={form.inspect_date} onChange={e => set('inspect_date', e.target.value)} />
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label>검사기준 연결</label>
            <select value={form.standard_id} onChange={e => set('standard_id', e.target.value)}>
              <option value="">없음 (수동판정)</option>
              {standards.map(s => <option key={s.id} value={s.id}>{s.std_no} Rev.{s.std_rev} — {s.part_no}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>로트 크기</label>
            <input type="number" value={form.lot_size} onChange={e => set('lot_size', e.target.value)} placeholder="입고수량" />
          </div>
        </div>

        {/* ISO 2859-1 샘플링 정보 */}
        {plan && (
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '10px 14px', marginBottom: 12 }}>
            <div style={{ fontSize: 12, color: 'var(--text-sm)', marginBottom: 6, fontWeight: 600 }}>ISO 2859-1 샘플링 플랜 (레벨 {plan.level}, AQL {plan.aql_used})</div>
            <div style={{ display: 'flex', gap: 16, fontSize: 13 }}>
              <span>코드 <strong>{plan.code_letter}</strong></span>
              <span>샘플 <strong style={{ color: 'var(--primary)' }}>{plan.sample_size}개</strong></span>
              <span>합격기준 <strong style={{ color: 'var(--success)' }}>Ac={plan.ac}</strong></span>
              <span>기각기준 <strong style={{ color: 'var(--danger)' }}>Re={plan.re}</strong></span>
            </div>
          </div>
        )}

        <div className="grid-2">
          <div className="form-group">
            <label>합격 수량</label>
            <input type="number" value={form.pass_qty} onChange={e => set('pass_qty', e.target.value)} />
          </div>
          <div className="form-group">
            <label>불합격 수량</label>
            <input type="number" value={form.fail_qty} onChange={e => set('fail_qty', e.target.value)} />
          </div>
        </div>

        {autoJudge && (
          <div style={{ textAlign: 'center', padding: '8px 0', marginBottom: 8 }}>
            <span style={{ fontSize: 13, color: 'var(--text-sm)' }}>자동판정: </span>
            <span className={`badge ${autoJudge === '합격' ? 'badge-green' : autoJudge === '불합격' ? 'badge-red' : 'badge-amber'}`} style={{ fontSize: 13 }}>
              {autoJudge}
            </span>
          </div>
        )}

        {/* 불합격일 때만 처리방법/불량내용 표시 */}
        {(+form.fail_qty > 0) && (
          <div className="grid-2">
            <div className="form-group">
              <label>처리방법</label>
              <select value={form.disposal} onChange={e => set('disposal', e.target.value)}>
                <option value="보류">보류</option>
                <option value="반품">반품</option>
                <option value="폐기">폐기</option>
                <option value="특채">특채</option>
              </select>
            </div>
            <div className="form-group">
              <label>불량내용</label>
              <input value={form.defect_note} onChange={e => set('defect_note', e.target.value)} placeholder="치수불량 등..." />
            </div>
          </div>
        )}
        <div className="modal-footer">
          <button className="btn btn-outline" onClick={onClose}>취소</button>
          {(+form.fail_qty === 0 || autoJudge === '합격') ? (
            <button className="btn btn-primary"
              style={{ background: '#16a34a', borderColor: '#16a34a' }}
              onClick={() => { set('disposal', '보류'); submit() }}>
              ✅ 합격 처리
            </button>
          ) : (
            <button className="btn btn-primary" onClick={submit}>불합격 등록</button>
          )}
        </div>
      </div>
    </div>
  )
}
const STD_STATUS_BADGE = { '작성중': 'badge-gray', '승인완료': 'badge-green', '폐기': 'badge-red' }

function StandardModal({ editStd, onClose, onSaved }) {
  const [partners, setPartners] = useState([])
  const [items, setItems] = useState([])
  const [form, setForm] = useState({
    part_no: editStd?.part_no || '',
    partner_id: editStd?.partner_id || '',
    drawing_no: editStd?.drawing_no || '',
    drawing_rev: editStd?.drawing_rev || '',
    sampling_level: editStd?.sampling_level || 'II',
    aql: editStd?.aql ?? 1.0,
    note: editStd?.note || '',
    effective_date: editStd?.effective_date || '',
  })
  const [stdItems, setStdItems] = useState(
    editStd?.items?.map(i => ({ ...i })) || [{ item_name: '', unit: 'mm', spec_nominal: '', spec_upper: '', spec_lower: '', is_critical: false, is_special: false, method: '', equipment: '', frequency: '매회', sort_order: 0 }]
  )
  const [allItems, setAllItems] = useState([])

  useEffect(() => {
    api.get('/master/partners').then(r => setPartners(r.data)).catch(() => {})
    api.get('/master/items').then(r => setAllItems(r.data)).catch(() => {})
  }, [])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const setItem = (idx, k, v) => setStdItems(arr => arr.map((r, i) => i === idx ? { ...r, [k]: v } : r))
  const addItem = () => setStdItems(arr => [...arr, { item_name: '', unit: 'mm', spec_nominal: '', spec_upper: '', spec_lower: '', is_critical: false, is_special: false, method: '', equipment: '', frequency: '매회', sort_order: arr.length }])
  const removeItem = (idx) => setStdItems(arr => arr.filter((_, i) => i !== idx))

  const submit = async () => {
    const payload = {
      ...form,
      aql: +form.aql,
      effective_date: form.effective_date || null,
      items: stdItems.map((it, i) => ({
        item_name: it.item_name, unit: it.unit,
        spec_nominal: it.spec_nominal !== '' ? +it.spec_nominal : null,
        spec_upper: it.spec_upper !== '' ? +it.spec_upper : null,
        spec_lower: it.spec_lower !== '' ? +it.spec_lower : null,
        is_critical: it.is_critical, is_special: it.is_special,
        method: it.method, equipment: it.equipment,
        frequency: it.frequency || '매회',
        sort_order: i,
      }))
    }
    try {
      if (editStd) {
        await api.post(`/quality/standards/${editStd.id}/revise`, payload)
      } else {
        await api.post('/quality/standards', payload)
      }
      onSaved()
    } catch (e) {
      alert(e.response?.data?.detail || '저장 실패')
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal modal-lg" style={{ maxWidth: 900, maxHeight: '90vh', overflowY: 'auto' }}>
        <h3>{editStd ? `개정 — ${editStd.std_no} Rev.${editStd.std_rev}` : '검사기준 등록'}</h3>
        <div className="grid-2">
          <div className="form-group">
            <label>품번 *</label>
            <SearchableSelect
              value={form.part_no}
              onChange={v => set('part_no', v)}
              options={allItems.map(i => ({ value: i.part_no, label: `${i.part_no} — ${i.name}` }))}
              placeholder="선택"
            />
          </div>
          <div className="form-group">
            <label>협력업체 (없으면 전사공통)</label>
            <select value={form.partner_id} onChange={e => set('partner_id', e.target.value)}>
              <option value="">전사공통</option>
              {partners.map(p => <option key={p.partner_id} value={p.partner_id}>{p.name}</option>)}
            </select>
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group"><label>도면번호</label><input value={form.drawing_no} onChange={e => set('drawing_no', e.target.value)} /></div>
          <div className="form-group"><label>도면개정</label><input value={form.drawing_rev} onChange={e => set('drawing_rev', e.target.value)} placeholder="A, B, 01..." /></div>
        </div>
        <div className="grid-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="form-group">
            <label>샘플링 레벨 (ISO 2859-1)</label>
            <select value={form.sampling_level} onChange={e => set('sampling_level', e.target.value)}>
              {['I','II','III'].map(l => <option key={l}>{l}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>AQL</label>
            <select value={form.aql} onChange={e => set('aql', e.target.value)}>
              {AQL_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group"><label>적용일</label><input type="date" value={form.effective_date} onChange={e => set('effective_date', e.target.value)} /></div>
          <div className="form-group"><label>비고</label><input value={form.note} onChange={e => set('note', e.target.value)} /></div>
        </div>

        <div style={{ borderTop: '1px solid var(--border)', marginTop: 12, paddingTop: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span className="section-title">검사항목</span>
            <button className="btn btn-sm btn-outline" onClick={addItem}>＋ 항목 추가</button>
          </div>
          {stdItems.map((it, idx) => (
            <div key={idx} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '8px 12px', marginBottom: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <div className="form-group" style={{ flex: '2 1 160px', marginBottom: 4 }}>
                  <label style={{ fontSize: 11 }}>항목명 *</label>
                  <input value={it.item_name} onChange={e => setItem(idx, 'item_name', e.target.value)} placeholder="외관, 치수A..." />
                </div>
                <div className="form-group" style={{ flex: '1 1 60px', marginBottom: 4 }}>
                  <label style={{ fontSize: 11 }}>단위</label>
                  <input value={it.unit} onChange={e => setItem(idx, 'unit', e.target.value)} style={{ width: 60 }} />
                </div>
                <div className="form-group" style={{ flex: '1 1 70px', marginBottom: 4 }}>
                  <label style={{ fontSize: 11 }}>기준값</label>
                  <input type="number" value={it.spec_nominal} onChange={e => setItem(idx, 'spec_nominal', e.target.value)} />
                </div>
                <div className="form-group" style={{ flex: '1 1 70px', marginBottom: 4 }}>
                  <label style={{ fontSize: 11 }}>상한</label>
                  <input type="number" value={it.spec_upper} onChange={e => setItem(idx, 'spec_upper', e.target.value)} />
                </div>
                <div className="form-group" style={{ flex: '1 1 70px', marginBottom: 4 }}>
                  <label style={{ fontSize: 11 }}>하한</label>
                  <input type="number" value={it.spec_lower} onChange={e => setItem(idx, 'spec_lower', e.target.value)} />
                </div>
                <div className="form-group" style={{ flex: '2 1 120px', marginBottom: 4 }}>
                  <label style={{ fontSize: 11 }}>검사방법</label>
                  <input value={it.method} onChange={e => setItem(idx, 'method', e.target.value)} placeholder="버니어캘리퍼스..." />
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', paddingTop: 18 }}>
                  <label style={{ fontSize: 11, display: 'flex', gap: 4, alignItems: 'center', cursor: 'pointer' }}>
                    <input type="checkbox" checked={it.is_critical} onChange={e => setItem(idx, 'is_critical', e.target.checked)} />
                    중요
                  </label>
                  <label style={{ fontSize: 11, display: 'flex', gap: 4, alignItems: 'center', cursor: 'pointer' }}>
                    <input type="checkbox" checked={it.is_special} onChange={e => setItem(idx, 'is_special', e.target.checked)} />
                    특별
                  </label>
                  <button className="btn btn-sm btn-danger" style={{ fontSize: 11 }} onClick={() => removeItem(idx)}>삭제</button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="modal-footer">
          <button className="btn btn-outline" onClick={onClose}>취소</button>
          <button className="btn btn-primary" onClick={submit}>{editStd ? '개정 저장' : '등록'}</button>
        </div>
      </div>
    </div>
  )
}

function ClaimModal({ onClose, onSaved }) {
  const [partners, setPartners] = useState([])
  const [items, setItems] = useState([])
  const [form, setForm] = useState({
    partner_id: '', part_no: '', occur_date: '', defect_type: '', defect_qty: '',
    m4_category: 'Material(자재)', why1: '', why2: '', why3: '', why4: '', why5: '',
    corrective_action: '', preventive_action: '',
  })

  useEffect(() => {
    api.get('/master/partners').then(r => setPartners(r.data))
    api.get('/master/items').then(r => setItems(r.data))
  }, [])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const submit = async () => {
    await api.post('/quality/claims', { ...form, defect_qty: +form.defect_qty })
    onSaved()
  }

  return (
    <div className="modal-overlay">
      <div className="modal modal-lg">
        <h3>품질 클레임 등록</h3>
        <div className="grid-2">
          <div className="form-group">
            <label>외주처/고객</label>
            <select value={form.partner_id} onChange={e => set('partner_id', e.target.value)}>
              <option value="">선택</option>
              {partners.map(p => <option key={p.partner_id} value={p.partner_id}>{p.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>품번</label>
            <SearchableSelect
              value={form.part_no}
              onChange={v => set('part_no', v)}
              options={items.map(i => ({ value: i.part_no, label: `${i.part_no} — ${i.name}` }))}
              placeholder="선택"
            />
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group"><label>발생일</label><input type="date" value={form.occur_date} onChange={e => set('occur_date', e.target.value)} /></div>
          <div className="form-group"><label>불량수량</label><input type="number" value={form.defect_qty} onChange={e => set('defect_qty', e.target.value)} /></div>
        </div>
        <div className="grid-2">
          <div className="form-group"><label>불량유형</label><input value={form.defect_type} onChange={e => set('defect_type', e.target.value)} placeholder="치수불량, 외관불량…" /></div>
          <div className="form-group">
            <label>4M 구분</label>
            <select value={form.m4_category} onChange={e => set('m4_category', e.target.value)}>
              <option>Material(자재)</option>
              <option>Machine(설비)</option>
              <option>Method(방법)</option>
              <option>Man(작업자)</option>
            </select>
          </div>
        </div>
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, marginTop: 4 }}>
          <div className="section-title">5WHY 분석</div>
          {[1,2,3,4,5].map(n => (
            <div className="form-group" key={n}>
              <label>WHY {n}</label>
              <input value={form[`why${n}`]} onChange={e => set(`why${n}`, e.target.value)} />
            </div>
          ))}
        </div>
        <div className="form-group"><label>시정조치</label><textarea rows={2} value={form.corrective_action} onChange={e => set('corrective_action', e.target.value)} /></div>
        <div className="form-group"><label>재발방지</label><textarea rows={2} value={form.preventive_action} onChange={e => set('preventive_action', e.target.value)} /></div>
        <div className="modal-footer">
          <button className="btn btn-outline" onClick={onClose}>취소</button>
          <button className="btn btn-primary" onClick={submit}>저장</button>
        </div>
      </div>
    </div>
  )
}

function LossPanel() {
  const today = new Date()
  const ym = today.toISOString().slice(0, 7)
  const [start, setStart] = useState(ym + '-01')
  const [end, setEnd] = useState(today.toISOString().slice(0, 10))
  const [data, setData] = useState(null)
  const [byPart, setByPart] = useState([])
  const [loading, setLoading] = useState(false)
  const [viewMode, setViewMode] = useState('type') // 'type' | 'part'

  const load = () => {
    setLoading(true)
    Promise.all([
      api.get('/mes/loss-analysis', { params: { start, end } }),
      api.get('/mes/loss-by-part', { params: { start, end } }),
    ]).then(([r1, r2]) => {
      setData(r1.data)
      setByPart(r2.data)
    }).catch(() => {}).finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  const fmt = (n) => n == null ? '—' : Math.round(n).toLocaleString()
  const fmtRate = (n) => n == null ? '—' : n.toFixed(2) + '%'

  const summary = data?.summary
  const rows = viewMode === 'type' ? (data?.by_defect_type || []) : byPart

  return (
    <div>
      <div className="erp-panel" style={{marginBottom:8}}>
        <div className="erp-actions" style={{flexWrap:'wrap',gap:8}}>
          <div style={{display:'flex',gap:6,alignItems:'center'}}>
            <label style={{fontSize:12,color:'var(--text-sm)'}}>기간</label>
            <input type="date" value={start} onChange={e=>setStart(e.target.value)} style={{fontSize:12,padding:'3px 6px'}} />
            <span style={{fontSize:12}}>~</span>
            <input type="date" value={end} onChange={e=>setEnd(e.target.value)} style={{fontSize:12,padding:'3px 6px'}} />
            <button className="btn btn-sm btn-primary" onClick={load} disabled={loading}>조회</button>
          </div>
          <div style={{display:'flex',gap:4}}>
            {[['type','불량유형별'],['part','품번별']].map(([v,l])=>(
              <button key={v} className={`qdate-btn${viewMode===v?' active':''}`} style={{fontSize:12}} onClick={()=>setViewMode(v)}>{l}</button>
            ))}
          </div>
        </div>
      </div>

      {summary && (
        <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:8,marginBottom:12}}>
          <div className="erp-panel" style={{padding:12,textAlign:'center'}}>
            <div style={{fontSize:11,color:'var(--text-sm)',marginBottom:4}}>총 불량금액</div>
            <div style={{fontSize:18,fontWeight:700,color:'var(--danger)'}}>{fmt(summary.total_defect_cost)}원</div>
          </div>
          <div className="erp-panel" style={{padding:12,textAlign:'center'}}>
            <div style={{fontSize:11,color:'var(--text-sm)',marginBottom:4}}>총 생산금액</div>
            <div style={{fontSize:18,fontWeight:700}}>{fmt(summary.total_production_cost)}원</div>
          </div>
          <div className="erp-panel" style={{padding:12,textAlign:'center'}}>
            <div style={{fontSize:11,color:'var(--text-sm)',marginBottom:4}}>전체 로스율</div>
            <div style={{fontSize:18,fontWeight:700,color:summary.overall_loss_rate>5?'var(--danger)':summary.overall_loss_rate>2?'var(--warning)':'var(--success)'}}>
              {fmtRate(summary.overall_loss_rate)}
            </div>
          </div>
        </div>
      )}

      <div className="result-bar">
        <span className="result-bar-title">{viewMode==='type'?'불량유형별 집계':'품번별 집계'}</span>
        <span className="result-bar-count">{rows.length}건</span>
      </div>
      <div className="table-wrap">
        {viewMode === 'type' ? (
          <table>
            <thead><tr>
              <th>불량유형</th><th>불량수량</th><th>불량금액(원)</th>
              <th>생산금액(원)</th><th>로스율</th><th>구성비</th><th>품번수</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={7} className="empty">{loading?'조회 중…':'데이터 없음 (MES 엑셀 업로드 후 자동 계산됩니다)'}</td></tr>}
              {rows.map((r,i) => (
                <tr key={r.defect_type}>
                  <td style={{fontWeight:i<3?600:400}}>{r.defect_type}</td>
                  <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{r.total_defect_qty?.toLocaleString()}</td>
                  <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums',color:'var(--danger)'}}>{fmt(r.total_defect_cost)}</td>
                  <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{fmt(r.total_production_cost)}</td>
                  <td>
                    <span className={`badge ${r.loss_rate==null?'badge-gray':r.loss_rate>5?'badge-red':r.loss_rate>2?'badge-amber':'badge-green'}`}>
                      {fmtRate(r.loss_rate)}
                    </span>
                  </td>
                  <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{r.share_rate?.toFixed(1)}%</td>
                  <td style={{textAlign:'right'}}>{r.part_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table>
            <thead><tr>
              <th>품번</th><th>품명</th><th>불량수량</th><th>불량금액(원)</th>
              <th>생산금액(원)</th><th>로스율</th><th>불량유형수</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={7} className="empty">{loading?'조회 중…':'데이터 없음'}</td></tr>}
              {rows.map(r => (
                <tr key={r.part_no}>
                  <td style={{fontFamily:'monospace',fontSize:11}}>{r.part_no}</td>
                  <td style={{fontSize:12}}>{r.part_name || '—'}</td>
                  <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{r.total_defect_qty?.toLocaleString()}</td>
                  <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums',color:'var(--danger)'}}>{fmt(r.total_defect_cost)}</td>
                  <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{fmt(r.total_production_cost)}</td>
                  <td>
                    <span className={`badge ${r.loss_rate==null?'badge-gray':r.loss_rate>5?'badge-red':r.loss_rate>2?'badge-amber':'badge-green'}`}>
                      {fmtRate(r.loss_rate)}
                    </span>
                  </td>
                  <td style={{textAlign:'right'}}>{r.defect_type_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

const STATUS_BADGE = { '접수': 'badge-blue', '조사중': 'badge-amber', '완료': 'badge-green', '보류': 'badge-gray' }
const APPR_BADGE = {
  '작성중': 'badge-gray', '승인대기': 'badge-amber',
  '반려': 'badge-red', '승인완료': 'badge-blue', '최종확정': 'badge-green',
}

export function DrawingLookupPanel({ items }) {
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const [pdfUrl, setPdfUrl] = useState(null)
  const [loading, setLoading] = useState(false)
  const [notFound, setNotFound] = useState(false)

  const all = (items || []).filter(i =>
    !search ||
    i.part_no.toLowerCase().includes(search.toLowerCase()) ||
    i.name.toLowerCase().includes(search.toLowerCase())
  )
  const filtered = all.slice(0, search ? 500 : 200)

  const loadDrawing = async (item) => {
    setSelected(item)
    setLoading(true)
    setNotFound(false)
    if (pdfUrl) URL.revokeObjectURL(pdfUrl)
    setPdfUrl(null)
    try {
      const resp = await api.get(`/master/item-drawings/${item.part_no}`, { responseType: 'blob' })
      setPdfUrl(URL.createObjectURL(resp.data))
    } catch (e) {
      if (e.response?.status === 404) setNotFound(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: 14, alignItems: 'start' }}>
      {/* 좌측 검색 패널 */}
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', background: '#f8fafc' }}>
          <span style={{ fontWeight: 700, fontSize: 12 }}>품번 / 품명 검색</span>
        </div>
        <div style={{ padding: '8px 10px' }}>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="품번 또는 품명 입력..."
            style={{ width: '100%', padding: '6px 10px', border: '1px solid var(--border)', borderRadius: 4, fontSize: 12, boxSizing: 'border-box' }}
            autoFocus
          />
          <div style={{ fontSize: 10, color: 'var(--text-sm)', marginTop: 4, textAlign: 'right' }}>
            {all.length !== filtered.length
              ? `${all.length}건 중 ${filtered.length}건 표시`
              : `전체 ${all.length}건`}
          </div>
        </div>
        <div style={{ maxHeight: 560, overflowY: 'auto' }}>
          {filtered.length === 0 && (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-sm)', fontSize: 12 }}>검색 결과 없음</div>
          )}
          {filtered.map(i => (
            <div
              key={i.part_no}
              onClick={() => loadDrawing(i)}
              style={{
                padding: '8px 14px', cursor: 'pointer',
                borderBottom: '1px solid var(--border)',
                background: selected?.part_no === i.part_no ? '#eff6ff' : 'transparent',
                borderLeft: selected?.part_no === i.part_no ? '3px solid var(--primary)' : '3px solid transparent',
                transition: 'background 0.1s',
              }}
              onMouseEnter={e => { if (selected?.part_no !== i.part_no) e.currentTarget.style.background = '#f8fafc' }}
              onMouseLeave={e => { if (selected?.part_no !== i.part_no) e.currentTarget.style.background = 'transparent' }}
            >
              <div style={{ fontSize: 12, fontWeight: 600, fontFamily: 'monospace', color: 'var(--primary)' }}>{i.part_no}</div>
              <div style={{ fontSize: 11, color: 'var(--text-sm)', marginTop: 2 }}>{i.name}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 우측 PDF 뷰어 */}
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, minHeight: 620 }}>
        {!selected && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 620, flexDirection: 'column', gap: 10, color: 'var(--text-sm)' }}>
            <span style={{ fontSize: 56 }}>📐</span>
            <span style={{ fontSize: 14 }}>좌측에서 품번을 선택하세요</span>
          </div>
        )}
        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 620, color: 'var(--text-sm)', fontSize: 13 }}>
            도면 로딩 중...
          </div>
        )}
        {notFound && !loading && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 620, flexDirection: 'column', gap: 10, color: 'var(--text-sm)' }}>
            <span style={{ fontSize: 56 }}>📭</span>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{selected?.part_no}</div>
              <div style={{ fontSize: 12, marginTop: 4 }}>등록된 도면이 없습니다</div>
            </div>
          </div>
        )}
        {pdfUrl && !loading && (
          <>
            <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#f8fafc', borderRadius: '8px 8px 0 0' }}>
              <span style={{ fontWeight: 700, fontSize: 13 }}>📄 {selected?.part_no} — {selected?.name}</span>
              <a href={pdfUrl} download={`${selected?.part_no}.pdf`} className="btn btn-sm btn-outline" style={{ fontSize: 11 }}>⬇ 다운로드</a>
            </div>
            <iframe src={pdfUrl} style={{ width: '100%', height: 700, border: 'none', borderRadius: '0 0 8px 8px' }} title={`${selected?.part_no} 도면`} />
          </>
        )}
      </div>
    </div>
  )
}

function QualityReportPanel() {
  const now = new Date()
  const [ym, setYm] = useState(`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`)
  const [vda, setVda] = useState(null)
  const [iatfData, setIatfData] = useState(null)
  const [improvements, setImprovements] = useState([])
  const [loading, setLoading] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [taskForm, setTaskForm] = useState({ open: false, title: '', source_category: '공정불량', root_cause: '', action_plan: '', target_dept: '', target_date: '' })
  const [savingTask, setSavingTask] = useState(false)

  const ymParts = ym.split('-')
  const y = Number(ymParts[0])
  const m = Number(ymParts[1])

  const handlePptDownload = async () => {
    setDownloading(true)
    try { await downloadQualityReport(vda, iatfData, `${y}년 ${m}월`) } finally { setDownloading(false) }
  }

  const loadVda = () => {
    setLoading(true)
    Promise.all([
      api.get(`/quality/vda-analysis?year=${y}&month=${m}`).then(r => setVda(r.data)).catch(() => setVda(null)),
      api.get(`/quality-adv/iatf-summary?year=${y}&month=${m}`).then(r => setIatfData(r.data)).catch(() => setIatfData(null)),
      api.get(`/improvement?year=${y}&month=${m}&source_module=quality`).then(r => setImprovements(r.data)).catch(() => setImprovements([])),
    ]).finally(() => setLoading(false))
  }

  useEffect(() => { loadVda() }, [ym])

  const handleSaveTask = async () => {
    if (!taskForm.title.trim()) return
    setSavingTask(true)
    try {
      await api.post('/improvement', { year: y, month: m, source_module: 'quality', source_category: taskForm.source_category, title: taskForm.title, root_cause: taskForm.root_cause || null, action_plan: taskForm.action_plan || null, target_dept: taskForm.target_dept || null, target_date: taskForm.target_date || null })
      setTaskForm({ open: false, title: '', source_category: '공정불량', root_cause: '', action_plan: '', target_dept: '', target_date: '' })
      api.get(`/improvement?year=${y}&month=${m}&source_module=quality`).then(r => setImprovements(r.data)).catch(() => {})
    } catch { alert('등록 실패') } finally { setSavingTask(false) }
  }

  const insightColor = lvl => lvl === 'critical' ? '#dc2626' : lvl === 'warn' ? '#d97706' : '#1d4ed8'
  const insightBg = lvl => lvl === 'critical' ? '#fef2f2' : lvl === 'warn' ? '#fffbeb' : '#eff6ff'

  const SectionHeader = ({ num, title, sub }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '24px 0 12px', borderBottom: '2px solid #1e3a5f', paddingBottom: 6 }}>
      <span style={{ background: '#1e3a5f', color: '#fff', borderRadius: '50%', width: 22, height: 22, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, flexShrink: 0 }}>{num}</span>
      <span style={{ fontWeight: 800, fontSize: 14, color: '#1e3a5f' }}>{title}</span>
      {sub && <span style={{ fontSize: 11, color: '#64748b', marginLeft: 4 }}>{sub}</span>}
    </div>
  )

  const KPI = ({ label, value, color, sub }) => (
    <div style={{ background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 8, padding: '12px 16px', minWidth: 130, flex: 1 }}>
      <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, marginBottom: 4, textTransform: 'uppercase' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: color || '#1e3a5f' }}>{value}</div>
      {sub && <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 3 }}>{sub}</div>}
    </div>
  )

  const ds = vda?.defect_summary
  const insp = vda?.incoming_inspection
  const clm = vda?.claims
  const insights = vda?.auto_insights || []

  return (
    <div style={{ padding: '0 0 40px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 700, fontSize: 15 }}>공정·공급망 품질 보고서</span>
        <input type="month" value={ym} onChange={e => setYm(e.target.value)}
          style={{ border: '1px solid var(--border)', borderRadius: 4, padding: '4px 8px', fontSize: 13 }} />
        <button onClick={async () => {
            if (!window.confirm('품목 마스터 C/T 기준으로 기존 불량 레코드 공수 로스를 일괄 재계산합니다.\n계속할까요?')) return
            try {
              const r = await api.post('/quality/defect-reg/recalc-labor-loss')
              alert(`재계산 완료: ${r.data.updated}건 업데이트 (전체 ${r.data.total}건)`)
              loadVda()
            } catch { alert('재계산 실패') }
          }}
          style={{ padding: '5px 12px', fontSize: 12, background: '#f59e0b', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
          ⟳ 공수 로스 재계산
        </button>
        <button onClick={handlePptDownload} disabled={downloading || loading || !vda}
          style={{ marginLeft: 'auto', padding: '5px 14px', fontSize: 12, fontWeight: 700,
            background: downloading ? '#94a3b8' : '#1e3a5f', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
          {downloading ? '생성 중...' : '📊 PPT 다운로드'}
        </button>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>로딩 중...</div>
      ) : !vda ? (
        <div style={{ textAlign: 'center', color: '#94a3b8', padding: 40 }}>데이터가 없습니다.</div>
      ) : (<>

        {/* ── SECTION 1: 공정/출하 불량 ───────────── */}
        <SectionHeader num="1" title="공정 / 출하 불량 현황" sub="공정 불량 분석" />
        <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
          <KPI label="총 불량수량" value={`${(ds?.total_defect_qty || 0).toLocaleString()} EA`}
            color={(ds?.total_defect_qty || 0) === 0 ? '#059669' : '#dc2626'} />
          <KPI label="제품비 로스" value={`${Math.round((ds?.total_loss_cost || 0) / 10000).toLocaleString()}만원`}
            color={(ds?.total_loss_cost || 0) === 0 ? '#059669' : '#dc2626'} sub="불량수량 × 단가" />
          <KPI label="공수 로스" value={`${(ds?.total_labor_loss_min || 0).toLocaleString()}분`}
            color={(ds?.total_labor_loss_min || 0) === 0 ? '#059669' : '#b45309'}
            sub={`${Math.floor((ds?.total_labor_loss_min||0)/60)}h ${Math.round((ds?.total_labor_loss_min||0)%60)}m`} />
          <KPI label="불량유형 수" value={`${ds?.by_type?.length || 0}종`} color="#1e3a5f" />
        </div>

        {ds?.by_type?.length > 0 ? (
          <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 14, marginBottom: 14 }}>
            <div style={{ fontWeight: 700, fontSize: 12, color: '#1e3a5f', marginBottom: 10 }}>불량유형별 파레토 분석</div>
            <div className="table-wrap">
              <table>
                <thead><tr>
                  <th>불량유형</th><th>공정구분</th>
                  <th style={{ textAlign: 'right' }}>불량수량</th>
                  <th style={{ textAlign: 'right' }}>비중</th>
                  <th style={{ textAlign: 'right' }}>누적비율</th>
                  <th style={{ textAlign: 'right' }}>제품비 로스</th>
                  <th style={{ textAlign: 'right' }}>공수 로스</th>
                </tr></thead>
                <tbody>
                  {ds.by_type.map((t, i) => (
                    <tr key={i}>
                      <td><b>{t.defect_type}</b></td>
                      <td>{t.inspect_type}</td>
                      <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 700 }}>{t.defect_qty.toLocaleString()}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
                          <div style={{ width: 60, height: 8, background: '#e2e8f0', borderRadius: 4, overflow: 'hidden' }}>
                            <div style={{ width: `${t.share_pct}%`, height: '100%', background: t.cumulative_rate <= 80 ? '#dc2626' : '#d97706', borderRadius: 4 }} />
                          </div>
                          <span style={{ fontWeight: 700, color: t.cumulative_rate <= 80 ? '#dc2626' : '#64748b' }}>{t.share_pct}%</span>
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', color: '#94a3b8' }}>{t.cumulative_rate}%</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: t.loss_cost > 0 ? '#dc2626' : '#64748b' }}>
                        {t.loss_cost > 0 ? Math.round(t.loss_cost / 10000).toLocaleString() + '만원' : '-'}
                      </td>
                      <td style={{ textAlign: 'right', color: (t.labor_loss_min||0) > 0 ? '#b45309' : '#64748b' }}>
                        {(t.labor_loss_min||0) > 0 ? `${t.labor_loss_min}분` : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div style={{ background: '#f8fafc', borderRadius: 8, padding: 16, marginBottom: 14, color: '#94a3b8', textAlign: 'center' }}>이 기간 불량 등록 없음</div>
        )}

        {ds?.top_parts?.length > 0 && (
          <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 14, marginBottom: 8 }}>
            <div style={{ fontWeight: 700, fontSize: 12, color: '#1e3a5f', marginBottom: 10 }}>로스비용 TOP 5 품번</div>
            <div className="table-wrap">
              <table>
                <thead><tr>
                  <th>품번</th><th>품명</th>
                  <th style={{ textAlign: 'right' }}>불량수량</th>
                  <th style={{ textAlign: 'right' }}>로스비용</th>
                </tr></thead>
                <tbody>
                  {ds.top_parts.map((p, i) => (
                    <tr key={i}>
                      <td><b>{p.part_no}</b></td>
                      <td>{p.part_name || '-'}</td>
                      <td style={{ textAlign: 'right', color: '#dc2626' }}>{p.defect_qty.toLocaleString()}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: p.loss_cost > 0 ? '#dc2626' : '#64748b' }}>
                        {p.loss_cost > 0 ? Math.round(p.loss_cost / 10000).toLocaleString() + '만원' : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── SECTION 2: 입고검사 불합격 ──────────── */}
        <SectionHeader num="2" title="입고검사 불합격 현황" sub="협력사 품질 관리" />
        <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
          <KPI label="전체 검사건수" value={`${insp?.total_count || 0}건`} color="#1e3a5f" />
          <KPI label="불합격 건수" value={`${insp?.fail_count || 0}건`}
            color={(insp?.fail_count || 0) === 0 ? '#059669' : '#dc2626'} />
          <KPI label="입고 합격률" value={insp?.pass_rate != null ? `${insp.pass_rate}%` : '-'}
            color={insp?.pass_rate == null ? '#94a3b8' : insp.pass_rate >= 95 ? '#059669' : insp.pass_rate >= 90 ? '#d97706' : '#dc2626'}
            sub="목표: 95% 이상" />
        </div>

        {insp?.fail_by_partner?.length > 0 ? (
          <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 14, marginBottom: 8 }}>
            <div style={{ fontWeight: 700, fontSize: 12, color: '#1e3a5f', marginBottom: 10 }}>협력사별 불합격 현황 (외주처 개선요청 대상)</div>
            <div className="table-wrap">
              <table>
                <thead><tr>
                  <th>협력사</th>
                  <th style={{ textAlign: 'right' }}>불합격건수</th>
                  <th style={{ textAlign: 'right' }}>불합격수량</th>
                  <th>불량 내용</th>
                </tr></thead>
                <tbody>
                  {insp.fail_by_partner.map((p, i) => (
                    <tr key={i}>
                      <td><b>{p.partner_name}</b></td>
                      <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 700 }}>{p.fail_count}건</td>
                      <td style={{ textAlign: 'right' }}>{(p.total_fail_qty || 0).toLocaleString()}</td>
                      <td style={{ fontSize: 11, color: '#64748b' }}>{p.defect_notes?.slice(0, 2).join(' / ') || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: 14, marginBottom: 14, color: '#059669', textAlign: 'center', fontWeight: 700 }}>
            불합격 없음 — 모든 입고검사 합격
          </div>
        )}

        {/* ── SECTION 3: 클레임 현황 ───────────────── */}
        <SectionHeader num="3" title="클레임 현황 (고객 실패비용)" sub="고객 만족도 관리" />
        <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
          <KPI label="총 클레임" value={`${clm?.total || 0}건`}
            color={(clm?.total || 0) === 0 ? '#059669' : '#dc2626'} />
          {Object.entries(clm?.by_status || {}).map(([st, cnt]) => (
            <KPI key={st} label={st} value={`${cnt}건`}
              color={st === '완료' ? '#059669' : st === '접수' ? '#1d4ed8' : '#d97706'} />
          ))}
        </div>

        {clm?.by_customer?.length > 0 ? (
          <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 14, marginBottom: 8 }}>
            <div style={{ fontWeight: 700, fontSize: 12, color: '#1e3a5f', marginBottom: 10 }}>고객사별 클레임 현황</div>
            <div className="table-wrap">
              <table>
                <thead><tr>
                  <th>고객사</th>
                  <th style={{ textAlign: 'right' }}>클레임수</th>
                  <th>처리 현황</th>
                </tr></thead>
                <tbody>
                  {clm.by_customer.map((c, i) => (
                    <tr key={i}>
                      <td><b>{c.partner_name}</b></td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#dc2626' }}>{c.count}건</td>
                      <td>
                        {Object.entries(c.status_map || {}).map(([st, n]) => (
                          <span key={st} className={`badge ${st === '완료' ? 'badge-green' : st === '접수' ? 'badge-blue' : 'badge-amber'}`}
                            style={{ marginRight: 4 }}>{st} {n}</span>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: 14, marginBottom: 14, color: '#059669', textAlign: 'center', fontWeight: 700 }}>
            이 기간 클레임 없음
          </div>
        )}

        {/* ── SECTION 4: ERP 자동진단 ──────────────── */}
        <SectionHeader num="4" title="ERP 자동진단" sub="워스트 / 베스트 선정 및 개선사항" />
        {insights.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 8 }}>
            {insights.map((ins, i) => (
              <div key={i} style={{ background: insightBg(ins.level), border: `1px solid ${insightColor(ins.level)}40`, borderLeft: `4px solid ${insightColor(ins.level)}`, borderRadius: 8, padding: '12px 16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span style={{ background: insightColor(ins.level), color: '#fff', fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 4 }}>
                    {ins.level === 'critical' ? '🔴 긴급' : ins.level === 'warn' ? '🟡 주의' : '🔵 정보'}
                  </span>
                  <span style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>{ins.category}</span>
                </div>
                <div style={{ fontWeight: 700, fontSize: 13, color: insightColor(ins.level), marginBottom: 4 }}>{ins.title}</div>
                <div style={{ fontSize: 12, color: '#475569', marginBottom: 6 }}>{ins.detail}</div>
                <div style={{ fontSize: 11, color: '#64748b', background: 'rgba(255,255,255,0.6)', padding: '5px 10px', borderRadius: 4, borderLeft: '3px solid #94a3b8' }}>
                  💡 {ins.suggestion}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ background: '#f8fafc', borderRadius: 8, padding: 16, marginBottom: 14, color: '#94a3b8', textAlign: 'center' }}>자동진단 항목 없음 (데이터 부족)</div>
        )}

        {/* ── SECTION 5: PPM 지수 + 3개월 추이 ───── */}
        <SectionHeader num="5" title="PPM 지수 / 월별 품질 추이" sub="출하불량 PPM · 3개월 추이" />
        {vda?.ppm_data && (() => {
          const ppm = vda.ppm_data
          const trend = vda.trend || []
          return (
            <div style={{ marginBottom: 14 }}>
              {/* PPM KPI 카드 */}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                <div style={{ flex: 1, minWidth: 130, background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>총 출하수량</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#1e3a5f' }}>{(ppm.total_ship_qty||0).toLocaleString()} EA</div>
                </div>
                <div style={{ flex: 1, minWidth: 130, background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>출하불량 PPM</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: ppm.outgoing_ppm > 100 ? '#dc2626' : ppm.outgoing_ppm > 0 ? '#d97706' : '#059669' }}>
                    {ppm.outgoing_ppm != null ? ppm.outgoing_ppm.toLocaleString() : '-'}
                  </div>
                  <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>목표: 100 PPM 이하</div>
                </div>
                <div style={{ flex: 1, minWidth: 130, background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>공정불량 수량</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#374151' }}>{(ppm.process_defect_qty||0).toLocaleString()} EA</div>
                </div>
                <div style={{ flex: 1, minWidth: 130, background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>클레임 건수</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: ppm.claim_count > 0 ? '#dc2626' : '#059669' }}>{ppm.claim_count}건</div>
                </div>
              </div>
              {/* 3개월 추이 테이블 */}
              {trend.length > 0 && (
                <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 14 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, color: '#1e3a5f', marginBottom: 10 }}>3개월 품질 추이</div>
                  <div className="table-wrap">
                    <table>
                      <thead><tr>
                        <th>월</th>
                        <th style={{ textAlign: 'right' }}>불량수량</th>
                        <th style={{ textAlign: 'right' }}>출하수량</th>
                        <th style={{ textAlign: 'right' }}>불량률</th>
                        <th style={{ textAlign: 'right' }}>PPM</th>
                        <th style={{ textAlign: 'right' }}>클레임</th>
                        <th style={{ textAlign: 'right' }}>불합격검사</th>
                      </tr></thead>
                      <tbody>
                        {trend.map((t, i) => {
                          const isLast = i === trend.length - 1
                          const ppmColor = t.ppm > 100 ? '#dc2626' : t.ppm > 0 ? '#d97706' : '#059669'
                          return (
                            <tr key={i} style={{ background: isLast ? '#eff6ff' : i % 2 === 1 ? '#f8fafc' : '#fff', fontWeight: isLast ? 700 : 400 }}>
                              <td>{t.label}</td>
                              <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{(t.defect_qty||0).toLocaleString()}</td>
                              <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{(t.ship_qty||0).toLocaleString()}</td>
                              <td style={{ textAlign: 'right' }}>{t.defect_rate_pct}%</td>
                              <td style={{ textAlign: 'right', fontWeight: 700, color: ppmColor }}>{t.ppm?.toLocaleString() || '-'}</td>
                              <td style={{ textAlign: 'right', color: t.claim_count > 0 ? '#dc2626' : '#374151' }}>{t.claim_count}건</td>
                              <td style={{ textAlign: 'right', color: t.fail_inspection > 0 ? '#d97706' : '#374151' }}>{t.fail_inspection}건</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )
        })()}

        {/* ── SECTION 6: IATF 16949 현황 ─────────── */}
        {iatfData && (<>
          <SectionHeader num="6" title="품질시스템 운영 현황" sub="SPC · 교정 · 감사 · PPAP · MSA" />

          {/* SPC / Cpk */}
          <div style={{ fontWeight: 700, fontSize: 12, color: '#1e3a5f', marginBottom: 8 }}>SPC / Cpk 현황</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <KPI label="활성 관리도" value={`${iatfData.spc.total_active}개`} color="#1e3a5f" />
            <KPI label="Cpk ≥ 1.33" value={`${iatfData.spc.cpk_ok}건`} color="#059669" sub="공정 능력 충분" />
            <KPI label="1.0 ≤ Cpk < 1.33" value={`${iatfData.spc.cpk_warn}건`} color="#d97706" sub="개선 필요" />
            <KPI label="Cpk < 1.0" value={`${iatfData.spc.cpk_ng}건`} color="#dc2626" sub="불합격" />
          </div>
          {iatfData.spc.items.length > 0 && (
            <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 14, marginBottom: 14 }}>
              <div className="table-wrap">
                <table>
                  <thead><tr>
                    <th>품번</th><th>특성</th><th style={{ textAlign: 'right' }}>USL</th><th style={{ textAlign: 'right' }}>LSL</th>
                    <th style={{ textAlign: 'right' }}>Cpk</th><th style={{ textAlign: 'right' }}>표본수</th><th>판정</th>
                  </tr></thead>
                  <tbody>
                    {iatfData.spc.items.map((s, i) => (
                      <tr key={i} style={{ background: i % 2 === 1 ? '#f8fafc' : '#fff' }}>
                        <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{s.part_no}</td>
                        <td>{s.characteristic}</td>
                        <td style={{ textAlign: 'right', fontSize: 12 }}>{s.usl ?? '-'}</td>
                        <td style={{ textAlign: 'right', fontSize: 12 }}>{s.lsl ?? '-'}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700,
                          color: s.cpk == null ? '#94a3b8' : s.cpk >= 1.33 ? '#059669' : s.cpk >= 1.0 ? '#d97706' : '#dc2626' }}>
                          {s.cpk ?? '-'}
                        </td>
                        <td style={{ textAlign: 'right' }}>{s.sample_count}</td>
                        <td><span className={`badge ${s.status === 'ok' ? 'badge-green' : s.status === 'warn' ? 'badge-amber' : 'badge-red'}`}>
                          {s.status === 'ok' ? '합격' : s.status === 'warn' ? '주의' : 'NG'}
                        </span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 교정 현황 */}
          <div style={{ fontWeight: 700, fontSize: 12, color: '#1e3a5f', marginBottom: 8 }}>계측기 교정 현황</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <KPI label="전체 계측기" value={`${iatfData.calibration.total}개`} color="#1e3a5f" />
            <KPI label="정상 사용중" value={`${iatfData.calibration.active}개`} color="#059669" />
            <KPI label="교정임박" value={`${iatfData.calibration.due_soon}개`} color="#d97706" />
            <KPI label="교정초과" value={`${iatfData.calibration.overdue}개`} color="#dc2626" />
            <KPI label="교정 준수율" value={iatfData.calibration.compliance_rate != null ? `${iatfData.calibration.compliance_rate}%` : '-'}
              color={iatfData.calibration.compliance_rate >= 95 ? '#059669' : '#dc2626'} sub="목표: 95% 이상" />
          </div>
          {iatfData.calibration.overdue_list.length > 0 && (
            <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 14, marginBottom: 14 }}>
              <div style={{ fontWeight: 700, fontSize: 12, color: '#dc2626', marginBottom: 8 }}>교정 조치 필요 계측기</div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>계측기번호</th><th>명칭</th><th>교정 예정일</th><th>상태</th></tr></thead>
                  <tbody>
                    {iatfData.calibration.overdue_list.map((inst, i) => (
                      <tr key={i} style={{ background: i % 2 === 1 ? '#f8fafc' : '#fff' }}>
                        <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{inst.instrument_no}</td>
                        <td>{inst.name}</td>
                        <td style={{ color: '#dc2626', fontWeight: 600 }}>{inst.next_due || '-'}</td>
                        <td><span className={`badge ${inst.status === '교정초과' ? 'badge-red' : 'badge-amber'}`}>{inst.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 내부감사 현황 */}
          <div style={{ fontWeight: 700, fontSize: 12, color: '#1e3a5f', marginBottom: 8 }}>내부감사 현황 ({y}년)</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <KPI label="감사 건수" value={`${iatfData.audit.count}건`} color="#1e3a5f" />
            <KPI label="완료" value={`${iatfData.audit.done}건`} color="#059669" />
            <KPI label="중대부적합" value={`${iatfData.audit.finding_major}건`} color={iatfData.audit.finding_major > 0 ? '#dc2626' : '#059669'} />
            <KPI label="경미부적합" value={`${iatfData.audit.finding_minor}건`} color={iatfData.audit.finding_minor > 0 ? '#d97706' : '#059669'} />
            <KPI label="부적합 종결률" value={iatfData.audit.close_rate != null ? `${iatfData.audit.close_rate}%` : '-'}
              color={iatfData.audit.close_rate >= 80 ? '#059669' : '#dc2626'} sub="목표: 80% 이상" />
          </div>
          {iatfData.audit.overdue_findings.length > 0 && (
            <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 14, marginBottom: 14 }}>
              <div style={{ fontWeight: 700, fontSize: 12, color: '#dc2626', marginBottom: 8 }}>기한 초과 부적합 사항</div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>조항번호</th><th>유형</th><th>완료기한</th></tr></thead>
                  <tbody>
                    {iatfData.audit.overdue_findings.map((f, i) => (
                      <tr key={i} style={{ background: i % 2 === 1 ? '#f8fafc' : '#fff' }}>
                        <td style={{ fontFamily: 'monospace' }}>{f.clause_no || '-'}</td>
                        <td><span className={`badge ${f.finding_type === '중대부적합' ? 'badge-red' : 'badge-amber'}`}>{f.finding_type}</span></td>
                        <td style={{ color: '#dc2626', fontWeight: 600 }}>{f.due_date || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PPAP + MSA */}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 14 }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontWeight: 700, fontSize: 12, color: '#1e3a5f', marginBottom: 8 }}>PPAP 현황</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <KPI label="전체" value={`${iatfData.ppap.total}건`} color="#1e3a5f" />
                <KPI label="승인" value={`${iatfData.ppap.approved}건`} color="#059669" />
                <KPI label="대기/준비" value={`${iatfData.ppap.pending}건`} color="#d97706" />
                <KPI label="승인율" value={iatfData.ppap.approval_rate != null ? `${iatfData.ppap.approval_rate}%` : '-'}
                  color={iatfData.ppap.approval_rate >= 80 ? '#059669' : '#dc2626'} />
              </div>
            </div>
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontWeight: 700, fontSize: 12, color: '#1e3a5f', marginBottom: 8 }}>MSA 현황 (GRR)</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <KPI label="전체 연구" value={`${iatfData.msa.total}건`} color="#1e3a5f" />
                <KPI label="GRR < 10%" value={`${iatfData.msa.ok}건`} color="#059669" sub="우수" />
                <KPI label="10~30%" value={`${iatfData.msa.warn}건`} color="#d97706" sub="조건부" />
                <KPI label="GRR ≥ 30%" value={`${iatfData.msa.ng}건`} color="#dc2626" sub="불합격" />
              </div>
            </div>
          </div>
        </>)}

        {/* ── SECTION 7: 부서별 개선과제 등록 ────── */}
        <SectionHeader num="7" title="부서별 개선과제 등록" sub="품질 담당자 직접 입력" />

        {improvements.length > 0 && (
          <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 14, marginBottom: 14 }}>
            <div style={{ fontWeight: 700, fontSize: 12, color: '#1e3a5f', marginBottom: 10 }}>{y}년 {m}월 개선과제 ({improvements.length}건)</div>
            <div className="table-wrap">
              <table>
                <thead><tr>
                  <th>분류</th><th>제목</th><th>담당부서</th><th>목표일</th><th>상태</th>
                </tr></thead>
                <tbody>
                  {improvements.map((imp) => (
                    <tr key={imp.id}>
                      <td><span className="badge badge-blue">{imp.source_category}</span></td>
                      <td style={{ fontWeight: 600 }}>{imp.title}</td>
                      <td>{imp.target_dept || '-'}</td>
                      <td style={{ color: '#64748b', fontSize: 12 }}>{imp.target_date || '-'}</td>
                      <td><span className={`badge ${imp.status === '완료' ? 'badge-green' : imp.status === '진행중' ? 'badge-blue' : imp.status === '보류' ? 'badge-gray' : 'badge-amber'}`}>{imp.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!taskForm.open ? (
          <button onClick={() => setTaskForm(f => ({ ...f, open: true }))}
            style={{ padding: '8px 18px', fontSize: 13, fontWeight: 700, background: '#1d4ed8', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', marginBottom: 8 }}>
            + 개선과제 등록
          </button>
        ) : (
          <div style={{ background: '#fff', border: '1px solid #1d4ed8', borderRadius: 10, padding: 20, marginBottom: 8 }}>
            <div style={{ fontWeight: 700, fontSize: 13, color: '#1e3a5f', marginBottom: 14 }}>새 개선과제 등록</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>분류</label>
                <select value={taskForm.source_category} onChange={e => setTaskForm(f => ({ ...f, source_category: e.target.value }))}
                  style={{ width: '100%', padding: '6px 8px', border: '1px solid var(--border)', borderRadius: 4, fontSize: 13 }}>
                  {['공정불량','출하불량','입고불합격','클레임','수입검사','기타'].map(o => <option key={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>담당부서</label>
                <input value={taskForm.target_dept} onChange={e => setTaskForm(f => ({ ...f, target_dept: e.target.value }))}
                  placeholder="예: 품질팀" style={{ width: '100%', padding: '6px 8px', border: '1px solid var(--border)', borderRadius: 4, fontSize: 13, boxSizing: 'border-box' }} />
              </div>
            </div>
            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>과제 제목 *</label>
              <input value={taskForm.title} onChange={e => setTaskForm(f => ({ ...f, title: e.target.value }))}
                placeholder="개선과제 제목을 입력하세요" style={{ width: '100%', padding: '7px 10px', border: '1px solid var(--border)', borderRadius: 4, fontSize: 13, boxSizing: 'border-box' }} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 10 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>원인 분석</label>
                <textarea value={taskForm.root_cause} onChange={e => setTaskForm(f => ({ ...f, root_cause: e.target.value }))}
                  rows={3} placeholder="불량 원인 분석" style={{ width: '100%', padding: '6px 8px', border: '1px solid var(--border)', borderRadius: 4, fontSize: 12, resize: 'vertical', boxSizing: 'border-box' }} />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>개선 계획</label>
                <textarea value={taskForm.action_plan} onChange={e => setTaskForm(f => ({ ...f, action_plan: e.target.value }))}
                  rows={3} placeholder="차월 개선 계획 및 조치사항" style={{ width: '100%', padding: '6px 8px', border: '1px solid var(--border)', borderRadius: 4, fontSize: 12, resize: 'vertical', boxSizing: 'border-box' }} />
              </div>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>목표 완료일</label>
              <input type="date" value={taskForm.target_date} onChange={e => setTaskForm(f => ({ ...f, target_date: e.target.value }))}
                style={{ padding: '6px 8px', border: '1px solid var(--border)', borderRadius: 4, fontSize: 13 }} />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={handleSaveTask} disabled={savingTask || !taskForm.title.trim()}
                style={{ padding: '7px 18px', fontSize: 13, fontWeight: 700, background: savingTask || !taskForm.title.trim() ? '#94a3b8' : '#1d4ed8', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
                {savingTask ? '저장 중...' : '등록'}
              </button>
              <button onClick={() => setTaskForm(f => ({ ...f, open: false }))}
                style={{ padding: '7px 14px', fontSize: 13, background: '#f1f5f9', color: '#475569', border: '1px solid var(--border)', borderRadius: 6, cursor: 'pointer' }}>
                취소
              </button>
            </div>
          </div>
        )}

      </>)}
    </div>
  )
}

export default function Quality() {
  const role = getRole()
  const isManager = role === 'admin' || role === 'quality_manager'

  const [claims, setClaims] = useState([])
  const [defectRates, setDefectRates] = useState([])
  const [inspections, setInspections] = useState([])
  const [standards, setStandards] = useState([])
  const [ncrList, setNcrList] = useState([])
  const [ncrDetail, setNcrDetail] = useState(null)
  const [showNcrModal, setShowNcrModal] = useState(false)
  const [tab, setTab] = useState(role === 'quality_manager' ? 'defreg' : 'inspections')
  const [showModal, setShowModal] = useState(false)
  const [showStdModal, setShowStdModal] = useState(false)
  const [showInspModal, setShowInspModal] = useState(false)
  const [editStd, setEditStd] = useState(null)
  const [detailClaim, setDetailClaim] = useState(null)
  const [rejectTarget, setRejectTarget] = useState(null)
  const [rejectReason, setRejectReason] = useState('')
  const [defRegList, setDefRegList] = useState([])
  const [showDefRegModal, setShowDefRegModal] = useState(false)
  const [defRegForm, setDefRegForm] = useState({ defect_date: new Date().toISOString().slice(0,10), inspect_type:'공정검사', source_type:'자체생산', partner_id:'', part_no:'', part_name:'', defect_type:'', defect_qty:0, inspect_qty:0, unit_price:0, line_no:'', cause:'', action_taken:'', note:'', registered_by:'김의진' })
  const [defRegMonthly, setDefRegMonthly] = useState(null)
  const [defRegMonth, setDefRegMonth] = useState(new Date().toISOString().slice(0,7))
  const [editDefReg, setEditDefReg] = useState(null)
  const [itemMaster, setItemMaster] = useState([])
  const [partAcList, setPartAcList] = useState([])
  const [partAcOpen, setPartAcOpen] = useState(false)
  const [partners, setPartners] = useState([])
  const [editingInspector, setEditingInspector] = useState(null)
  const [selectedInsp, setSelectedInsp] = useState(null)
  const [inspDetailTab, setInspDetailTab] = useState('info')
  const [inspListFilter, setInspListFilter] = useState('전체')
  // OQC
  const [oqcList, setOqcList] = useState([])
  const [oqcPending, setOqcPending] = useState([])
  const [showOqcModal, setShowOqcModal] = useState(false)
  const [oqcForm, setOqcForm] = useState(null)
  const [oqcEditTarget, setOqcEditTarget] = useState(null)
  // 월별 입고현황
  const [monthlyReceipts, setMonthlyReceipts] = useState([])
  const [monthlyYM, setMonthlyYM] = useState(new Date().toISOString().slice(0,7))
  const [monthlyLoading, setMonthlyLoading] = useState(false)

  const load = useCallback(() => {
    api.get('/quality/claims').then(r => setClaims(r.data)).catch(() => {})
    api.get('/quality/defect-rate').then(r => setDefectRates(r.data)).catch(() => {})
    api.get('/quality/inspections').then(r => setInspections(r.data)).catch(() => {})
    api.get('/quality/standards').then(r => setStandards(r.data)).catch(() => {})
    api.get('/quality/ncr').then(r => setNcrList(r.data)).catch(() => {})
    api.get('/quality/defect-reg').then(r => setDefRegList(Array.isArray(r.data) ? r.data : [])).catch(() => {})
    api.get('/master/partners').then(r => setPartners(r.data)).catch(() => {})
    api.get('/quality/oqc').then(r => setOqcList(Array.isArray(r.data) ? r.data : [])).catch(() => {})
    api.get('/quality/oqc/pending-shipments').then(r => setOqcPending(Array.isArray(r.data) ? r.data : [])).catch(() => {})
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    api.get('/master/items').then(r => setItemMaster(Array.isArray(r.data) ? r.data : [])).catch(() => {})
  }, [])
  useEffect(() => {
    if (tab !== 'monthly') return
    setMonthlyLoading(true)
    api.get('/purchase/receipts?limit=5000').then(r => {
      setMonthlyReceipts(Array.isArray(r.data) ? r.data : [])
    }).catch(() => setMonthlyReceipts([])).finally(() => setMonthlyLoading(false))
  }, [tab])
  // selectedInsp 신선도 유지: inspections 재로드 시 선택된 항목 자동 업데이트
  useEffect(() => {
    if (selectedInsp) {
      const fresh = inspections.find(i => i.id === selectedInsp.id)
      if (fresh) setSelectedInsp(fresh)
    }
  }, [inspections]) // eslint-disable-line

  const updateStatus = async (claim_no, status) => {
    await api.patch(`/quality/claims/${claim_no}`, { status })
    load()
  }

  const requestApproval = async (id) => {
    await api.post(`/quality/inspections/${id}/request-approval`).catch(e => alert(e.response?.data?.detail || '오류'))
    load()
  }
  const approve = async (id) => {
    await api.post(`/quality/inspections/${id}/approve`).catch(e => alert(e.response?.data?.detail || '오류'))
    load()
  }
  const reject = async (id) => {
    if (!rejectReason.trim()) return alert('반려 사유를 입력하세요')
    await api.post(`/quality/inspections/${id}/reject`, { reason: rejectReason }).catch(e => alert(e.response?.data?.detail || '오류'))
    setRejectTarget(null); setRejectReason(''); load()
  }
  const confirm = async (id) => {
    await api.post(`/quality/inspections/${id}/confirm`).catch(e => alert(e.response?.data?.detail || '오류'))
    load()
  }

  return (
    <div>
      <div className="erp-panel" style={{marginBottom:8}}>
        <div className="erp-actions">
          <div className="qdate-bar">
            {[
              ['defreg','공정/출하 불량등록'],
              ['oqc','출하검사(OQC)'],
              ['inspections','입고검사'], ['standards','검사기준'], ['ncr','부적합관리'],
              ['claims','클레임 목록'], ['rates','외주처별 불량율'], ['loss','공정불량 로스'],
              ['spc','SPC 관리도'], ['cp','관리계획서'], ['pfmea','PFMEA'],
              ['calib','교정관리'], ['audit','내부감사'], ['ppap','PPAP'], ['msa','MSA'],
              ['drawing','📐 도면조회'], ['procedures','📋 절차서'], ['forms','📄 서식 자료실'], ['report','보고서'],
              ['monthly','📅 월별 입고현황']
            ].map(([v,l])=>(
              <button key={v} className={`qdate-btn${tab===v?' active':''}`} onClick={()=>setTab(v)}>{l}</button>
            ))}
          </div>
          <div className="spacer"/>
          {tab === 'defreg' && <button className="btn btn-sm btn-primary" onClick={()=>setShowDefRegModal(true)}>＋ 불량 등록</button>}
          {tab === 'oqc' && <button className="btn btn-sm btn-primary" onClick={()=>{setOqcEditTarget(null);setOqcForm({sh_no:'',inspect_date:new Date().toISOString().slice(0,10),inspector:'',inspect_qty:0,pass_qty:0,fail_qty:0,result:'합격',defect_note:'',appearance_ok:true,note:''});setShowOqcModal(true)}}>＋ OQC 성적서 등록</button>}
          {tab === 'inspections' && <button className="btn btn-sm btn-primary" onClick={()=>setShowInspModal(true)}>＋ 검사 등록</button>}
          {tab === 'ncr' && <button className="btn btn-sm btn-primary" onClick={()=>setShowNcrModal(true)}>＋ 부적합 통보</button>}
          {tab === 'claims' && <button className="btn btn-sm btn-primary" onClick={()=>setShowModal(true)}>＋ 클레임 등록</button>}
          {tab === 'standards' && <button className="btn btn-sm btn-primary" onClick={()=>{setEditStd(null);setShowStdModal(true)}}>＋ 기준 등록</button>}
        </div>
      </div>

      {tab === 'oqc' && (
        <OqcTab
          oqcList={oqcList} oqcPending={oqcPending}
          onRefresh={()=>{
            api.get('/quality/oqc').then(r=>setOqcList(Array.isArray(r.data)?r.data:[])).catch(()=>{})
            api.get('/quality/oqc/pending-shipments').then(r=>setOqcPending(Array.isArray(r.data)?r.data:[])).catch(()=>{})
          }}
          showOqcModal={showOqcModal} setShowOqcModal={setShowOqcModal}
          oqcForm={oqcForm} setOqcForm={setOqcForm}
          oqcEditTarget={oqcEditTarget} setOqcEditTarget={setOqcEditTarget}
        />
      )}
      {tab === 'inspections' && (
        <div style={{ display: 'grid', gridTemplateColumns: '290px 1fr', gap: 12, alignItems: 'start' }}>
          {/* 좌측: 검사 목록 */}
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
            <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', background: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: 12 }}>입고검사 목록</span>
              <span style={{ fontSize: 11, color: 'var(--text-sm)' }}>{inspections.length}건</span>
            </div>
            {/* 전체 / 대기 탭 */}
            {(() => {
              const pendingCount = inspections.filter(i =>
                i.result === '검사대기' ||
                !i.approval_status || i.approval_status === '작성중' || i.approval_status === '승인대기'
              ).length
              return (
                <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', background: '#f8fafc' }}>
                  {[['전체', inspections.length, null], ['대기', pendingCount, '#f97316']].map(([label, cnt, color]) => (
                    <button key={label} onClick={() => setInspListFilter(label)} style={{
                      flex: 1, padding: '7px 0', fontSize: 11, fontWeight: inspListFilter === label ? 700 : 400,
                      border: 'none', borderBottom: inspListFilter === label ? '2px solid #0d1f3c' : '2px solid transparent',
                      background: 'transparent', cursor: 'pointer',
                      color: inspListFilter === label ? '#0d1f3c' : 'var(--text-sm)',
                    }}>
                      {label}
                      <span style={{
                        marginLeft: 5, background: color || (inspListFilter === label ? '#0d1f3c' : '#e5e7eb'),
                        color: color ? '#fff' : (inspListFilter === label ? '#fff' : '#374151'),
                        borderRadius: 10, padding: '1px 6px', fontSize: 10, fontWeight: 700,
                      }}>{cnt}</span>
                    </button>
                  ))}
                </div>
              )
            })()}
            <div style={{ maxHeight: 560, overflowY: 'auto' }}>
              {(() => {
                const list = inspListFilter === '대기'
                  ? inspections.filter(i =>
                      i.result === '검사대기' ||
                      !i.approval_status || i.approval_status === '작성중' || i.approval_status === '승인대기'
                    )
                  : inspections
                if (list.length === 0) return <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-sm)', fontSize: 12 }}>{inspListFilter === '대기' ? '대기 항목 없음 ✓' : '검사결과 없음'}</div>
                return list.map(insp => {
                const isPending = insp.result === '검사대기'
                const isSel = selectedInsp?.id === insp.id
                return (
                  <div key={insp.id}
                    onClick={() => { setSelectedInsp(insp); setInspDetailTab('info') }}
                    style={{
                      padding: '10px 14px', borderBottom: '1px solid var(--border)', cursor: 'pointer',
                      background: isSel ? '#eff6ff' : isPending ? '#fff7ed' : 'var(--surface)',
                      borderLeft: isSel ? '3px solid var(--primary)' : '3px solid transparent',
                      transition: 'background 0.1s',
                    }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <span style={{ fontFamily: 'monospace', fontSize: 11, fontWeight: 700 }}>{insp.gr_no}</span>
                      {isPending
                        ? <span style={{ background: '#f97316', color: '#fff', borderRadius: 4, padding: '1px 6px', fontSize: 10, fontWeight: 700 }}>⚠ 대기</span>
                        : <span className={`badge ${insp.result === '합격' ? 'badge-green' : insp.result === '불합격' ? 'badge-red' : 'badge-amber'}`} style={{ fontSize: 10 }}>{insp.result}</span>
                      }
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 11, color: 'var(--text-sm)' }}>{insp.inspect_date}</span>
                      <span className={`badge ${APPR_BADGE[insp.approval_status || '작성중']}`} style={{ fontSize: 9 }}>{insp.approval_status || '작성중'}</span>
                    </div>
                    {(insp.part_no || insp.part_name) && (
                      <div style={{ fontSize: 10, color: '#6b7280', marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {[insp.part_no, insp.part_name].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                )
              })
              })()}
            </div>
          </div>

          {/* 우측: SAP 스타일 상세 패널 */}
          {!selectedInsp ? (
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, textAlign: 'center', padding: '80px 0', color: 'var(--text-sm)' }}>
              <div style={{ fontSize: 36, marginBottom: 10, opacity: 0.25 }}>🔍</div>
              좌측에서 검사 항목을 선택하세요
            </div>
          ) : (
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
              {/* SAP 헤더 */}
              <div style={{ background: '#0d1f3c', color: '#fff', padding: '10px 18px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, opacity: 0.45, letterSpacing: 1 }}>입고검사</span>
                <span style={{ fontWeight: 700, fontSize: 14, fontFamily: 'monospace' }}>{selectedInsp.gr_no}</span>
                {selectedInsp.result === '검사대기'
                  ? <span style={{ background: '#f97316', color: '#fff', borderRadius: 4, padding: '2px 8px', fontSize: 10, fontWeight: 700 }}>⚠ 검사대기</span>
                  : <span className={`badge ${selectedInsp.result === '합격' ? 'badge-green' : selectedInsp.result === '불합격' ? 'badge-red' : 'badge-amber'}`} style={{ fontSize: 10 }}>{selectedInsp.result}</span>
                }
                <span className={`badge ${APPR_BADGE[selectedInsp.approval_status || '작성중']}`} style={{ fontSize: 10 }}>{selectedInsp.approval_status || '작성중'}</span>
                <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                  {selectedInsp.result === '검사대기' && (
                    <button className="btn btn-sm" style={{ background: '#f97316', color: '#fff', border: 'none', fontWeight: 700 }}
                      onClick={() => setShowInspModal({ gr_no: selectedInsp.gr_no, inspect_qty: selectedInsp.inspect_qty })}>
                      ✍ 결과 입력
                    </button>
                  )}
                  <button className="btn btn-sm" style={{ background: 'rgba(255,255,255,0.15)', color: '#fff', border: '1px solid rgba(255,255,255,0.3)', fontSize: 11 }}
                    onClick={() => printIqcReport(selectedInsp)}>
                    🖨 IQC 성적서
                  </button>
                  {isMaster() && (
                    <button className="btn btn-sm" style={{ background: '#7f1d1d', color: '#fff', border: 'none', fontSize: 10 }}
                      onClick={async () => {
                        if (!window.confirm(`[관리자] ${selectedInsp.gr_no} 및 연관 데이터를 완전 삭제하시겠습니까?\n확정된 재고도 삭제됩니다.`)) return
                        try {
                          await api.delete(`/purchase/receipts/${selectedInsp.gr_no}/purge`)
                          setSelectedInsp(null)
                          load()
                          alert('삭제 완료')
                        } catch (e) {
                          alert('삭제 실패: ' + (e.response?.data?.detail || e.message))
                        }
                      }}>
                      🗑 관리자 삭제
                    </button>
                  )}
                </div>
              </div>

              {/* SAP 탭 네비게이션 */}
              <div style={{ display: 'flex', borderBottom: '2px solid #0d1f3c', background: '#f0f3f8' }}>
                {[
                  { id: 'info', label: '기본정보' },
                  { id: 'result', label: '검사결과' },
                  { id: 'dims', label: '치수검사 항목' },
                  { id: 'approval', label: '승인이력' },
                ].map(t => (
                  <button key={t.id} onClick={() => setInspDetailTab(t.id)} style={{
                    padding: '9px 22px', fontSize: 12, fontWeight: inspDetailTab === t.id ? 700 : 400,
                    background: inspDetailTab === t.id ? '#fff' : 'transparent',
                    border: 'none', borderBottom: inspDetailTab === t.id ? '2px solid #0d1f3c' : '2px solid transparent',
                    cursor: 'pointer', color: inspDetailTab === t.id ? '#0d1f3c' : 'var(--text-sm)',
                    marginBottom: '-2px', transition: 'all 0.1s',
                  }}>{t.label}</button>
                ))}
              </div>

              {/* 탭 콘텐츠 */}
              <div style={{ padding: 22 }}>
                {inspDetailTab === 'info' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 48px' }}>
                    {[
                      { label: '협력사', value: selectedInsp.partner_name || selectedInsp.partner_id || '—' },
                      { label: '품번', value: selectedInsp.part_no || '—' },
                      { label: '품명', value: selectedInsp.part_name || '—' },
                      { label: '입고번호', value: selectedInsp.gr_no },
                      { label: '검사일', value: selectedInsp.inspect_date },
                      { label: '로트 크기', value: selectedInsp.lot_size?.toLocaleString() || (selectedInsp.inspect_qty?.toLocaleString()) || '—' },
                      { label: '샘플 크기', value: selectedInsp.sample_size?.toLocaleString() || '—' },
                      { label: 'Ac / Re', value: selectedInsp.ac != null ? `${selectedInsp.ac} / ${selectedInsp.re}` : '—' },
                      { label: '검사수량', value: selectedInsp.inspect_qty?.toLocaleString() || '—' },
                    ].map(f => (
                      <div key={f.label} style={{ display: 'flex', alignItems: 'center', borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
                        <span style={{ fontSize: 11, color: 'var(--text-sm)', width: 110, flexShrink: 0 }}>{f.label}</span>
                        <span style={{ fontWeight: 500, fontSize: 12 }}>{f.value}</span>
                      </div>
                    ))}
                    {/* 담당자 — 인라인 편집 */}
                    <div style={{ display: 'flex', alignItems: 'center', borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
                      <span style={{ fontSize: 11, color: 'var(--text-sm)', width: 110, flexShrink: 0 }}>담당자</span>
                      {editingInspector?.id === selectedInsp.id
                        ? <input autoFocus value={editingInspector.value}
                            onChange={e => setEditingInspector(p => ({ ...p, value: e.target.value }))}
                            onBlur={async () => {
                              const v = editingInspector.value.trim()
                              if (v && v !== (selectedInsp.inspector_id || '')) {
                                try {
                                  await api.patch(`/quality/inspections/${selectedInsp.id}/inspector`, { inspector_id: v })
                                  load()
                                } catch(e) { alert(e.response?.data?.detail || '저장 실패') }
                              }
                              setEditingInspector(null)
                            }}
                            onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') setEditingInspector(null) }}
                            style={{ padding: '2px 8px', fontSize: 12, border: '1px solid var(--primary)', borderRadius: 4, width: 180 }}
                          />
                        : <span onClick={() => setEditingInspector({ id: selectedInsp.id, value: selectedInsp.inspector_id || '' })}
                            title="클릭하여 수정"
                            style={{ cursor: 'pointer', fontSize: 12, fontWeight: 500, color: selectedInsp.inspector_id ? 'var(--text)' : 'var(--text-sm)', borderBottom: '1px dashed var(--border)', paddingBottom: 1 }}>
                            {selectedInsp.inspector_id || '미지정 (클릭하여 입력)'}
                          </span>
                      }
                    </div>
                    {/* 검사방식 — 샘플링 / 무검사 선택 */}
                    <div style={{ display: 'flex', alignItems: 'center', borderBottom: '1px solid var(--border)', padding: '10px 0', gridColumn: '1/-1' }}>
                      <span style={{ fontSize: 11, color: 'var(--text-sm)', width: 110, flexShrink: 0 }}>검사방식</span>
                      <div style={{ display: 'flex', gap: 16 }}>
                        {[{ v: 'sampling', label: '☑ 샘플링 검사' }, { v: 'skip', label: '☑ 무검사 (전수면제)' }].map(opt => (
                          <label key={opt.v} style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontSize: 12 }}>
                            <input type="radio" name={`inspect_type_${selectedInsp.id}`}
                              checked={selectedInsp.inspect_type === opt.v}
                              onChange={async () => {
                                try {
                                  await api.patch(`/quality/inspections/${selectedInsp.id}/inspect-type`, { inspect_type: opt.v })
                                  load()
                                } catch(e) { alert(e.response?.data?.detail || '저장 실패') }
                              }}
                            />
                            {opt.label.replace('☑ ', '')}
                          </label>
                        ))}
                        {selectedInsp.inspect_type && (
                          <button style={{ fontSize: 10, color: 'var(--text-sm)', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                            onClick={async () => {
                              try {
                                await api.patch(`/quality/inspections/${selectedInsp.id}/inspect-type`, { inspect_type: '' })
                                load()
                              } catch(e) { alert(e.response?.data?.detail || '저장 실패') }
                            }}>초기화</button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {inspDetailTab === 'result' && (
                  <div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 48px', marginBottom: 16 }}>
                      {[
                        { label: '합격수량', value: selectedInsp.result === '검사대기' ? '—' : (selectedInsp.pass_qty?.toLocaleString() || '0'), color: (selectedInsp.pass_qty || 0) > 0 ? 'var(--success)' : undefined },
                        { label: '불합격수량', value: selectedInsp.result === '검사대기' ? '—' : (selectedInsp.fail_qty?.toLocaleString() || '0'), color: (selectedInsp.fail_qty || 0) > 0 ? 'var(--danger)' : undefined },
                      ].map(f => (
                        <div key={f.label} style={{ display: 'flex', alignItems: 'center', borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
                          <span style={{ fontSize: 11, color: 'var(--text-sm)', width: 110, flexShrink: 0 }}>{f.label}</span>
                          <span style={{ fontWeight: 600, fontSize: 13, color: f.color || 'var(--text)' }}>{f.value}</span>
                        </div>
                      ))}
                      <div style={{ display: 'flex', alignItems: 'center', borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
                        <span style={{ fontSize: 11, color: 'var(--text-sm)', width: 110, flexShrink: 0 }}>처리방법</span>
                        {selectedInsp.approval_status !== '최종확정' ? (
                          <select
                            value={selectedInsp.disposal || '보류'}
                            style={{ fontSize: 13, fontWeight: 600, border: '1px solid var(--border)', borderRadius: 4, padding: '2px 8px', background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer' }}
                            onChange={async (e) => {
                              try {
                                await api.patch(`/quality/inspections/${selectedInsp.id}/disposal`, { disposal: e.target.value })
                                load()
                              } catch(err) {
                                const detail = err.response?.data?.detail
                                const msg = Array.isArray(detail) ? JSON.stringify(detail) : (detail || err.message || `처리방법 변경 실패 (status: ${err.response?.status})`)
                                alert(msg)
                              }
                            }}
                          >
                            <option value="보류">보류</option>
                            <option value="합격">합격</option>
                            <option value="특채">특채</option>
                            <option value="반품">반품</option>
                            <option value="폐기">폐기</option>
                          </select>
                        ) : (
                          <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)' }}>{selectedInsp.disposal || '—'}</span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
                        <span style={{ fontSize: 11, color: 'var(--text-sm)', width: 110, flexShrink: 0 }}>판정</span>
                        {selectedInsp.result === '검사대기'
                          ? <span style={{ background: '#f97316', color: '#fff', borderRadius: 4, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>⚠ 검사대기</span>
                          : <span className={`badge ${selectedInsp.result === '합격' ? 'badge-green' : selectedInsp.result === '불합격' ? 'badge-red' : 'badge-amber'}`} style={{ fontSize: 12 }}>{selectedInsp.result}</span>
                        }
                      </div>
                    </div>
                    {selectedInsp.defect_note && (
                      <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, padding: '10px 14px', fontSize: 12, marginBottom: 16 }}>
                        <span style={{ fontWeight: 700, color: '#991b1b', marginRight: 6 }}>불량 내용:</span>{selectedInsp.defect_note}
                      </div>
                    )}
                    {selectedInsp.result === '검사대기' && (
                      <div style={{ textAlign: 'center', padding: '20px 0' }}>
                        <button className="btn btn-primary" style={{ background: '#f97316', border: 'none', fontWeight: 700, fontSize: 13, padding: '10px 24px' }}
                          onClick={() => setShowInspModal({ gr_no: selectedInsp.gr_no, inspect_qty: selectedInsp.inspect_qty })}>
                          ✍ 검사결과 입력하기
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {inspDetailTab === 'dims' && (
                  <IqcDimsTab insp={selectedInsp} onSaved={load} />
                )}

                {inspDetailTab === 'approval' && (
                  <div>
                    {/* 승인 진행 타임라인 */}
                    <div style={{ marginBottom: 24 }}>
                      {[
                        { step: '작성중', icon: '✏️', done: true, info: selectedInsp.inspector_id ? `담당자: ${selectedInsp.inspector_id}` : '담당자 미지정' },
                        { step: '승인대기', icon: '📤', done: ['승인대기','최종확정'].includes(selectedInsp.approval_status), info: selectedInsp.requested_at?.slice(0,10) },
                        { step: '최종승인', icon: '🔒', done: selectedInsp.approval_status === '최종확정', info: selectedInsp.approver_id ? `승인자: ${selectedInsp.approver_id}` : null },
                      ].map((s, i, arr) => (
                        <div key={s.step} style={{ display: 'flex', gap: 14, marginBottom: 8 }}>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                            <div style={{ width: 34, height: 34, borderRadius: '50%', background: s.done ? '#0d1f3c' : 'var(--border)', color: s.done ? '#fff' : 'var(--text-sm)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, flexShrink: 0 }}>
                              {s.done ? s.icon : i + 1}
                            </div>
                            {i < arr.length - 1 && <div style={{ width: 2, height: 20, background: s.done ? '#0d1f3c' : 'var(--border)', margin: '3px 0' }} />}
                          </div>
                          <div style={{ paddingTop: 6 }}>
                            <div style={{ fontWeight: 600, fontSize: 12, color: s.done ? 'var(--text)' : 'var(--text-sm)' }}>{s.step}</div>
                            {s.info && <div style={{ fontSize: 11, color: 'var(--text-sm)' }}>{s.info}</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                    {selectedInsp.rejection_reason && (
                      <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, padding: '10px 14px', fontSize: 12, marginBottom: 16 }}>
                        <span style={{ fontWeight: 700, color: '#991b1b' }}>반려 사유: </span>{selectedInsp.rejection_reason}
                      </div>
                    )}
                    {/* 액션 버튼 */}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {(selectedInsp.approval_status === '작성중' || selectedInsp.approval_status === '반려' || !selectedInsp.approval_status) && selectedInsp.result !== '검사대기' && (
                        <button className="btn btn-primary" onClick={() => requestApproval(selectedInsp.id)}>📤 승인 요청</button>
                      )}
                      {isManager && selectedInsp.approval_status === '승인대기' && (<>
                        <button className="btn btn-success" onClick={() => approve(selectedInsp.id)}>✅ 승인</button>
                        <button className="btn btn-danger" onClick={() => setRejectTarget(selectedInsp.id)}>❌ 반려</button>
                      </>)}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 반려 사유 모달 */}
      {rejectTarget && (
        <div className="modal-overlay">
          <div className="modal" style={{maxWidth:400}}>
            <h3>반려 사유 입력</h3>
            <div className="form-group">
              <textarea rows={4} style={{width:'100%',padding:8,borderRadius:6,border:'1px solid var(--border)'}}
                placeholder="반려 사유를 입력하세요"
                value={rejectReason} onChange={e=>setRejectReason(e.target.value)} />
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={()=>{setRejectTarget(null);setRejectReason('')}}>취소</button>
              <button className="btn btn-danger" onClick={()=>reject(rejectTarget)}>반려 확정</button>
            </div>
          </div>
        </div>
      )}

      {tab === 'ncr' && (
        <NcrPanel ncrList={ncrList} isManager={isManager} onRefresh={load} onDetail={setNcrDetail} />
      )}

      {tab === 'standards' && (
        <>
        <div className="result-bar">
          <span className="result-bar-title">검사기준 목록</span>
          <span className="result-bar-count">{standards.length}건</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr>
              <th>기준번호</th><th>Rev</th><th>품번</th><th>협력업체</th><th>도면번호</th>
              <th>샘플링</th><th>AQL</th><th>항목수</th><th>상태</th><th>승인자</th><th>적용일</th>
              {isManager && <th>관리</th>}
            </tr></thead>
            <tbody>
              {standards.length === 0 && <tr><td colSpan={12} className="empty">등록된 검사기준 없음</td></tr>}
              {standards.map(s => (
                <tr key={s.id}>
                  <td style={{fontFamily:'monospace',fontSize:11}}>{s.std_no}</td>
                  <td style={{fontWeight:600}}>{s.std_rev}</td>
                  <td style={{fontSize:12}}>{s.part_no}</td>
                  <td style={{fontSize:12,color:'var(--text-sm)'}}>{s.partner_id || '전사공통'}</td>
                  <td style={{fontSize:12}}>{s.drawing_no ? `${s.drawing_no}${s.drawing_rev ? '-'+s.drawing_rev : ''}` : '—'}</td>
                  <td><span className="badge badge-blue">{s.sampling_level}</span></td>
                  <td style={{fontVariantNumeric:'tabular-nums'}}>{s.aql}</td>
                  <td style={{textAlign:'center'}}>
                    {s.items?.filter(i=>i.is_critical).length > 0 && <span className="badge badge-red" style={{fontSize:10}}>중요{s.items.filter(i=>i.is_critical).length}</span>}
                    {' '}{s.items?.length || 0}
                  </td>
                  <td><span className={`badge ${STD_STATUS_BADGE[s.status]||'badge-gray'}`}>{s.status}</span></td>
                  <td style={{fontSize:11,color:'var(--text-sm)'}}>{s.approver_id || '—'}</td>
                  <td style={{fontSize:11}}>{s.effective_date || '—'}</td>
                  {isManager && (
                    <td>
                      <div style={{display:'flex',gap:4}}>
                        {s.status === '작성중' && (
                          <button className="btn btn-sm btn-success" onClick={async()=>{
                            await api.post(`/quality/standards/${s.id}/approve`).catch(e=>alert(e.response?.data?.detail||'오류'))
                            load()
                          }}>승인</button>
                        )}
                        <button className="btn btn-sm btn-outline" onClick={()=>{setEditStd(s);setShowStdModal(true)}}>개정</button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      {tab === 'claims' && (
        <>
        <div className="result-bar">
          <span className="result-bar-title">클레임 목록</span>
          <span className="result-bar-count">{claims.length}건</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>클레임번호</th><th>외주처</th><th>품번</th><th>발생일</th><th>불량유형</th><th>수량</th><th>4M</th><th>상태</th><th>처리</th></tr></thead>
            <tbody>
              {claims.length === 0 && <tr><td colSpan={9} className="empty">클레임 없음</td></tr>}
              {claims.map(c => (
                <tr key={c.claim_no}>
                  <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{c.claim_no}</td>
                  <td>{c.partner_id}</td>
                  <td>{c.part_no}</td>
                  <td>{c.occur_date}</td>
                  <td>{c.defect_type}</td>
                  <td>{c.defect_qty}</td>
                  <td><span className="badge badge-purple">{c.m4_category?.split('(')[0]}</span></td>
                  <td><span className={`badge ${STATUS_BADGE[c.status] || 'badge-gray'}`}>{c.status}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button className="btn btn-sm btn-outline" onClick={() => setDetailClaim(c)}>상세</button>
                      {c.status === '접수' && <button className="btn btn-sm btn-primary" onClick={() => updateStatus(c.claim_no, '조사중')}>조사</button>}
                      {c.status === '조사중' && <button className="btn btn-sm btn-success" onClick={() => updateStatus(c.claim_no, '완료')}>완료</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      {tab === 'rates' && (
        <>
        <div className="result-bar">
          <span className="result-bar-title">외주처별 불량율</span>
          <span className="result-bar-count">{defectRates.length}건</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>외주처</th><th>총검사수</th><th>불합격수</th><th>불량율</th></tr></thead>
            <tbody>
              {defectRates.length === 0 && <tr><td colSpan={4} className="empty">데이터 없음</td></tr>}
              {defectRates.map(r => (
                <tr key={r.partner_id}>
                  <td>{r.partner_name || r.partner_id}</td>
                  <td>{r.total_inspect?.toLocaleString()}</td>
                  <td style={{ color: 'var(--danger)' }}>{r.total_fail?.toLocaleString()}</td>
                  <td>
                    <span className={`badge ${r.defect_rate <= 1 ? 'badge-green' : r.defect_rate <= 5 ? 'badge-amber' : 'badge-red'}`}>
                      {r.defect_rate?.toFixed(2)}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      {tab === 'loss' && <LossPanel />}
      {tab === 'spc' && <SpcPanel />}
      {tab === 'cp' && <ControlPlanPanel />}
      {tab === 'pfmea' && <PfmeaPanel />}
      {tab === 'calib' && <CalibrationPanel />}
      {tab === 'audit' && <AuditPanel />}
      {tab === 'ppap' && <PpapPanel />}
      {tab === 'msa' && <MsaPanel />}

      {tab === 'defreg' && (
        <>
        <div className="result-bar">
          <span className="result-bar-title">공정/출하 불량 목록</span>
          <span className="result-bar-count">{defRegList.length}건</span>
        </div>
        <div className="table-wrap">
          <div style={{display:'flex',gap:8,marginBottom:8,alignItems:'center'}}>
            <input type="month" value={defRegMonth} onChange={e=>setDefRegMonth(e.target.value)}
              style={{padding:'4px 8px',border:'1px solid var(--border)',borderRadius:4,fontSize:13}} />
            <button className="btn btn-sm btn-outline" onClick={async()=>{
              const [y,m] = defRegMonth.split('-')
              const res = await api.get(`/quality/defect-reg/monthly-summary?year=${y}&month=${m}`)
              setDefRegMonthly(res.data)
            }}>📊 월말 집계</button>
            {defRegMonthly && <button className="btn btn-sm btn-outline" onClick={()=>setDefRegMonthly(null)}>✕ 닫기</button>}
          </div>

          {defRegMonthly && (
            <div style={{marginBottom:16,border:'1px solid var(--border)',borderRadius:8,padding:16,background:'var(--bg-card)'}}>
              <strong>{defRegMonthly.year}년 {defRegMonthly.month}월 불량 월말 집계</strong>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16,marginTop:12}}>
                <div>
                  <div style={{fontWeight:600,marginBottom:6,color:'var(--primary)'}}>🏭 자체생산</div>
                  <div style={{fontSize:13}}>검사 {defRegMonthly.inhouse.total_inspect?.toLocaleString()}개 / 불량 <span style={{color:'var(--danger)',fontWeight:600}}>{defRegMonthly.inhouse.total_defect?.toLocaleString()}개</span>
                    {defRegMonthly.inhouse.total_inspect > 0 && <span style={{marginLeft:6,color:'var(--text-sm)'}}>({(defRegMonthly.inhouse.total_defect/defRegMonthly.inhouse.total_inspect*100).toFixed(1)}%)</span>}
                  </div>
                  {defRegMonthly.inhouse.total_loss > 0 && (
                    <div style={{fontSize:13,marginTop:4}}>로스금액 <span style={{color:'var(--danger)',fontWeight:600}}>{defRegMonthly.inhouse.total_loss?.toLocaleString()}원</span></div>
                  )}
                </div>
                <div>
                  <div style={{fontWeight:600,marginBottom:6,color:'#d97706'}}>🚚 외주업체별 차감내역</div>
                  {defRegMonthly.outsource.length === 0 && <div style={{fontSize:13,color:'var(--text-sm)'}}>외주 불량 없음</div>}
                  {defRegMonthly.outsource.map(g=>(
                    <div key={g.partner_id} style={{fontSize:13,marginBottom:6,padding:'6px 8px',background:'var(--bg)',borderRadius:6,border:'1px solid var(--border)'}}>
                      <div style={{display:'flex',justifyContent:'space-between',marginBottom:2}}>
                        <span style={{fontWeight:600}}>{g.partner_name}</span>
                        <span>불량 <strong style={{color:'var(--danger)'}}>{g.total_defect?.toLocaleString()}</strong>개
                          {g.defect_rate!=null && <span style={{color:'var(--text-sm)',marginLeft:4}}>({g.defect_rate}%)</span>}
                        </span>
                      </div>
                      {g.total_loss > 0 && (
                        <div style={{color:'var(--danger)',fontWeight:700,textAlign:'right'}}>
                          차감예정 {g.total_loss?.toLocaleString()}원
                        </div>
                      )}
                    </div>
                  ))}
                  {defRegMonthly.outsource.length > 0 && (
                    <div style={{fontSize:13,marginTop:8,fontWeight:700,textAlign:'right',borderTop:'1px solid var(--border)',paddingTop:6}}>
                      외주 총 차감 <span style={{color:'var(--danger)'}}>{defRegMonthly.outsource.reduce((s,g)=>s+(g.total_loss||0),0).toLocaleString()}원</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <table>
            <thead><tr>
              <th>발생일</th><th>검사유형</th><th>출처</th><th>품번</th><th>품명</th>
              <th>불량유형</th><th>검사수량</th><th>불량수량</th><th>불량율</th><th>로스금액</th>
              <th>상태</th><th>검토자</th><th>라인/공정</th><th>불량원인</th><th>처리조치</th><th>등록자</th><th>삭제</th>
            </tr></thead>
            <tbody>
              {defRegList.length === 0 && <tr><td colSpan={17} className="empty">등록된 불량 없음</td></tr>}
              {defRegList.map(r => (
                <tr key={r.id}>
                  <td>{r.defect_date}</td>
                  <td><span className={`badge ${r.inspect_type==='공정검사'?'badge-blue':'badge-amber'}`}>{r.inspect_type}</span></td>
                  <td>
                    {r.source_type === '외주'
                      ? <span className="badge badge-orange" title={r.partner_name||r.partner_id}>🚚 {r.partner_name||r.partner_id||'외주'}</span>
                      : <span className="badge badge-blue">🏭 자체</span>}
                  </td>
                  <td style={{fontFamily:'monospace',fontSize:11}}>{r.part_no}</td>
                  <td>{r.part_name||'—'}</td>
                  <td>{r.defect_type}</td>
                  <td style={{textAlign:'right'}}>{r.inspect_qty?.toLocaleString()}</td>
                  <td style={{textAlign:'right',color:'var(--danger)',fontWeight:600}}>{r.defect_qty?.toLocaleString()}</td>
                  <td style={{textAlign:'right'}}>
                    {r.defect_rate!=null ? <span className={`badge ${r.defect_rate>5?'badge-red':r.defect_rate>2?'badge-amber':'badge-green'}`}>{r.defect_rate}%</span> : '—'}
                  </td>
                  <td style={{textAlign:'right',color:'var(--danger)',fontWeight:r.loss_amount>0?600:400}}>
                    {r.loss_amount>0 ? r.loss_amount.toLocaleString()+'원' : '—'}
                  </td>
                  <td>
                    {r.status==='등록'    && <span className="badge badge-blue">등록</span>}
                    {r.status==='검토중'  && <span className="badge badge-amber">검토중</span>}
                    {r.status==='개선완료' && <span className="badge badge-green">개선완료</span>}
                    {r.status==='종결'    && <span className="badge" style={{background:'var(--bg-card)',color:'var(--text-sm)',border:'1px solid var(--border)'}}>종결</span>}
                  </td>
                  <td style={{fontSize:11,color:'var(--text-sm)'}}>{r.reviewer||'—'}</td>
                  <td>{r.line_no||'—'}</td>
                  <td style={{maxWidth:120,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.cause||'—'}</td>
                  <td style={{maxWidth:120,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.action_taken||'—'}</td>
                  <td style={{fontSize:11,color:'var(--text-sm)'}}>{r.registered_by||'—'}</td>
                  <td style={{whiteSpace:'nowrap'}}>
                    <button className="btn btn-xs btn-outline" style={{marginRight:4}} onClick={()=>
                      r.inspect_type==='출하검사' ? printOqcReport(r) : printIpqcReport(r)
                    }>🖨 성적서</button>
                    <button className="btn btn-xs btn-outline" style={{marginRight:4}} onClick={()=>setEditDefReg({...r})}>수정</button>
                    <button className="btn btn-xs btn-danger" onClick={async()=>{if(window.confirm('삭제?')){await api.delete(`/quality/defect-reg/${r.id}`);load()}}}>삭제</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      {showDefRegModal && (
        <div className="modal-overlay">
          <div className="modal" style={{maxWidth:560}}>
            <h3>공정/출하 불량 등록</h3>
            <div className="grid-2">
              <div className="form-group">
                <label>발생일 *</label>
                <input type="date" value={defRegForm.defect_date}
                  onChange={e=>setDefRegForm(p=>({...p,defect_date:e.target.value}))} />
              </div>
              <div className="form-group">
                <label>검사유형</label>
                <select value={defRegForm.inspect_type}
                  onChange={e=>setDefRegForm(p=>({...p,inspect_type:e.target.value}))}>
                  <option>공정검사</option><option>출하검사</option>
                </select>
              </div>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label>발생경로 *</label>
                <select value={defRegForm.source_type}
                  onChange={e=>setDefRegForm(p=>({...p,source_type:e.target.value,partner_id:''}))}>
                  <option value="자체생산">🏭 자체생산</option>
                  <option value="외주">🚚 외주업체</option>
                </select>
              </div>
              {defRegForm.source_type === '외주' && (
                <div className="form-group">
                  <label>외주업체 *</label>
                  <select value={defRegForm.partner_id}
                    onChange={e=>setDefRegForm(p=>({...p,partner_id:e.target.value}))}>
                    <option value="">-- 업체 선택 --</option>
                    {partners.filter(p=>p.partner_type==='외주처'||p.partner_type==='공용').map(p=>(
                      <option key={p.partner_id} value={p.partner_id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label>품번 *</label>
                <div style={{position:'relative'}}>
                  <input value={defRegForm.part_no} autoComplete="off" placeholder="품번/품명 입력 후 선택"
                    onChange={e=>{
                      const q = e.target.value
                      setDefRegForm(p=>({...p,part_no:q,part_name:''}))
                      const ql = q.toLowerCase()
                      setPartAcList(ql.length >= 1
                        ? itemMaster.filter(it=>
                            it.part_no.toLowerCase().includes(ql) ||
                            (it.name||'').toLowerCase().includes(ql)
                          ).slice(0,15)
                        : [])
                      setPartAcOpen(ql.length >= 1)
                    }}
                    onBlur={()=>setTimeout(()=>setPartAcOpen(false),160)}
                  />
                  {partAcOpen && partAcList.length > 0 && (
                    <div style={{position:'absolute',top:'100%',left:0,right:0,background:'#fff',border:'1px solid #cbd5e1',borderRadius:6,boxShadow:'0 6px 20px rgba(0,0,0,0.18)',zIndex:9999,maxHeight:200,overflowY:'auto'}}>
                      {partAcList.map(it=>(
                        <div key={it.part_no}
                          style={{padding:'7px 12px',cursor:'pointer',borderBottom:'1px solid #e2e8f0',fontSize:13,background:'#fff'}}
                          onMouseEnter={e=>e.currentTarget.style.background='#f0f9ff'}
                          onMouseLeave={e=>e.currentTarget.style.background='#fff'}
                          onMouseDown={()=>{
                            setDefRegForm(p=>({...p,part_no:it.part_no,part_name:it.name||'',unit_price:it.std_sell_price||0}))
                            setPartAcOpen(false)
                            setPartAcList([])
                          }}>
                          <span style={{fontFamily:'monospace',fontSize:11,color:'#1d4ed8',marginRight:8,fontWeight:600}}>{it.part_no}</span>
                          <span style={{fontSize:12,color:'#1e293b'}}>{it.name}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="form-group">
                <label>품명</label>
                <input value={defRegForm.part_name} placeholder="품번 선택 시 자동입력"
                  onChange={e=>setDefRegForm(p=>({...p,part_name:e.target.value}))} />
              </div>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label>불량유형 *</label>
                <input value={defRegForm.defect_type} placeholder="치수불량, 외관불량..."
                  onChange={e=>setDefRegForm(p=>({...p,defect_type:e.target.value}))} />
              </div>
              <div className="form-group">
                <label>라인/공정</label>
                <input value={defRegForm.line_no} placeholder="예: IMM-01, 2공정"
                  onChange={e=>setDefRegForm(p=>({...p,line_no:e.target.value}))} />
              </div>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label>검사수량</label>
                <input type="number" value={defRegForm.inspect_qty}
                  onChange={e=>setDefRegForm(p=>({...p,inspect_qty:+e.target.value}))} />
              </div>
              <div className="form-group">
                <label>불량수량</label>
                <input type="number" value={defRegForm.defect_qty}
                  onChange={e=>setDefRegForm(p=>({...p,defect_qty:+e.target.value}))} />
              </div>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label>단가 (원) <span style={{fontSize:11,color:'var(--text-sm)'}}>— 로스금액 계산용</span></label>
                <input type="number" value={defRegForm.unit_price}
                  onChange={e=>setDefRegForm(p=>({...p,unit_price:+e.target.value}))} />
              </div>
              <div className="form-group">
                <label>로스금액</label>
                <div style={{padding:'6px 10px',background:'var(--bg)',border:'1px solid var(--border)',borderRadius:6,fontSize:13,color:'var(--danger)',fontWeight:600}}>
                  {(defRegForm.defect_qty * defRegForm.unit_price).toLocaleString()}원
                </div>
              </div>
            </div>
            <div className="form-group">
              <label>등록자</label>
              <input value={defRegForm.registered_by}
                onChange={e=>setDefRegForm(p=>({...p,registered_by:e.target.value}))} />
            </div>
            <div className="form-group">
              <label>불량원인</label>
              <input value={defRegForm.cause} placeholder="원재료 이물, 금형마모..."
                onChange={e=>setDefRegForm(p=>({...p,cause:e.target.value}))} />
            </div>
            <div className="form-group">
              <label>처리조치</label>
              <input value={defRegForm.action_taken} placeholder="전수선별, 반품, 재작업..."
                onChange={e=>setDefRegForm(p=>({...p,action_taken:e.target.value}))} />
            </div>
            <div className="form-group">
              <label>비고</label>
              <input value={defRegForm.note}
                onChange={e=>setDefRegForm(p=>({...p,note:e.target.value}))} />
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={()=>setShowDefRegModal(false)}>취소</button>
              <button className="btn btn-primary" onClick={async()=>{
                if(!defRegForm.part_no||!defRegForm.defect_type) return alert('품번과 불량유형은 필수입니다')
                try {
                  if(defRegForm.source_type==='외주'&&!defRegForm.partner_id) return alert('외주 선택 시 업체를 선택해주세요')
                  await api.post('/quality/defect-reg', defRegForm)
                  setShowDefRegModal(false)
                  setDefRegForm({defect_date:new Date().toISOString().slice(0,10),inspect_type:'공정검사',source_type:'자체생산',partner_id:'',part_no:'',part_name:'',defect_type:'',defect_qty:0,inspect_qty:0,unit_price:0,line_no:'',cause:'',action_taken:'',note:''})
                  load()
                } catch(e) { alert(e.response?.data?.detail||'저장 실패') }
              }}>저장</button>
            </div>
          </div>
        </div>
      )}

      {editDefReg && (
        <div className="modal-overlay">
          <div className="modal" style={{maxWidth:480}}>
            <h3>불량 수정</h3>
            <div className="grid-2">
              <div className="form-group">
                <label>발생일</label>
                <input type="date" value={editDefReg.defect_date}
                  onChange={e=>setEditDefReg(p=>({...p,defect_date:e.target.value}))} />
              </div>
              <div className="form-group">
                <label>품번</label>
                <input value={editDefReg.part_no}
                  onChange={e=>setEditDefReg(p=>({...p,part_no:e.target.value}))} />
              </div>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label>불량유형</label>
                <input value={editDefReg.defect_type}
                  onChange={e=>setEditDefReg(p=>({...p,defect_type:e.target.value}))} />
              </div>
              <div className="form-group">
                <label>불량원인</label>
                <input value={editDefReg.cause||''}
                  onChange={e=>setEditDefReg(p=>({...p,cause:e.target.value}))} />
              </div>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label>검사수량</label>
                <input type="number" value={editDefReg.inspect_qty||0}
                  onChange={e=>setEditDefReg(p=>({...p,inspect_qty:+e.target.value}))} />
              </div>
              <div className="form-group">
                <label>불량수량</label>
                <input type="number" value={editDefReg.defect_qty||0}
                  onChange={e=>setEditDefReg(p=>({...p,defect_qty:+e.target.value}))} />
              </div>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label>단가 (원)</label>
                <input type="number" value={editDefReg.unit_price||0}
                  onChange={e=>setEditDefReg(p=>({...p,unit_price:+e.target.value}))} />
              </div>
              <div className="form-group">
                <label>로스금액</label>
                <div style={{padding:'6px 10px',background:'var(--bg)',border:'1px solid var(--border)',borderRadius:6,fontSize:13,color:'var(--danger)',fontWeight:600}}>
                  {((editDefReg.defect_qty||0)*(editDefReg.unit_price||0)).toLocaleString()}원
                </div>
              </div>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label>처리조치</label>
                <input value={editDefReg.action_taken||''}
                  onChange={e=>setEditDefReg(p=>({...p,action_taken:e.target.value}))} />
              </div>
              <div className="form-group">
                <label>비고</label>
                <input value={editDefReg.note||''}
                  onChange={e=>setEditDefReg(p=>({...p,note:e.target.value}))} />
              </div>
            </div>
            <div style={{borderTop:'1px solid var(--border)',marginTop:12,paddingTop:12}}>
              <div style={{fontWeight:600,marginBottom:8,fontSize:13}}>🔄 개선 워크플로우</div>
              <div style={{display:'flex',gap:6,marginBottom:10,flexWrap:'wrap'}}>
                {['등록','검토중','개선완료','종결'].map(s=>(
                  <button key={s} className={`btn btn-sm ${editDefReg.status===s?'btn-primary':'btn-outline'}`}
                    onClick={()=>setEditDefReg(p=>({...p,status:s}))}>
                    {s==='등록'&&'📋 '}{s==='검토중'&&'🔍 '}{s==='개선완료'&&'✅ '}{s==='종결'&&'🔒 '}{s}
                  </button>
                ))}
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label>검토자 (생산부서)</label>
                  <input value={editDefReg.reviewer||''} placeholder="담당자 이름"
                    onChange={e=>setEditDefReg(p=>({...p,reviewer:e.target.value}))} />
                </div>
                <div className="form-group">
                  <label>검토완료일</label>
                  <input type="date" value={editDefReg.reviewed_at||''}
                    onChange={e=>setEditDefReg(p=>({...p,reviewed_at:e.target.value||null}))} />
                </div>
              </div>
              <div className="form-group">
                <label>개선내용 (생산부서 입력)</label>
                <input value={editDefReg.improvement_note||''} placeholder="원인분석, 개선조치, 재발방지책..."
                  onChange={e=>setEditDefReg(p=>({...p,improvement_note:e.target.value}))} />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={()=>setEditDefReg(null)}>취소</button>
              <button className="btn btn-primary" onClick={async()=>{
                try {
                  await api.patch(`/quality/defect-reg/${editDefReg.id}`, {
                    defect_date: editDefReg.defect_date,
                    part_no: editDefReg.part_no,
                    defect_type: editDefReg.defect_type,
                    inspect_qty: editDefReg.inspect_qty,
                    defect_qty: editDefReg.defect_qty,
                    unit_price: editDefReg.unit_price||0,
                    cause: editDefReg.cause,
                    action_taken: editDefReg.action_taken,
                    note: editDefReg.note,
                    status: editDefReg.status,
                    improvement_note: editDefReg.improvement_note,
                    reviewer: editDefReg.reviewer,
                    reviewed_at: editDefReg.reviewed_at||null,
                  })
                  setEditDefReg(null)
                  load()
                } catch(e) { alert(e.response?.data?.detail||'저장 실패') }
              }}>저장</button>
            </div>
          </div>
        </div>
      )}

      {tab === 'drawing' && <DrawingLookupPanel items={itemMaster} />}
      {tab === 'procedures' && <QualityProcedures />}
      {tab === 'forms' && <QualityFormsLibrary />}
      {tab === 'report' && <QualityReportPanel />}

      {tab === 'monthly' && (() => {
        const itemNameMap = Object.fromEntries(itemMaster.map(it => [it.part_no, it.name]))
        const filtered = monthlyReceipts.filter(r => (r.receipt_date || '').slice(0,7) === monthlyYM)
        const byPartner = {}
        filtered.forEach(r => {
          const key = r.partner_id || '—'
          if (!byPartner[key]) byPartner[key] = { partner_id: key, count: 0, qty: 0, amount: 0 }
          byPartner[key].count++
          byPartner[key].qty += r.qty || 0
          byPartner[key].amount += (r.qty || 0) * (r.unit_price || 0)
        })
        const partnerRows = Object.values(byPartner).sort((a,b) => b.amount - a.amount)
        const totalAmt = filtered.reduce((s,r) => s + (r.qty||0)*(r.unit_price||0), 0)
        const exportMonthlyExcel = async () => {
          const XLSX = await import('xlsx')
          const wb = XLSX.utils.book_new()

          // 시트1: 협력사별 집계
          const sumHeader = [['협력사', '입고건수', '총수량', '총금액(원)']]
          const sumRows = partnerRows.map(p => [p.partner_id, p.count, p.qty, p.amount])
          sumRows.push(['합계', filtered.length, filtered.reduce((s,r)=>s+(r.qty||0),0), totalAmt])
          const ws1 = XLSX.utils.aoa_to_sheet([...sumHeader, ...sumRows])
          ws1['!cols'] = [{wch:20},{wch:10},{wch:12},{wch:14}]
          XLSX.utils.book_append_sheet(wb, ws1, '협력사별집계')

          // 시트2: 입고 명세
          const detHeader = [['입고일','GR번호','협력사','품번','품명','수량','단가','금액(원)','상태']]
          const detRows = [...filtered].sort((a,b)=>a.receipt_date>b.receipt_date?1:-1).map(r => [
            r.receipt_date, r.gr_no, r.partner_id, r.part_no,
            r.part_name||r.item_name||itemNameMap[r.part_no]||'',
            r.qty||0, r.unit_price||0, (r.qty||0)*(r.unit_price||0), r.status||''
          ])
          const ws2 = XLSX.utils.aoa_to_sheet([...detHeader, ...detRows])
          ws2['!cols'] = [{wch:12},{wch:20},{wch:16},{wch:16},{wch:30},{wch:10},{wch:10},{wch:14},{wch:10}]
          XLSX.utils.book_append_sheet(wb, ws2, '입고명세')

          XLSX.writeFile(wb, `월별입고현황_${monthlyYM}.xlsx`)
        }

        return (
          <div>
            {/* 월 선택 헤더 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18, padding: '12px 0' }}>
              <input type="month" value={monthlyYM} onChange={e => setMonthlyYM(e.target.value)}
                style={{ padding: '6px 12px', border: '1px solid var(--border)', borderRadius: 4, fontSize: 14, fontWeight: 600 }} />
              {monthlyLoading
                ? <span style={{ fontSize: 12, color: 'var(--text-sm)' }}>로딩 중...</span>
                : <span style={{ fontSize: 13, color: 'var(--text-sm)' }}>
                    <b>{filtered.length}</b>건 · <b>{totalAmt.toLocaleString()}</b>원
                  </span>
              }
              <button className="btn btn-sm btn-outline" onClick={exportMonthlyExcel}
                style={{ marginLeft: 'auto' }}>
                📥 엑셀 다운로드
              </button>
            </div>

            {/* 협력사별 집계 */}
            <div style={{ marginBottom: 24 }}>
              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8, color: '#0d1f3c' }}>협력사별 집계</div>
              <div className="table-wrap">
                <table>
                  <thead><tr>
                    <th>협력사</th><th style={{textAlign:'right'}}>입고건수</th>
                    <th style={{textAlign:'right'}}>총수량</th><th style={{textAlign:'right'}}>총금액(원)</th>
                  </tr></thead>
                  <tbody>
                    {partnerRows.length === 0 && <tr><td colSpan={4} className="empty">데이터 없음</td></tr>}
                    {partnerRows.map(p => (
                      <tr key={p.partner_id}>
                        <td>{p.partner_id}</td>
                        <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{p.count}</td>
                        <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{p.qty.toLocaleString()}</td>
                        <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums',fontWeight:600}}>{p.amount.toLocaleString()}</td>
                      </tr>
                    ))}
                    {partnerRows.length > 0 && (
                      <tr style={{fontWeight:700,background:'#f0f3f8'}}>
                        <td>합계</td>
                        <td style={{textAlign:'right'}}>{filtered.length}</td>
                        <td style={{textAlign:'right'}}>{filtered.reduce((s,r)=>s+(r.qty||0),0).toLocaleString()}</td>
                        <td style={{textAlign:'right'}}>{totalAmt.toLocaleString()}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 상세 입고 명세 */}
            <div>
              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8, color: '#0d1f3c' }}>입고 명세</div>
              <div className="table-wrap">
                <table>
                  <thead><tr>
                    <th>입고일</th><th>GR번호</th><th>협력사</th><th>품번</th><th>품명</th>
                    <th style={{textAlign:'right'}}>수량</th><th style={{textAlign:'right'}}>단가</th><th style={{textAlign:'right'}}>금액(원)</th>
                    <th>상태</th>
                  </tr></thead>
                  <tbody>
                    {filtered.length === 0 && <tr><td colSpan={9} className="empty">해당 월 입고 없음</td></tr>}
                    {filtered.sort((a,b)=>a.receipt_date>b.receipt_date?1:-1).map(r => (
                      <tr key={r.gr_no}>
                        <td style={{fontSize:11}}>{r.receipt_date}</td>
                        <td style={{fontFamily:'monospace',fontSize:11}}>{r.gr_no}</td>
                        <td style={{fontSize:12}}>{r.partner_id}</td>
                        <td style={{fontSize:11,color:'var(--text-sm)'}}>{r.part_no}</td>
                        <td style={{fontSize:12,maxWidth:160,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.part_name||r.item_name||itemNameMap[r.part_no]||'—'}</td>
                        <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{(r.qty||0).toLocaleString()}</td>
                        <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{(r.unit_price||0).toLocaleString()}</td>
                        <td style={{textAlign:'right',fontVariantNumeric:'tabular-nums',fontWeight:600}}>{((r.qty||0)*(r.unit_price||0)).toLocaleString()}</td>
                        <td><span className="badge badge-blue" style={{fontSize:10}}>{r.status||'—'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )
      })()}

      {showNcrModal && (
        <NcrCreateModal onClose={()=>setShowNcrModal(false)} onSaved={()=>{setShowNcrModal(false);load()}} />
      )}

      {ncrDetail && (
        <NcrDetailModal ncr={ncrDetail} isManager={isManager} onClose={()=>setNcrDetail(null)} onSaved={()=>{setNcrDetail(null);load()}} />
      )}

      {showInspModal && (
        <InspectionModal
          prefill={typeof showInspModal === 'object' ? showInspModal : null}
          onClose={() => setShowInspModal(false)}
          onSaved={(meta) => {
            setShowInspModal(false)
            load()
            if (meta?.ncrCreated) {
              setTimeout(() => {
                alert(`✅ 검사결과가 저장됐습니다.\n\n불량 ${meta.failQty}개 / 처리방법 [${meta.disposal}] → 부적합관리(NCR)에 자동 등록됐습니다.\n\n부적합관리 탭에서 확인하세요.`)
              }, 100)
            }
          }}
        />
      )}

      {showStdModal && (
        <StandardModal
          editStd={editStd}
          onClose={() => setShowStdModal(false)}
          onSaved={() => { setShowStdModal(false); load() }}
        />
      )}

      {showModal && <ClaimModal onClose={() => setShowModal(false)} onSaved={() => { setShowModal(false); load() }} />}

      {detailClaim && (
        <ClaimDetailModal claim={detailClaim} onClose={() => setDetailClaim(null)} onSaved={() => { setDetailClaim(null); load() }} />
      )}
    </div>
  )
}

function ClaimDetailModal({ claim, onClose, onSaved }) {
  const D8_STEPS = [
    { key: 'd1', label: 'D1 팀 구성', dateKey: 'd1_date' },
    { key: 'd2', label: 'D2 문제 기술', dateKey: 'd2_date' },
    { key: 'd3', label: 'D3 봉쇄조치', dateKey: 'd3_date' },
    { key: 'd4', label: 'D4 근본원인', dateKey: 'd4_date' },
    { key: 'd5', label: 'D5 시정조치', dateKey: 'd5_date' },
    { key: 'd6', label: 'D6 실행확인', dateKey: 'd6_date' },
    { key: 'd7', label: 'D7 재발방지', dateKey: 'd7_date' },
    { key: 'd8', label: 'D8 효과검증', dateKey: 'd8_date' },
  ]
  const fieldKey = s => `${s.key}_${s.key === 'd1' ? 'team' : s.key === 'd2' ? 'desc' : s.key === 'd3' ? 'containment' : s.key === 'd4' ? 'root_cause' : s.key === 'd5' ? 'corrective' : s.key === 'd6' ? 'implemented' : s.key === 'd7' ? 'preventive' : 'verification'}`
  const [form, setForm] = React.useState(() => {
    const init = {}
    D8_STEPS.forEach(s => { init[fieldKey(s)] = claim[fieldKey(s)] || ''; init[s.dateKey] = claim[s.dateKey] || '' })
    return init
  })
  const [saving, setSaving] = React.useState(false)

  const save = async () => {
    setSaving(true)
    try {
      await api.patch(`/quality/claims/${claim.claim_no}`, form)
      onSaved()
    } catch (e) { alert('저장 실패: ' + (e.response?.data?.detail || e.message)) }
    finally { setSaving(false) }
  }

  const completedCount = D8_STEPS.filter(s => form[s.dateKey]).length

  return (
    <div className="modal-overlay">
      <div className="modal modal-lg" style={{ maxWidth: 700 }}>
        <h3 style={{ marginBottom: 4 }}>클레임 8D — {claim.claim_no}</h3>
        <div style={{ fontSize: 12, color: '#64748b', marginBottom: 16 }}>
          {claim.defect_type} | {claim.partner_id} | {claim.occur_date} | 불량수: {claim.defect_qty}
        </div>

        {/* 진행도 */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 16 }}>
          {D8_STEPS.map((s, i) => (
            <div key={s.key} style={{
              flex: 1, textAlign: 'center', padding: '4px 2px', borderRadius: 4, fontSize: 10,
              background: form[s.dateKey] ? '#16a34a' : '#e2e8f0',
              color: form[s.dateKey] ? '#fff' : '#64748b', fontWeight: 600
            }}>{s.key.toUpperCase()}</div>
          ))}
        </div>
        <div style={{ fontSize: 11, color: '#64748b', marginBottom: 12 }}>완료 {completedCount}/8 단계</div>

        {/* 5-WHY 요약 */}
        <table style={{ width: '100%', fontSize: 12, marginBottom: 16 }}>
          <tbody>
            <tr><td style={{ width: 100, color: '#64748b' }}>4M</td><td>{claim.m4_category || '—'}</td></tr>
            {[1,2,3,4,5].map(n => claim[`why${n}`] && <tr key={n}><td>WHY {n}</td><td>{claim[`why${n}`]}</td></tr>)}
          </tbody>
        </table>

        {/* 8D 입력 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 400, overflowY: 'auto' }}>
          {D8_STEPS.map(s => (
            <div key={s.key} style={{ background: '#f8fafc', borderRadius: 8, padding: 12, border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontWeight: 600, fontSize: 13, color: '#1e3a5f' }}>{s.label}</span>
                <input type="date" value={form[s.dateKey]}
                  onChange={e => setForm(f => ({ ...f, [s.dateKey]: e.target.value }))}
                  style={{ fontSize: 11, padding: '2px 6px', border: '1px solid var(--border)', borderRadius: 4 }} />
              </div>
              <textarea rows={2} value={form[fieldKey(s)]}
                onChange={e => setForm(f => ({ ...f, [fieldKey(s)]: e.target.value }))}
                style={{ width: '100%', fontSize: 12, border: '1px solid var(--border)', borderRadius: 4, padding: '4px 8px', resize: 'vertical' }} />
            </div>
          ))}
        </div>

        <div className="modal-footer" style={{ marginTop: 16 }}>
          <button className="btn btn-outline" onClick={onClose}>닫기</button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? '저장 중...' : '저장'}</button>
        </div>
      </div>
    </div>
  )
}


// ════════════════════════════════════════════════════════════════════
// OQC 출하검사 탭
// ════════════════════════════════════════════════════════════════════
function OqcTab({ oqcList, oqcPending, onRefresh, showOqcModal, setShowOqcModal, oqcForm, setOqcForm, oqcEditTarget, setOqcEditTarget }) {
  const [filterPartner, setFilterPartner] = React.useState('')
  const [filterResult, setFilterResult] = React.useState('')
  const [selectedOqc, setSelectedOqc] = React.useState(null)
  const [viewTab, setViewTab] = React.useState('list') // 'list' | 'pending'

  const filtered = oqcList.filter(o => {
    if (filterPartner && !(o.partner_name||'').includes(filterPartner) && !(o.partner_id||'').includes(filterPartner)) return false
    if (filterResult && o.result !== filterResult) return false
    return true
  })

  const resultColor = (r) => {
    if (r === '합격') return '#16a34a'
    if (r === '불합격') return '#dc2626'
    return '#d97706'
  }

  const handlePrint = (o) => {
    const docNo = `OQC-${(o.ship_date||'').replace(/-/g,'')}-${String(o.id||'001').padStart(3,'0')}`
    const jColor = o.result === '합격' ? '#16a34a' : '#dc2626'

    let dimItems = []
    if (o.measurements) { try { dimItems = JSON.parse(o.measurements) } catch(e) {} }
    while (dimItems.length < 5) dimItems.push({name:'', spec:'', shots:['','',''], result:''})
    const shotCols = Math.max(3, ...dimItems.map(d=>(d.shots||[]).length))
    const shotHeaders = Array.from({length:shotCols},(_,i)=>`<th style="width:60px">측정${i+1}</th>`).join('')
    const dimRows = dimItems.map((d,i) => {
      const shots = Array.from({length:shotCols},(_,ci)=>(d.shots||[])[ci]||'')
      const jCell = d.result==='AC'||d.result==='합격'
        ? `<td style="text-align:center;color:#16a34a;font-weight:900">AC</td>`
        : d.result==='RE'||d.result==='불합격'
        ? `<td style="text-align:center;color:#dc2626;font-weight:900">RE</td>`
        : `<td></td>`
      return `<tr style="height:26px"><td style="text-align:center;color:#666">${i+1}</td><td>${d.name||''}</td><td style="text-align:center;font-family:monospace">${d.spec||''}</td>${shots.map(s=>`<td style="text-align:center;font-family:monospace">${s}</td>`).join('')}${jCell}</tr>`
    }).join('')

    const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
<title>출하검사 성적서 ${docNo}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:'맑은 고딕',Arial,sans-serif;font-size:10.5pt;padding:10mm 12mm;color:#111}
  h1{text-align:center;font-size:18pt;letter-spacing:5px;margin-bottom:6px;font-weight:900}
  .sub{text-align:center;font-size:9pt;color:#1d4ed8;margin-bottom:14px;font-style:italic}
  .box4{display:grid;grid-template-columns:repeat(4,1fr);border:1.5px solid #000}
  .box2{display:grid;grid-template-columns:repeat(2,1fr);border:1.5px solid #000}
  .box4>div,.box2>div{border-right:1px solid #000;border-bottom:1px solid #000;padding:4px 8px}
  .box4>div:last-child,.box2>div:last-child{border-right:none}
  .lbl{font-size:7.5pt;color:#555;font-weight:700;display:block;margin-bottom:2px}
  .val{font-size:9.5pt;font-weight:700}
  .sh{background:#0d1f3c;color:#fff;padding:4px 10px;font-size:9pt;font-weight:900;margin:8px 0 0;letter-spacing:1px}
  table{width:100%;border-collapse:collapse;margin-top:4px}
  th,td{border:1px solid #bbb;padding:3px 5px;font-size:9pt}
  th{background:#e8edf5;font-weight:700;text-align:center}
  td{vertical-align:middle}
  .judgment{font-size:17pt;font-weight:900;color:${jColor};border:2.5px solid ${jColor};padding:4px 22px;display:inline-block;border-radius:4px;letter-spacing:2px}
  .sign-row{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:14px}
  .sign-box{border:1px solid #aaa;border-radius:4px;padding:8px 10px;min-height:52px}
  .sign-title{font-size:9pt;color:#333;font-weight:700;margin-bottom:4px}
  .footer{display:flex;justify-content:space-between;margin-top:10px;font-size:7.5pt;color:#888;border-top:1px solid #ddd;padding-top:6px}
  @media print{body{padding:7mm 10mm}@page{margin:5mm}}
</style></head><body>
<div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:6px">
  <div><div style="font-size:10pt;font-weight:900;color:#0d1f3c">주식회사 넥스젬</div><div style="font-size:8pt;color:#777">품질보증부 (QA)</div></div>
  <div style="text-align:right"><div style="font-size:8.5pt">문서번호: <strong>${docNo}</strong></div><div style="font-size:8pt;color:#777">발행일: ${new Date().toLocaleDateString('ko-KR')}</div></div>
</div>
<h1>출하검사 성적서</h1>
<div class="sub">OUTGOING QUALITY CONTROL REPORT (IATF 16949 §8.6)</div>

<div class="sh">1. 기본 정보</div>
<div class="box4">
  <div><span class="lbl">출하번호</span><span class="val">${o.sh_no}</span></div>
  <div><span class="lbl">수주번호</span><span class="val">${o.so_no||'—'}</span></div>
  <div><span class="lbl">출하일</span><span class="val">${o.ship_date||'—'}</span></div>
  <div><span class="lbl">검사일</span><span class="val">${o.inspect_date||'—'}</span></div>
</div>
<div class="box4" style="border-top:none">
  <div><span class="lbl">납품처</span><span class="val">${o.partner_name||o.partner_id||'—'}</span></div>
  <div><span class="lbl">품번</span><span class="val" style="font-family:monospace">${o.part_no||'—'}</span></div>
  <div><span class="lbl">품명</span><span class="val">${o.part_name||'—'}</span></div>
  <div><span class="lbl">검사자</span><span class="val">${o.inspector||'—'}</span></div>
</div>

<div class="sh">2. 수량 검사 결과</div>
<div class="box4" style="margin-bottom:0">
  <div><span class="lbl">출하수량</span><span class="val">${(o.ship_qty||0).toLocaleString()}</span></div>
  <div><span class="lbl">검사수량</span><span class="val">${(o.inspect_qty||0).toLocaleString()}</span></div>
  <div><span class="lbl">합격수량</span><span class="val" style="color:#16a34a">${(o.pass_qty||0).toLocaleString()}</span></div>
  <div><span class="lbl">불량수량</span><span class="val" style="color:${(o.fail_qty||0)>0?'#dc2626':'inherit'}">${(o.fail_qty||0).toLocaleString()}</span></div>
</div>
<div class="box2" style="border-top:none">
  <div><span class="lbl">외관검사</span><span class="val">${o.appearance_ok===true?'합격 ○':o.appearance_ok===false?'불합격 ×':'—'}</span></div>
  <div><span class="lbl">불량 내용</span><span class="val" style="color:${o.defect_note?'#dc2626':'inherit'}">${o.defect_note||'—'}</span></div>
</div>

<div class="sh">3. 치수 측정 성적 (Dimensional Inspection)</div>
<table>
  <thead><tr><th style="width:28px">No</th><th style="min-width:100px">측정 항목</th><th style="width:90px">규격 (Spec)</th>${shotHeaders}<th style="width:36px">판정</th></tr></thead>
  <tbody>${dimRows}</tbody>
</table>

<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px">
  <div style="font-size:9pt;color:#555">${o.note?'비고: '+o.note:''}</div>
  <div class="judgment">${o.result==='합격'?'합격 (PASS)':'불합격 (FAIL)'}</div>
</div>

<div class="sign-row">
  <div class="sign-box"><div class="sign-title">검사자 (서명)</div></div>
  <div class="sign-box"><div class="sign-title">확인자 (서명)</div></div>
  <div class="sign-box"><div class="sign-title">승인 (서명)</div></div>
</div>
<div class="footer">
  <span>주식회사 넥스젬 — 출하검사 절차 (IATF 16949 §8.6.1)</span>
  <span>출력일: ${new Date().toLocaleDateString('ko-KR')}</span>
</div>
</body></html>`
    const w = window.open('','_blank','width=1000,height=800')
    w.document.write(html)
    w.document.close()
    setTimeout(()=>w.print(),400)
  }

  return (
    <div>
      {/* 상단 뷰 전환 */}
      <div style={{display:'flex',gap:8,marginBottom:12,alignItems:'center'}}>
        <button className={`btn btn-sm ${viewTab==='pending'?'btn-primary':'btn-outline'}`} onClick={()=>setViewTab('pending')}>
          검사대기 ({oqcPending.length})
        </button>
        <button className={`btn btn-sm ${viewTab==='list'?'btn-primary':'btn-outline'}`} onClick={()=>setViewTab('list')}>
          검사완료 목록 ({oqcList.length})
        </button>
        {viewTab==='list' && <>
          <input style={{border:'1px solid var(--border)',borderRadius:4,padding:'4px 8px',fontSize:12,width:140}} placeholder="납품처 검색" value={filterPartner} onChange={e=>setFilterPartner(e.target.value)} />
          <select style={{border:'1px solid var(--border)',borderRadius:4,padding:'4px 8px',fontSize:12}} value={filterResult} onChange={e=>setFilterResult(e.target.value)}>
            <option value="">전체</option>
            <option value="합격">합격</option>
            <option value="불합격">불합격</option>
            <option value="검사대기">검사대기</option>
          </select>
        </>}
      </div>

      {/* 검사대기 탭 */}
      {viewTab==='pending' && (
        <div>
          <div style={{background:'var(--surface)',border:'1px solid var(--border)',borderRadius:6,overflow:'hidden'}}>
            <div style={{padding:'8px 14px',borderBottom:'1px solid var(--border)',background:'#fef9c3',display:'flex',justifyContent:'space-between'}}>
              <span style={{fontWeight:700,fontSize:12}}>OQC 미등록 출하건 (검사 대기)</span>
              <span style={{fontSize:11,color:'#92400e'}}>{oqcPending.length}건</span>
            </div>
            {oqcPending.length===0 && <div style={{padding:40,textAlign:'center',color:'var(--text-sm)',fontSize:12}}>대기 중인 출하건 없음</div>}
            <table style={{width:'100%',borderCollapse:'collapse'}}>
              {oqcPending.length>0 && <thead><tr style={{borderBottom:'1px solid var(--border)',background:'#f8fafc'}}>
                {['출하번호','수주번호','출하일','납품처','품번','품명','수량','액션'].map(h=><th key={h} style={{padding:'6px 10px',fontSize:11,fontWeight:700,textAlign:'left'}}>{h}</th>)}
              </tr></thead>}
              <tbody>
                {oqcPending.map(sh=>(
                  <tr key={sh.sh_no} style={{borderBottom:'1px solid var(--border)'}}>
                    <td style={{padding:'7px 10px',fontSize:12,fontFamily:'monospace'}}>{sh.sh_no}</td>
                    <td style={{padding:'7px 10px',fontSize:11,color:'var(--text-sm)'}}>{sh.so_no}</td>
                    <td style={{padding:'7px 10px',fontSize:11}}>{sh.ship_date}</td>
                    <td style={{padding:'7px 10px',fontSize:12,fontWeight:600}}>{sh.partner_name||sh.partner_id}</td>
                    <td style={{padding:'7px 10px',fontSize:11,fontFamily:'monospace'}}>{sh.part_no}</td>
                    <td style={{padding:'7px 10px',fontSize:11}}>{sh.part_name}</td>
                    <td style={{padding:'7px 10px',fontSize:11,textAlign:'right'}}>{(sh.ship_qty||0).toLocaleString()}</td>
                    <td style={{padding:'7px 10px'}}>
                      <button className="btn btn-xs btn-primary" onClick={()=>{
                        setOqcEditTarget(null)
                        setOqcForm({sh_no:sh.sh_no,inspect_date:new Date().toISOString().slice(0,10),inspector:'',inspect_qty:sh.ship_qty||0,pass_qty:sh.ship_qty||0,fail_qty:0,result:'합격',defect_note:'',appearance_ok:true,note:''})
                        setShowOqcModal(true)
                      }}>성적서 등록</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 완료 목록 탭 */}
      {viewTab==='list' && (
        <div>
          {selectedOqc && (
            <div style={{background:'var(--surface)',border:'1px solid var(--border)',borderRadius:6,padding:16,marginBottom:12}}>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}}>
                <span style={{fontWeight:700,fontSize:13}}>OQC 성적서 상세</span>
                <div style={{display:'flex',gap:6}}>
                  <button className="btn btn-xs btn-outline" onClick={()=>handlePrint(selectedOqc)}>🖨 출력</button>
                  <button className="btn btn-xs btn-outline" onClick={()=>{
                    setOqcEditTarget(selectedOqc)
                    setOqcForm({sh_no:selectedOqc.sh_no,inspect_date:selectedOqc.inspect_date,inspector:selectedOqc.inspector||'',inspect_qty:selectedOqc.inspect_qty,pass_qty:selectedOqc.pass_qty,fail_qty:selectedOqc.fail_qty||0,result:selectedOqc.result,defect_note:selectedOqc.defect_note||'',appearance_ok:selectedOqc.appearance_ok,note:selectedOqc.note||''})
                    setShowOqcModal(true)
                  }}>수정</button>
                  <button className="btn btn-xs btn-danger" onClick={async()=>{if(window.confirm('삭제하시겠습니까?')){await api.delete(`/quality/oqc/${selectedOqc.id}`);setSelectedOqc(null);onRefresh()}}}>삭제</button>
                  <button className="btn btn-xs btn-outline" onClick={()=>setSelectedOqc(null)}>닫기</button>
                </div>
              </div>
              <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:8,fontSize:12}}>
                {[['출하번호',selectedOqc.sh_no],['납품처',selectedOqc.partner_name||selectedOqc.partner_id],['품번',selectedOqc.part_no],['품명',selectedOqc.part_name],
                  ['출하일',selectedOqc.ship_date],['검사일',selectedOqc.inspect_date],['검사자',selectedOqc.inspector||'—'],['외관검사',selectedOqc.appearance_ok===true?'합격':selectedOqc.appearance_ok===false?'불합격':'—'],
                  ['출하수량',(selectedOqc.ship_qty||0).toLocaleString()],['검사수량',(selectedOqc.inspect_qty||0).toLocaleString()],['합격수량',(selectedOqc.pass_qty||0).toLocaleString()],['불량수량',(selectedOqc.fail_qty||0).toLocaleString()],
                ].map(([l,v])=>(
                  <div key={l} style={{background:'var(--bg)',border:'1px solid var(--border)',borderRadius:4,padding:'6px 10px'}}>
                    <div style={{fontSize:10,color:'var(--text-sm)',fontWeight:700}}>{l}</div>
                    <div style={{fontWeight:700,marginTop:2}}>{v}</div>
                  </div>
                ))}
              </div>
              {selectedOqc.defect_note && <div style={{marginTop:8,fontSize:12,color:'#dc2626'}}>불량내용: {selectedOqc.defect_note}</div>}
              {selectedOqc.note && <div style={{marginTop:4,fontSize:12,color:'var(--text-sm)'}}>비고: {selectedOqc.note}</div>}
            </div>
          )}
          <div style={{background:'var(--surface)',border:'1px solid var(--border)',borderRadius:6,overflow:'hidden'}}>
            <table style={{width:'100%',borderCollapse:'collapse'}}>
              <thead><tr style={{borderBottom:'1px solid var(--border)',background:'#f8fafc'}}>
                {['검사일','출하번호','납품처','품번','품명','검사수량','합격','불량','판정','검사자','액션'].map(h=>(
                  <th key={h} style={{padding:'7px 10px',fontSize:11,fontWeight:700,textAlign:'left'}}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {filtered.length===0 && <tr><td colSpan={11} style={{padding:40,textAlign:'center',color:'var(--text-sm)',fontSize:12}}>OQC 성적서 없음</td></tr>}
                {filtered.map(o=>(
                  <tr key={o.id} style={{borderBottom:'1px solid var(--border)',background:selectedOqc?.id===o.id?'#eff6ff':'',cursor:'pointer'}} onClick={()=>setSelectedOqc(selectedOqc?.id===o.id?null:o)}>
                    <td style={{padding:'7px 10px',fontSize:11}}>{o.inspect_date}</td>
                    <td style={{padding:'7px 10px',fontSize:11,fontFamily:'monospace'}}>{o.sh_no}</td>
                    <td style={{padding:'7px 10px',fontSize:12,fontWeight:600}}>{o.partner_name||o.partner_id}</td>
                    <td style={{padding:'7px 10px',fontSize:11,fontFamily:'monospace'}}>{o.part_no}</td>
                    <td style={{padding:'7px 10px',fontSize:11}}>{o.part_name}</td>
                    <td style={{padding:'7px 10px',fontSize:11,textAlign:'right'}}>{(o.inspect_qty||0).toLocaleString()}</td>
                    <td style={{padding:'7px 10px',fontSize:11,textAlign:'right',color:'#16a34a'}}>{(o.pass_qty||0).toLocaleString()}</td>
                    <td style={{padding:'7px 10px',fontSize:11,textAlign:'right',color:(o.fail_qty||0)>0?'#dc2626':'inherit'}}>{(o.fail_qty||0).toLocaleString()}</td>
                    <td style={{padding:'7px 10px'}}>
                      <span style={{fontWeight:900,fontSize:11,color:resultColor(o.result)}}>{o.result}</span>
                    </td>
                    <td style={{padding:'7px 10px',fontSize:11}}>{o.inspector||'—'}</td>
                    <td style={{padding:'7px 10px',whiteSpace:'nowrap'}} onClick={e=>e.stopPropagation()}>
                      <button className="btn btn-xs btn-outline" style={{marginRight:4}} onClick={()=>handlePrint(o)}>🖨</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* OQC 등록/수정 모달 */}
      {showOqcModal && oqcForm && (
        <OqcModal
          form={oqcForm} setForm={setOqcForm}
          editTarget={oqcEditTarget}
          onClose={()=>{setShowOqcModal(false);setOqcEditTarget(null)}}
          onSaved={()=>{setShowOqcModal(false);setOqcEditTarget(null);onRefresh()}}
        />
      )}
    </div>
  )
}

function OqcModal({ form, setForm, editTarget, onClose, onSaved }) {
  const set = (k,v) => setForm(f=>({...f,[k]:v}))

  const DEFAULT_DIMS = [
    { name:'외관 검사', spec:'스크래치/크랙/변형/이물 없음', shots:['','',''], result:'' },
    { name:'버 (Burr)', spec:'버 없음 (육안)', shots:['','',''], result:'' },
    { name:'게이트/파팅라인', spec:'처리 양호 (육안)', shots:['','',''], result:'' },
    { name:'치수 검사', spec:'도면 기준 ±0.2', shots:['','',''], result:'' },
    { name:'조립성 확인', spec:'조립 양호', shots:['','',''], result:'' },
  ]
  const initDims = () => {
    if (form.measurements) {
      try { const d = JSON.parse(form.measurements); if (Array.isArray(d) && d.length > 0) return d } catch(e) {}
    }
    return DEFAULT_DIMS.map(d=>({...d, shots:[...d.shots]}))
  }
  const [dims, setDims] = React.useState(initDims)
  const setDimField = (ri, field, val) => setDims(ds=>ds.map((d,i)=>i===ri?{...d,[field]:val}:d))
  const setShot = (ri, ci, val) => setDims(ds=>ds.map((d,i)=>i===ri?{...d,shots:d.shots.map((s,j)=>j===ci?val:s)}:d))
  const addDimRow = () => setDims(ds=>[...ds,{name:'',spec:'',shots:['','',''],result:''}])

  const submit = async () => {
    if (!form.sh_no) return alert('출하번호를 선택하세요')
    const activeDims = dims.filter(d=>d.name||d.spec||d.shots.some(s=>s))
    const payload = {...form, measurements: activeDims.length > 0 ? JSON.stringify(activeDims) : null}
    try {
      if (editTarget) { await api.patch(`/quality/oqc/${editTarget.id}`, payload) }
      else { await api.post('/quality/oqc', payload) }
      onSaved()
    } catch(e) { alert(e.response?.data?.detail || '저장 실패') }
  }

  const INP = {border:'1px solid var(--border)',borderRadius:4,padding:'3px 6px',fontSize:11,width:'100%',background:'var(--bg)',color:'var(--text)'}
  const rColor = r => r==='AC'?'#16a34a':r==='RE'?'#dc2626':'var(--text-sm)'

  return (
    <div className="modal-overlay">
      <div className="modal" style={{maxWidth:760,maxHeight:'92vh',overflowY:'auto'}}>
        <h3>{editTarget ? 'OQC 성적서 수정' : 'OQC 출하검사 성적서 등록'}</h3>

        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
          <div className="form-group">
            <label>출하번호 *</label>
            {editTarget
              ? <input value={form.sh_no} disabled style={{background:'var(--bg-secondary)'}} />
              : <input value={form.sh_no} onChange={e=>set('sh_no',e.target.value)} placeholder="SH-20261123-027" />
            }
          </div>
          <div className="form-group">
            <label>검사일 *</label>
            <input type="date" value={form.inspect_date} onChange={e=>set('inspect_date',e.target.value)} />
          </div>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr 1fr',gap:8}}>
          <div className="form-group">
            <label>검사자</label>
            <input value={form.inspector} onChange={e=>set('inspector',e.target.value)} placeholder="이름" />
          </div>
          <div className="form-group">
            <label>검사수량</label>
            <input type="number" value={form.inspect_qty} onChange={e=>{const q=+e.target.value;set('inspect_qty',q);set('pass_qty',q-(form.fail_qty||0))}} />
          </div>
          <div className="form-group">
            <label>불량수량</label>
            <input type="number" value={form.fail_qty} onChange={e=>{const f=+e.target.value;set('fail_qty',f);set('pass_qty',(form.inspect_qty||0)-f)}} />
          </div>
          <div className="form-group">
            <label>합격수량</label>
            <input type="number" value={form.pass_qty} readOnly style={{background:'var(--bg-secondary)'}} />
          </div>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:8}}>
          <div className="form-group">
            <label>외관검사</label>
            <select value={form.appearance_ok===true?'합격':form.appearance_ok===false?'불합격':'미실시'} onChange={e=>set('appearance_ok',e.target.value==='합격'?true:e.target.value==='불합격'?false:null)}>
              <option>합격</option><option>불합격</option><option>미실시</option>
            </select>
          </div>
          <div className="form-group">
            <label>불량 내용</label>
            <input value={form.defect_note} onChange={e=>set('defect_note',e.target.value)} placeholder="치수불량, 외관불량 등" />
          </div>
          <div className="form-group">
            <label>최종 판정</label>
            <select value={form.result} onChange={e=>set('result',e.target.value)} style={{fontWeight:900,color:form.result==='합격'?'#16a34a':form.result==='불합격'?'#dc2626':'#d97706'}}>
              <option value="합격">합격</option>
              <option value="불합격">불합격</option>
              <option value="검사대기">검사대기</option>
            </select>
          </div>
        </div>

        <div style={{margin:'10px 0 4px',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
          <span style={{fontWeight:700,fontSize:12}}>치수 측정 항목 (Dimensional Inspection)</span>
          <button className="btn btn-xs btn-outline" onClick={addDimRow}>＋ 행 추가</button>
        </div>
        <div style={{overflowX:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:11}}>
            <thead>
              <tr style={{background:'#e8edf5'}}>
                <th style={{border:'1px solid var(--border)',padding:'4px 6px',width:28}}>No</th>
                <th style={{border:'1px solid var(--border)',padding:'4px 6px',minWidth:100}}>측정 항목</th>
                <th style={{border:'1px solid var(--border)',padding:'4px 6px',width:90}}>규격 (Spec)</th>
                <th style={{border:'1px solid var(--border)',padding:'4px 6px',width:70}}>측정 1</th>
                <th style={{border:'1px solid var(--border)',padding:'4px 6px',width:70}}>측정 2</th>
                <th style={{border:'1px solid var(--border)',padding:'4px 6px',width:70}}>측정 3</th>
                <th style={{border:'1px solid var(--border)',padding:'4px 6px',width:60}}>판정</th>
              </tr>
            </thead>
            <tbody>
              {dims.map((d,ri)=>(
                <tr key={ri}>
                  <td style={{border:'1px solid var(--border)',padding:'2px 4px',textAlign:'center',color:'#888'}}>{ri+1}</td>
                  <td style={{border:'1px solid var(--border)',padding:'2px 4px'}}>
                    <input style={INP} value={d.name} onChange={e=>setDimField(ri,'name',e.target.value)} placeholder="예: 전체길이" />
                  </td>
                  <td style={{border:'1px solid var(--border)',padding:'2px 4px'}}>
                    <input style={INP} value={d.spec} onChange={e=>setDimField(ri,'spec',e.target.value)} placeholder="50 ± 0.1" />
                  </td>
                  {[0,1,2].map(ci=>(
                    <td key={ci} style={{border:'1px solid var(--border)',padding:'2px 4px'}}>
                      <input style={{...INP,textAlign:'center',fontFamily:'monospace'}} value={(d.shots||[])[ci]||''} onChange={e=>setShot(ri,ci,e.target.value)} />
                    </td>
                  ))}
                  <td style={{border:'1px solid var(--border)',padding:'2px 4px'}}>
                    <select style={{...INP,fontWeight:700,color:rColor(d.result)}} value={d.result} onChange={e=>setDimField(ri,'result',e.target.value)}>
                      <option value=""></option>
                      <option value="AC">AC</option>
                      <option value="RE">RE</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="form-group" style={{marginTop:8}}>
          <label>비고</label>
          <textarea rows={2} value={form.note} onChange={e=>set('note',e.target.value)} style={{width:'100%',padding:8,borderRadius:6,border:'1px solid var(--border)'}} />
        </div>

        <div className="modal-footer">
          <button className="btn btn-outline" onClick={onClose}>취소</button>
          <button className="btn btn-primary" onClick={submit}>{editTarget?'수정':'등록'}</button>
        </div>
      </div>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════════
// IQC 치수검사 항목 탭 (검사 상세 화면 → 치수검사 탭)
// ════════════════════════════════════════════════════════════════════
function IqcDimsTab({ insp, onSaved }) {
  const DEFAULT_ITEMS = [
    { name:'외관 검사', spec:'스크래치·크랙·이물·변형 없음', unit:'육안', shots:['','','','','','','','','',''], result:'' },
    { name:'치수 검사 1', spec:'', unit:'mm', shots:['','','','','','','','','',''], result:'' },
    { name:'치수 검사 2', spec:'', unit:'mm', shots:['','','','','','','','','',''], result:'' },
    { name:'치수 검사 3', spec:'', unit:'mm', shots:['','','','','','','','','',''], result:'' },
    { name:'치수 검사 4', spec:'', unit:'mm', shots:['','','','','','','','','',''], result:'' },
    { name:'재질 / 경도', spec:'도면 재질 기준', unit:'-', shots:['','','','','','','','','',''], result:'' },
    { name:'표면 처리', spec:'도금/도장 상태 기준', unit:'육안', shots:['','','','','','','','','',''], result:'' },
    { name:'기능 확인', spec:'조립 가능 여부', unit:'-', shots:['','','','','','','','','',''], result:'' },
  ]

  const initDims = () => {
    if (insp?.insp_items) {
      try { const d = JSON.parse(insp.insp_items); if (Array.isArray(d) && d.length > 0) return d } catch(e) {}
    }
    return DEFAULT_ITEMS.map(d => ({ ...d, shots: [...d.shots] }))
  }
  const [dims, setDims] = React.useState(initDims)
  const [saving, setSaving] = React.useState(false)
  const [saved, setSaved] = React.useState(false)

  React.useEffect(() => { setDims(initDims()) }, [insp?.id])

  const setDimField = (ri, field, val) => setDims(ds => ds.map((d,i) => i===ri ? {...d,[field]:val} : d))
  const setShot = (ri, ci, val) => setDims(ds => ds.map((d,i) => i===ri ? {...d, shots: d.shots.map((s,j) => j===ci ? val : s)} : d))
  const addRow = () => setDims(ds => [...ds, {name:'', spec:'', unit:'mm', shots:Array(10).fill(''), result:''}])

  const shotCols = Math.min(Math.max(3, insp?.sample_size || insp?.inspect_qty || 5), 10)

  const save = async () => {
    setSaving(true)
    try {
      await api.patch(`/quality/inspections/${insp.id}/insp-items`, { insp_items: JSON.stringify(dims) })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
      onSaved()
    } catch(e) { alert(e.response?.data?.detail || '저장 실패') }
    finally { setSaving(false) }
  }

  const INP = { border:'1px solid var(--border)', borderRadius:4, padding:'6px 8px', fontSize:13, width:'100%', background:'var(--bg)', color:'var(--text)', fontFamily:'inherit' }
  const rColor = r => r==='합격'?'#16a34a':r==='불합격'?'#dc2626':'var(--text-sm)'

  return (
    <div>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14 }}>
        <div>
          <span style={{ fontWeight:700, fontSize:15 }}>치수 · 품질 검사 기록</span>
          <span style={{ marginLeft:10, fontSize:12, color:'var(--text-sm)' }}>({shotCols}-Shot | IATF 16949 §8.6.3)</span>
        </div>
        <div style={{ display:'flex', gap:8, alignItems:'center' }}>
          {saved && <span style={{ fontSize:13, color:'#16a34a', fontWeight:700 }}>✓ 저장됨</span>}
          <button className="btn btn-sm btn-outline" onClick={addRow}>＋ 행 추가</button>
          <button className="btn btn-primary" onClick={save} disabled={saving} style={{padding:'8px 20px',fontWeight:700}}>{saving?'저장중…':'저장'}</button>
        </div>
      </div>
      <div style={{ overflowX:'auto' }}>
        <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
          <thead>
            <tr style={{ background:'#0d1f3c', color:'#fff' }}>
              <th style={{ border:'1px solid #334155', padding:'9px 8px', width:40, fontSize:12 }}>No</th>
              <th style={{ border:'1px solid #334155', padding:'9px 10px', minWidth:160 }}>검사 항목</th>
              <th style={{ border:'1px solid #334155', padding:'9px 10px', minWidth:160 }}>규격/기준값</th>
              <th style={{ border:'1px solid #334155', padding:'9px 8px', width:52 }}>단위</th>
              {Array.from({length:shotCols},(_,i)=>(
                <th key={i} style={{ border:'1px solid #334155', padding:'9px 6px', width:68, fontSize:12 }}>X{i+1}</th>
              ))}
              <th style={{ border:'1px solid #334155', padding:'9px 8px', width:72 }}>판정</th>
            </tr>
          </thead>
          <tbody>
            {dims.map((d,ri)=>(
              <tr key={ri} style={{ background: ri%2===0 ? 'var(--bg)' : 'var(--surface)' }}>
                <td style={{ border:'1px solid var(--border)', padding:'4px 8px', textAlign:'center', color:'#888', fontSize:12 }}>{ri+1}</td>
                <td style={{ border:'1px solid var(--border)', padding:'4px 6px' }}>
                  <input style={INP} value={d.name} onChange={e=>setDimField(ri,'name',e.target.value)} placeholder="검사 항목명" />
                </td>
                <td style={{ border:'1px solid var(--border)', padding:'4px 6px' }}>
                  <input style={INP} value={d.spec} onChange={e=>setDimField(ri,'spec',e.target.value)} placeholder="50 ± 0.1" />
                </td>
                <td style={{ border:'1px solid var(--border)', padding:'4px 6px' }}>
                  <input style={{ ...INP, textAlign:'center', padding:'6px 4px' }} value={d.unit} onChange={e=>setDimField(ri,'unit',e.target.value)} />
                </td>
                {Array.from({length:shotCols},(_,ci)=>(
                  <td key={ci} style={{ border:'1px solid var(--border)', padding:'4px 4px' }}>
                    <input style={{ ...INP, textAlign:'center', padding:'6px 4px', fontFamily:'monospace' }} value={(d.shots||[])[ci]||''} onChange={e=>setShot(ri,ci,e.target.value)} />
                  </td>
                ))}
                <td style={{ border:'1px solid var(--border)', padding:'4px 4px' }}>
                  <select style={{ ...INP, fontWeight:700, color:rColor(d.result), padding:'6px 4px' }} value={d.result||''} onChange={e=>setDimField(ri,'result',e.target.value)}>
                    <option value=""></option>
                    <option value="합격">합격</option>
                    <option value="불합격">불합격</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop:10, fontSize:12, color:'var(--text-sm)' }}>
        판정: ○ 합격 / × 불합격 &nbsp;|&nbsp; 측정값 단위: mm (별도 지정 없을 경우) &nbsp;|&nbsp; 외관 판정: Ac = 합격 / Rj = 불합격
      </div>
    </div>
  )
}
