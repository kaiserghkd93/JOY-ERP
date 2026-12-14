import React, { useEffect, useState, useCallback } from 'react'
import api from '../api'

const STATUS_BADGE = {
  '계획': 'badge-gray',
  '진행': 'badge-blue',
  '완료': 'badge-green',
  '보류': 'badge-amber',
}

const TASK_STATUS_BADGE = {
  '대기': 'badge-gray',
  '진행중': 'badge-blue',
  '완료': 'badge-green',
}

function dday(dateStr) {
  if (!dateStr) return null
  const diff = Math.ceil((new Date(dateStr) - new Date()) / 86400000)
  return diff
}

function DdayBadge({ dateStr }) {
  const d = dday(dateStr)
  if (d === null) return null
  if (d < 0) return <span className="badge badge-red">D+{Math.abs(d)}</span>
  if (d === 0) return <span className="badge badge-red">D-day</span>
  if (d <= 7) return <span className="badge badge-amber">D-{d}</span>
  return <span style={{ fontSize: 11, color: 'var(--text-xs)' }}>D-{d}</span>
}

function ProgressBar({ value = 0 }) {
  const pct = Math.min(100, Math.max(0, value))
  const color = pct === 100 ? '#22c55e' : pct >= 60 ? '#3b82f6' : '#f59e0b'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ flex: 1, background: 'var(--border)', borderRadius: 4, height: 6 }}>
        <div style={{ width: `${pct}%`, background: color, borderRadius: 4, height: 6, transition: 'width .3s' }} />
      </div>
      <span style={{ fontSize: 11, color: 'var(--text-xs)', minWidth: 28, textAlign: 'right' }}>{pct}%</span>
    </div>
  )
}

// ── 프로젝트 생성/수정 모달 ───────────────────────────────────────────
function ProjectModal({ project, partners, onClose, onSave }) {
  const [form, setForm] = useState(project ? { ...project } : {
    name: '', description: '', customer_id: '', start_date: '', end_date: '',
    budget: '', status: '계획', manager: '', dept: '',
  })
  const f = k => e => setForm(p => ({ ...p, [k]: e.target.value }))

  const save = async () => {
    if (!form.name.trim()) { alert('프로젝트명을 입력하세요'); return }
    const payload = {
      ...form,
      budget: form.budget ? parseFloat(form.budget) : null,
      start_date: form.start_date || null,
      end_date: form.end_date || null,
      customer_id: form.customer_id || null,
    }
    try {
      if (project) {
        await api.patch(`/project/${project.id}`, payload)
      } else {
        await api.post('/project', { ...payload, created_by: 'admin' })
      }
      onSave()
    } catch (e) {
      alert(e.response?.data?.detail || '저장 오류')
    }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 520 }}>
        <div className="modal-header">
          <span>{project ? '프로젝트 수정' : '프로젝트 등록'}</span>
          <button className="btn-icon" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 16px' }}>
          <div style={{ gridColumn: '1/-1' }}>
            <label className="form-label">프로젝트명 *</label>
            <input className="form-input" value={form.name} onChange={f('name')} placeholder="예: FLYWALK 케어라인 금형개발" />
          </div>
          <div style={{ gridColumn: '1/-1' }}>
            <label className="form-label">설명</label>
            <textarea className="form-input" rows={2} value={form.description || ''} onChange={f('description')} />
          </div>
          <div>
            <label className="form-label">고객사</label>
            <select className="form-select" value={form.customer_id || ''} onChange={f('customer_id')}>
              <option value="">-- 선택 --</option>
              {partners.map(p => <option key={p.partner_id} value={p.partner_id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label">상태</label>
            <select className="form-select" value={form.status} onChange={f('status')}>
              {['계획', '진행', '완료', '보류'].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label">시작일</label>
            <input type="date" className="form-input" value={form.start_date || ''} onChange={f('start_date')} />
          </div>
          <div>
            <label className="form-label">완료예정일</label>
            <input type="date" className="form-input" value={form.end_date || ''} onChange={f('end_date')} />
          </div>
          <div>
            <label className="form-label">예산 (원)</label>
            <input type="number" className="form-input" value={form.budget || ''} onChange={f('budget')} placeholder="0" />
          </div>
          <div>
            <label className="form-label">담당 부서</label>
            <input className="form-input" value={form.dept || ''} onChange={f('dept')} placeholder="예: 개발팀" />
          </div>
          <div>
            <label className="form-label">담당자</label>
            <input className="form-input" value={form.manager || ''} onChange={f('manager')} placeholder="예: 김길동" />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>취소</button>
          <button className="btn btn-primary" onClick={save}>저장</button>
        </div>
      </div>
    </div>
  )
}

// ── WBS 태스크 추가/수정 모달 ─────────────────────────────────────────
function TaskModal({ projectId, task, tasks, onClose, onSave }) {
  const [form, setForm] = useState(task ? { ...task } : {
    project_id: projectId, parent_id: '', seq: 0, title: '',
    task_type: 'WBS', dept: '', assignee: '', start_date: '', end_date: '',
    progress: 0, budget_amt: '', actual_amt: '', status: '대기', notes: '',
  })
  const f = k => e => setForm(p => ({ ...p, [k]: e.target.value }))
  const parentTasks = tasks.filter(t => t.task_type === 'WBS' && (!task || t.id !== task.id))

  const save = async () => {
    if (!form.title.trim()) { alert('태스크명을 입력하세요'); return }
    const payload = {
      ...form,
      project_id: projectId,
      parent_id: form.parent_id ? parseInt(form.parent_id) : null,
      seq: parseInt(form.seq) || 0,
      progress: parseInt(form.progress) || 0,
      budget_amt: form.budget_amt ? parseFloat(form.budget_amt) : null,
      actual_amt: form.actual_amt ? parseFloat(form.actual_amt) : null,
      start_date: form.start_date || null,
      end_date: form.end_date || null,
    }
    try {
      if (task) {
        await api.patch(`/project/tasks/${task.id}`, payload)
      } else {
        await api.post('/project/tasks', payload)
      }
      onSave()
    } catch (e) {
      alert(e.response?.data?.detail || '저장 오류')
    }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 500 }}>
        <div className="modal-header">
          <span>{task ? 'WBS 수정' : 'WBS 추가'}</span>
          <button className="btn-icon" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 16px' }}>
          <div style={{ gridColumn: '1/-1' }}>
            <label className="form-label">태스크명 *</label>
            <input className="form-input" value={form.title} onChange={f('title')} />
          </div>
          <div>
            <label className="form-label">유형</label>
            <select className="form-select" value={form.task_type} onChange={f('task_type')}>
              <option value="WBS">WBS</option>
              <option value="마일스톤">마일스톤</option>
            </select>
          </div>
          <div>
            <label className="form-label">상위 태스크</label>
            <select className="form-select" value={form.parent_id || ''} onChange={f('parent_id')}>
              <option value="">-- 없음 --</option>
              {parentTasks.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label">시작일</label>
            <input type="date" className="form-input" value={form.start_date || ''} onChange={f('start_date')} />
          </div>
          <div>
            <label className="form-label">완료예정일</label>
            <input type="date" className="form-input" value={form.end_date || ''} onChange={f('end_date')} />
          </div>
          <div>
            <label className="form-label">담당 부서</label>
            <input className="form-input" value={form.dept || ''} onChange={f('dept')} />
          </div>
          <div>
            <label className="form-label">담당자</label>
            <input className="form-input" value={form.assignee || ''} onChange={f('assignee')} />
          </div>
          <div>
            <label className="form-label">진행률 (%)</label>
            <input type="number" min={0} max={100} className="form-input" value={form.progress} onChange={f('progress')} />
          </div>
          <div>
            <label className="form-label">상태</label>
            <select className="form-select" value={form.status} onChange={f('status')}>
              {['대기', '진행중', '완료'].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label">예산 (원)</label>
            <input type="number" className="form-input" value={form.budget_amt || ''} onChange={f('budget_amt')} />
          </div>
          <div>
            <label className="form-label">실적 (원)</label>
            <input type="number" className="form-input" value={form.actual_amt || ''} onChange={f('actual_amt')} />
          </div>
          <div style={{ gridColumn: '1/-1' }}>
            <label className="form-label">메모</label>
            <textarea className="form-input" rows={2} value={form.notes || ''} onChange={f('notes')} />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>취소</button>
          <button className="btn btn-primary" onClick={save}>저장</button>
        </div>
      </div>
    </div>
  )
}

// ── 연계 추가 모달 ────────────────────────────────────────────────────
function LinkModal({ projectId, onClose, onSave }) {
  const [form, setForm] = useState({ link_type: 'PO', ref_no: '', description: '' })
  const f = k => e => setForm(p => ({ ...p, [k]: e.target.value }))

  const save = async () => {
    if (!form.ref_no.trim()) { alert('참조번호를 입력하세요'); return }
    try {
      await api.post('/project/links', { ...form, project_id: projectId })
      onSave()
    } catch (e) {
      alert(e.response?.data?.detail || '저장 오류')
    }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 400 }}>
        <div className="modal-header">
          <span>연계 추가</span>
          <button className="btn-icon" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <label className="form-label">연계 유형</label>
          <select className="form-select" value={form.link_type} onChange={f('link_type')}>
            <option value="PO">발주 (PO)</option>
            <option value="SO">수주 (SO)</option>
            <option value="개선과제">개선과제</option>
          </select>
          <label className="form-label" style={{ marginTop: 10 }}>참조번호</label>
          <input className="form-input" value={form.ref_no} onChange={f('ref_no')}
            placeholder={form.link_type === '개선과제' ? '개선과제 ID (숫자)' : `${form.link_type} 번호`} />
          <label className="form-label" style={{ marginTop: 10 }}>설명 (선택)</label>
          <input className="form-input" value={form.description} onChange={f('description')} />
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>취소</button>
          <button className="btn btn-primary" onClick={save}>저장</button>
        </div>
      </div>
    </div>
  )
}

// ── 프로젝트 상세 패널 ───────────────────────────────────────────────
function ProjectDetail({ project, partners, onClose, onRefresh }) {
  const [detail, setDetail] = useState(null)
  const [links, setLinks] = useState([])
  const [showTaskModal, setShowTaskModal] = useState(false)
  const [editTask, setEditTask] = useState(null)
  const [showLinkModal, setShowLinkModal] = useState(false)
  const [tab, setTab] = useState('wbs')

  const load = useCallback(async () => {
    const [d, l] = await Promise.all([
      api.get(`/project/${project.id}`).then(r => r.data),
      api.get(`/project/${project.id}/links`).then(r => r.data),
    ])
    setDetail(d)
    setLinks(l)
  }, [project.id])

  useEffect(() => { load() }, [load])

  const deleteTask = async (id) => {
    if (!window.confirm('삭제하시겠습니까?')) return
    await api.delete(`/project/tasks/${id}`)
    load()
    onRefresh()
  }

  const deleteLink = async (id) => {
    if (!window.confirm('연계를 삭제하시겠습니까?')) return
    await api.delete(`/project/links/${id}`)
    load()
  }

  const tasks = detail?.tasks || []
  const totalBudget = detail?.total_budget || 0
  const totalActual = detail?.total_actual || 0

  // WBS 트리 렌더 (최대 2단계)
  const renderTasks = () => {
    const roots = tasks.filter(t => !t.parent_id)
    return roots.map(t => (
      <React.Fragment key={t.id}>
        <tr>
          <td style={{ paddingLeft: 8 }}>
            <span style={{ fontSize: 10, color: 'var(--text-xs)', marginRight: 4 }}>
              {t.task_type === '마일스톤' ? '◆' : '■'}
            </span>
            <strong style={{ fontSize: 12 }}>{t.title}</strong>
          </td>
          <td><span className={`badge ${TASK_STATUS_BADGE[t.status] || 'badge-gray'}`}>{t.status}</span></td>
          <td style={{ fontSize: 11 }}>{t.dept}</td>
          <td style={{ fontSize: 11 }}>{t.assignee}</td>
          <td style={{ fontSize: 11 }}>{t.start_date}</td>
          <td>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontSize: 11 }}>{t.end_date}</span>
              {t.status !== '완료' && t.end_date && <DdayBadge dateStr={t.end_date} />}
            </div>
          </td>
          <td style={{ minWidth: 120 }}><ProgressBar value={t.progress} /></td>
          <td style={{ fontSize: 11, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
            {t.budget_amt ? t.budget_amt.toLocaleString() : '-'}
          </td>
          <td style={{ fontSize: 11, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
            {t.actual_amt ? t.actual_amt.toLocaleString() : '-'}
          </td>
          <td>
            <div style={{ display: 'flex', gap: 4 }}>
              <button className="btn-xs" onClick={() => { setEditTask(t); setShowTaskModal(true) }}>수정</button>
              <button className="btn-xs btn-danger-xs" onClick={() => deleteTask(t.id)}>삭제</button>
            </div>
          </td>
        </tr>
        {tasks.filter(c => c.parent_id === t.id).map(c => (
          <tr key={c.id} style={{ background: 'var(--bg-row-alt)' }}>
            <td style={{ paddingLeft: 24 }}>
              <span style={{ fontSize: 10, color: 'var(--text-xs)', marginRight: 4 }}>└</span>
              <span style={{ fontSize: 12 }}>{c.title}</span>
            </td>
            <td><span className={`badge ${TASK_STATUS_BADGE[c.status] || 'badge-gray'}`}>{c.status}</span></td>
            <td style={{ fontSize: 11 }}>{c.dept}</td>
            <td style={{ fontSize: 11 }}>{c.assignee}</td>
            <td style={{ fontSize: 11 }}>{c.start_date}</td>
            <td>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ fontSize: 11 }}>{c.end_date}</span>
                {c.status !== '완료' && c.end_date && <DdayBadge dateStr={c.end_date} />}
              </div>
            </td>
            <td style={{ minWidth: 120 }}><ProgressBar value={c.progress} /></td>
            <td style={{ fontSize: 11, textAlign: 'right' }}>{c.budget_amt ? c.budget_amt.toLocaleString() : '-'}</td>
            <td style={{ fontSize: 11, textAlign: 'right' }}>{c.actual_amt ? c.actual_amt.toLocaleString() : '-'}</td>
            <td>
              <div style={{ display: 'flex', gap: 4 }}>
                <button className="btn-xs" onClick={() => { setEditTask(c); setShowTaskModal(true) }}>수정</button>
                <button className="btn-xs btn-danger-xs" onClick={() => deleteTask(c.id)}>삭제</button>
              </div>
            </td>
          </tr>
        ))}
      </React.Fragment>
    ))
  }

  if (!detail) return <div style={{ padding: 32, textAlign: 'center' }}>로딩 중...</div>

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: '90vw', maxWidth: 1100 }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--text-xs)' }}>{project.project_no}</span>
            <strong>{project.name}</strong>
            <span className={`badge ${STATUS_BADGE[project.status] || 'badge-gray'}`}>{project.status}</span>
          </div>
          <button className="btn-icon" onClick={onClose}>✕</button>
        </div>

        {/* 요약 메트릭 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
          <div className="kpi-card-sm">
            <div className="kpi-label">고객사</div>
            <div className="kpi-value" style={{ fontSize: 13 }}>{detail.customer_name || project.customer_id || '-'}</div>
          </div>
          <div className="kpi-card-sm">
            <div className="kpi-label">기간</div>
            <div className="kpi-value" style={{ fontSize: 12 }}>{project.start_date} ~ {project.end_date}</div>
          </div>
          <div className="kpi-card-sm">
            <div className="kpi-label">예산</div>
            <div className="kpi-value">{project.budget?.toLocaleString() || 0}원</div>
          </div>
          <div className="kpi-card-sm">
            <div className="kpi-label">WBS 예산합</div>
            <div className="kpi-value">{totalBudget.toLocaleString()}원</div>
          </div>
          <div className="kpi-card-sm">
            <div className="kpi-label">WBS 실적합</div>
            <div className="kpi-value" style={{ color: totalActual > totalBudget ? '#dc2626' : 'inherit' }}>
              {totalActual.toLocaleString()}원
            </div>
          </div>
        </div>

        {/* 탭 */}
        <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--border)', padding: '0 16px' }}>
          {[['wbs', 'WBS / 마일스톤'], ['links', '연계 (PO·SO·개선과제)']].map(([k, l]) => (
            <button key={k}
              onClick={() => setTab(k)}
              style={{
                padding: '8px 16px', border: 'none', background: 'none', cursor: 'pointer',
                borderBottom: tab === k ? '2px solid var(--primary)' : '2px solid transparent',
                fontWeight: tab === k ? 600 : 400, fontSize: 13,
                color: tab === k ? 'var(--primary)' : 'var(--text-sm)',
              }}
            >{l}</button>
          ))}
        </div>

        <div style={{ padding: 16, overflowY: 'auto', maxHeight: '55vh' }}>
          {tab === 'wbs' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
                <button className="btn btn-primary" style={{ fontSize: 12, padding: '4px 12px' }}
                  onClick={() => { setEditTask(null); setShowTaskModal(true) }}>
                  + WBS 추가
                </button>
              </div>
              {tasks.length === 0 ? (
                <div className="empty" style={{ padding: 32 }}>WBS/마일스톤이 없습니다.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>태스크명</th><th>상태</th><th>부서</th><th>담당자</th>
                        <th>시작일</th><th>완료예정일</th><th style={{ minWidth: 130 }}>진행률</th>
                        <th>예산</th><th>실적</th><th>액션</th>
                      </tr>
                    </thead>
                    <tbody>{renderTasks()}</tbody>
                    <tfoot>
                      <tr style={{ background: 'var(--bg-row-alt)', fontWeight: 600 }}>
                        <td colSpan={7} style={{ textAlign: 'right', fontSize: 12 }}>합계</td>
                        <td style={{ textAlign: 'right', fontSize: 12 }}>{totalBudget.toLocaleString()}</td>
                        <td style={{ textAlign: 'right', fontSize: 12, color: totalActual > totalBudget ? '#dc2626' : 'inherit' }}>
                          {totalActual.toLocaleString()}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </>
          )}

          {tab === 'links' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
                <button className="btn btn-primary" style={{ fontSize: 12, padding: '4px 12px' }}
                  onClick={() => setShowLinkModal(true)}>
                  + 연계 추가
                </button>
              </div>
              {links.length === 0 ? (
                <div className="empty" style={{ padding: 32 }}>연계된 발주/수주/개선과제가 없습니다.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>유형</th><th>참조번호</th><th>설명</th><th>연계 상세</th><th>등록일</th><th>액션</th></tr>
                    </thead>
                    <tbody>
                      {links.map(lk => (
                        <tr key={lk.id}>
                          <td><span className={`badge ${lk.link_type === 'PO' ? 'badge-blue' : lk.link_type === 'SO' ? 'badge-green' : 'badge-amber'}`}>{lk.link_type}</span></td>
                          <td style={{ fontFamily: 'monospace', fontSize: 11 }}>{lk.ref_no}</td>
                          <td style={{ fontSize: 12 }}>{lk.description}</td>
                          <td style={{ fontSize: 11 }}>
                            {lk.detail ? (
                              <span>
                                {lk.detail.item_name || lk.detail.title || ''}
                                {lk.detail.part_no ? <span className="badge badge-gray" style={{ fontSize: 10, marginLeft: 4 }}>{lk.detail.part_no}</span> : null}
                                {lk.detail.status ? <span className={`badge ${TASK_STATUS_BADGE[lk.detail.status] || 'badge-gray'}`} style={{ fontSize: 10, marginLeft: 4 }}>{lk.detail.status}</span> : null}
                              </span>
                            ) : <span style={{ color: 'var(--text-xs)' }}>조회 불가</span>}
                          </td>
                          <td style={{ fontSize: 11 }}>{lk.created_at?.slice(0, 10)}</td>
                          <td>
                            <button className="btn-xs btn-danger-xs" onClick={() => deleteLink(lk.id)}>삭제</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>닫기</button>
        </div>
      </div>

      {showTaskModal && (
        <TaskModal
          projectId={project.id}
          task={editTask}
          tasks={tasks}
          onClose={() => { setShowTaskModal(false); setEditTask(null) }}
          onSave={() => { setShowTaskModal(false); setEditTask(null); load(); onRefresh() }}
        />
      )}
      {showLinkModal && (
        <LinkModal
          projectId={project.id}
          onClose={() => setShowLinkModal(false)}
          onSave={() => { setShowLinkModal(false); load() }}
        />
      )}
    </div>
  )
}

// ── Gantt 차트 ────────────────────────────────────────────────────────
function GanttChart({ projects }) {
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!projects.length) return
    setLoading(true)
    Promise.all(
      projects.filter(p => p.start_date && p.end_date).map(p =>
        api.get(`/project/${p.id}/tasks`).then(r =>
          r.data.map(t => ({ ...t, project_name: p.name, project_id: p.id, project_color: p._color }))
        ).catch(() => [])
      )
    ).then(nested => setTasks(nested.flat())).finally(() => setLoading(false))
  }, [projects])

  if (loading) return <div className="erp-panel" style={{ textAlign:'center', padding:40 }}>로딩 중…</div>

  const allItems = [
    ...projects.filter(p => p.start_date && p.end_date).map(p => ({ id:`p-${p.id}`, label: p.name, start: p.start_date, end: p.end_date, type: 'project', status: p.status })),
    ...tasks.filter(t => t.start_date && t.end_date).map(t => ({ id:`t-${t.id}`, label: `  ↳ ${t.title}`, start: t.start_date, end: t.end_date, type: 'task', status: t.status, assignee: t.assignee, project_name: t.project_name }))
  ]

  if (allItems.length === 0) return (
    <div className="erp-panel" style={{ textAlign:'center', padding:60, color:'var(--text-sm)' }}>
      날짜가 등록된 프로젝트/태스크가 없습니다
    </div>
  )

  const minDate = new Date(Math.min(...allItems.map(i => new Date(i.start))))
  const maxDate = new Date(Math.max(...allItems.map(i => new Date(i.end))))
  const totalDays = Math.max((maxDate - minDate) / 86400000, 1)
  const today = new Date()
  const todayPct = Math.min(100, Math.max(0, (today - minDate) / 86400000 / totalDays * 100))

  const COLOR = {
    'project': { '계획':'#6366f1', '진행':'#3b82f6', '완료':'#22c55e', '보류':'#f59e0b', default:'#6366f1' },
    'task':    { '대기':'#9ca3af', '진행중':'#60a5fa', '완료':'#4ade80', default:'#60a5fa' },
  }
  const getColor = (type, status) => COLOR[type]?.[status] || COLOR[type]?.default || '#94a3b8'

  const fmtDate = d => d ? new Date(d).toLocaleDateString('ko-KR', { month:'short', day:'numeric' }) : '?'

  return (
    <div className="erp-panel" style={{ overflowX:'auto' }}>
      <div style={{ marginBottom: 12, display:'flex', gap:16, fontSize:11, color:'var(--text-sm)', flexWrap:'wrap' }}>
        <span>■ <span style={{color:'#6366f1'}}>프로젝트</span></span>
        {['계획','진행','완료','보류'].map(s => <span key={s}>■ <span style={{color:COLOR.project[s]}}>{s}</span></span>)}
        <span style={{marginLeft:'auto', fontSize:10}}>기간: {fmtDate(minDate.toISOString().slice(0,10))} ~ {fmtDate(maxDate.toISOString().slice(0,10))}</span>
      </div>
      <div style={{ minWidth: 600 }}>
        {/* 오늘 선 */}
        <div style={{ position:'relative', height: allItems.length * 32 + 10 }}>
          <div style={{ position:'absolute', left:`${todayPct}%`, top:0, bottom:0, width:1, background:'#dc2626', zIndex:10, opacity:0.7 }}>
            <span style={{ position:'absolute', top:-18, transform:'translateX(-50%)', fontSize:10, color:'#dc2626', whiteSpace:'nowrap' }}>오늘</span>
          </div>
          {allItems.map((item, idx) => {
            const startPct = Math.max(0, (new Date(item.start) - minDate) / 86400000 / totalDays * 100)
            const widthPct = Math.max(0.5, (new Date(item.end) - new Date(item.start)) / 86400000 / totalDays * 100)
            const color = getColor(item.type, item.status)
            const isProject = item.type === 'project'
            return (
              <div key={item.id} style={{ display:'flex', alignItems:'center', height:32, marginBottom:2 }}>
                <div style={{ width: 220, minWidth:220, fontSize: isProject ? 12 : 11, fontWeight: isProject ? 600 : 400, color: isProject ? 'var(--text)' : 'var(--text-sm)', paddingRight:8, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', flexShrink:0 }}
                  title={item.label}>{item.label}</div>
                <div style={{ flex:1, position:'relative', height:20 }}>
                  <div style={{
                    position:'absolute', left:`${startPct}%`, width:`${widthPct}%`, height:'100%',
                    background: color, borderRadius: isProject ? 3 : 2, opacity: isProject ? 1 : 0.8,
                    minWidth: 4, display:'flex', alignItems:'center', paddingLeft:4, overflow:'hidden',
                  }}>
                    <span style={{ fontSize:9, color:'#fff', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>
                      {fmtDate(item.start)}–{fmtDate(item.end)}
                    </span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}


// ── 메인 페이지 ───────────────────────────────────────────────────────
export default function Project() {
  const [tab, setTab] = useState('list')
  const [projects, setProjects] = useState([])
  const [dashboard, setDashboard] = useState(null)
  const [partners, setPartners] = useState([])
  const [loading, setLoading] = useState(false)
  const [filterStatus, setFilterStatus] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editProject, setEditProject] = useState(null)
  const [detailProject, setDetailProject] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [pl, db, pt] = await Promise.all([
        api.get('/project', { params: filterStatus ? { status: filterStatus } : {} }).then(r => r.data),
        api.get('/project/dashboard/summary').then(r => r.data),
        api.get('/master/partners').then(r => r.data),
      ])
      setProjects(pl)
      setDashboard(db)
      setPartners(pt)
    } finally {
      setLoading(false)
    }
  }, [filterStatus])

  useEffect(() => { load() }, [load])

  const deleteProject = async (id) => {
    if (!window.confirm('프로젝트를 삭제하시겠습니까? 하위 WBS와 연계도 모두 삭제됩니다.')) return
    await api.delete(`/project/${id}`)
    load()
  }

  return (
    <div className="page-content">
      {/* 헤더 */}
      <div className="result-bar">
        <span className="result-bar-title">프로젝트 관리 (PS)</span>
        <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
          <select className="form-select" style={{ fontSize: 12, padding: '4px 8px' }}
            value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="">전체 상태</option>
            {['계획', '진행', '완료', '보류'].map(s => <option key={s}>{s}</option>)}
          </select>
          <button className="btn btn-primary" style={{ fontSize: 12 }}
            onClick={() => { setEditProject(null); setShowModal(true) }}>
            + 프로젝트 등록
          </button>
        </div>
      </div>

      {/* 탭 */}
      <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--border)', marginBottom: 16 }}>
        {[['list', '프로젝트 목록'], ['dashboard', '대시보드'], ['gantt', 'Gantt 차트']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            style={{
              padding: '8px 20px', border: 'none', background: 'none', cursor: 'pointer',
              borderBottom: tab === k ? '2px solid var(--primary)' : '2px solid transparent',
              fontWeight: tab === k ? 600 : 400, fontSize: 13,
              color: tab === k ? 'var(--primary)' : 'var(--text-sm)',
            }}>
            {l}
          </button>
        ))}
      </div>

      {/* 목록 탭 */}
      {tab === 'list' && (
        <>
          {/* 상태별 카운터 */}
          {dashboard && (
            <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
              {[
                { label: '전체', value: dashboard.total, color: '#6366f1' },
                { label: '계획', value: dashboard.status_counts['계획'] || 0, color: '#9ca3af' },
                { label: '진행', value: dashboard.status_counts['진행'] || 0, color: '#3b82f6' },
                { label: '완료', value: dashboard.status_counts['완료'] || 0, color: '#22c55e' },
                { label: '보류', value: dashboard.status_counts['보류'] || 0, color: '#f59e0b' },
              ].map(({ label, value, color }) => (
                <div key={label} className="kpi-card-sm" style={{ minWidth: 90, cursor: label !== '전체' ? 'pointer' : 'default' }}
                  onClick={() => label !== '전체' && setFilterStatus(filterStatus === label ? '' : label)}>
                  <div className="kpi-label">{label}</div>
                  <div className="kpi-value" style={{ color }}>{value}</div>
                </div>
              ))}
            </div>
          )}

          {loading ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-xs)' }}>로딩 중...</div>
          ) : projects.length === 0 ? (
            <div className="empty">등록된 프로젝트가 없습니다.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>프로젝트번호</th>
                    <th>프로젝트명</th>
                    <th>고객사</th>
                    <th>상태</th>
                    <th>기간</th>
                    <th>담당자</th>
                    <th>예산</th>
                    <th style={{ minWidth: 130 }}>진행률</th>
                    <th>WBS</th>
                    <th>연계</th>
                    <th>액션</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map(p => (
                    <tr key={p.id} style={{ cursor: 'pointer' }}
                      onClick={() => setDetailProject(p)}>
                      <td style={{ fontFamily: 'monospace', fontSize: 11 }}>{p.project_no}</td>
                      <td><strong style={{ fontSize: 13 }}>{p.name}</strong></td>
                      <td style={{ fontSize: 12 }}>{p.customer_id}</td>
                      <td><span className={`badge ${STATUS_BADGE[p.status] || 'badge-gray'}`}>{p.status}</span></td>
                      <td style={{ fontSize: 11 }}>
                        <div>{p.start_date}</div>
                        <div style={{ color: 'var(--text-xs)' }}>~ {p.end_date}</div>
                        {p.end_date && p.status !== '완료' && <DdayBadge dateStr={p.end_date} />}
                      </td>
                      <td style={{ fontSize: 12 }}>{p.manager}</td>
                      <td style={{ fontSize: 12, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {p.budget ? p.budget.toLocaleString() : '-'}
                      </td>
                      <td style={{ minWidth: 130 }}><ProgressBar value={p.progress} /></td>
                      <td style={{ textAlign: 'center', fontSize: 12 }}>
                        <span style={{ color: p.task_total > 0 ? 'var(--primary)' : 'var(--text-xs)' }}>
                          {p.task_done}/{p.task_total}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center', fontSize: 12 }}>
                        {p.link_count > 0 ? (
                          <span className="badge badge-blue">{p.link_count}</span>
                        ) : '-'}
                      </td>
                      <td onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button className="btn-xs" onClick={() => { setEditProject(p); setShowModal(true) }}>수정</button>
                          <button className="btn-xs btn-danger-xs" onClick={() => deleteProject(p.id)}>삭제</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* 대시보드 탭 */}
      {tab === 'dashboard' && dashboard && (
        <div>
          {/* 상태 요약 */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 20 }}>
            {[
              { label: '전체', value: dashboard.total, color: '#6366f1' },
              { label: '계획', value: dashboard.status_counts['계획'] || 0, color: '#9ca3af' },
              { label: '진행', value: dashboard.status_counts['진행'] || 0, color: '#3b82f6' },
              { label: '완료', value: dashboard.status_counts['완료'] || 0, color: '#22c55e' },
              { label: '보류', value: dashboard.status_counts['보류'] || 0, color: '#f59e0b' },
            ].map(({ label, value, color }) => (
              <div key={label} className="kpi-card-sm">
                <div className="kpi-label">{label}</div>
                <div className="kpi-value" style={{ color }}>{value}</div>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            {/* D-7 임박 태스크 */}
            <div>
              <div className="result-bar" style={{ marginBottom: 8 }}>
                <span className="result-bar-title" style={{ fontSize: 13 }}>⏰ 마감 임박 (D-7 이내)</span>
                <span className="result-bar-count">{dashboard.upcoming_tasks.length}건</span>
              </div>
              {dashboard.upcoming_tasks.length === 0 ? (
                <div className="empty">임박 태스크 없음</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>태스크</th><th>프로젝트</th><th>담당자</th><th>마감일</th><th>D-day</th></tr></thead>
                    <tbody>
                      {dashboard.upcoming_tasks.map(t => (
                        <tr key={t.id}>
                          <td style={{ fontSize: 12 }}>{t.title}</td>
                          <td style={{ fontSize: 11, color: 'var(--text-xs)' }}>{t.project_name}</td>
                          <td style={{ fontSize: 11 }}>{t.assignee}</td>
                          <td style={{ fontSize: 11 }}>{t.end_date}</td>
                          <td><DdayBadge dateStr={t.end_date} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 기한 초과 태스크 */}
            <div>
              <div className="result-bar" style={{ marginBottom: 8 }}>
                <span className="result-bar-title" style={{ fontSize: 13 }}>🔴 기한 초과</span>
                <span className="result-bar-count" style={{ color: dashboard.overdue_tasks.length > 0 ? '#dc2626' : undefined }}>
                  {dashboard.overdue_tasks.length}건
                </span>
              </div>
              {dashboard.overdue_tasks.length === 0 ? (
                <div className="empty">초과 태스크 없음</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>태스크</th><th>프로젝트</th><th>담당자</th><th>마감일</th><th>초과</th></tr></thead>
                    <tbody>
                      {dashboard.overdue_tasks.map(t => (
                        <tr key={t.id} style={{ background: 'rgba(220,38,38,0.04)' }}>
                          <td style={{ fontSize: 12 }}>{t.title}</td>
                          <td style={{ fontSize: 11, color: 'var(--text-xs)' }}>{t.project_name}</td>
                          <td style={{ fontSize: 11 }}>{t.assignee}</td>
                          <td style={{ fontSize: 11 }}>{t.end_date}</td>
                          <td><DdayBadge dateStr={t.end_date} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Gantt 탭 */}
      {tab === 'gantt' && <GanttChart projects={projects} />}

      {/* 모달들 */}
      {showModal && (
        <ProjectModal
          project={editProject}
          partners={partners}
          onClose={() => { setShowModal(false); setEditProject(null) }}
          onSave={() => { setShowModal(false); setEditProject(null); load() }}
        />
      )}
      {detailProject && (
        <ProjectDetail
          project={detailProject}
          partners={partners}
          onClose={() => setDetailProject(null)}
          onRefresh={load}
        />
      )}
    </div>
  )
}
