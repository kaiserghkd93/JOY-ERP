import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";

const API = axios.create({ baseURL: "/api" });

const STATUS_COLOR = {
  "가동중": "bg-green-100 text-green-800",
  "대기": "bg-yellow-100 text-yellow-800",
  "수리중": "bg-red-100 text-red-800",
  "폐기": "bg-gray-200 text-gray-500",
};
const WORK_STATUS_COLOR = {
  "계획": "bg-blue-100 text-blue-700",
  "진행중": "bg-yellow-100 text-yellow-700",
  "완료": "bg-green-100 text-green-700",
  "취소": "bg-gray-100 text-gray-500",
};

function Badge({ label, colorMap }) {
  const cls = colorMap?.[label] || "bg-gray-100 text-gray-700";
  return <span className={`px-2 py-0.5 rounded text-xs font-medium ${cls}`}>{label}</span>;
}

// ── 대시보드 ──────────────────────────────────────────────────────────
function Dashboard({ onNavigate }) {
  const [data, setData] = useState(null);
  useEffect(() => { API.get("/pm/dashboard").then(r => setData(r.data)).catch(() => {}); }, []);
  if (!data) return <div className="p-6 text-gray-400">로딩 중…</div>;

  const tiles = [
    { label: "관리 설비", value: data.total_equip, color: "text-blue-600" },
    { label: "점검 계획", value: data.total_plans, color: "text-indigo-600" },
    { label: "기한 초과", value: data.overdue_count, color: "text-red-600" },
    { label: "7일 내 예정", value: data.due_soon_count, color: "text-orange-500" },
    { label: "이달 작업", value: data.this_month_work_count, color: "text-green-600" },
    { label: "이달 비용", value: `₩${(data.this_month_cost || 0).toLocaleString()}`, color: "text-gray-700", small: true },
  ];

  return (
    <div className="p-4 space-y-5">
      <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
        {tiles.map((t) => (
          <div key={t.label} className="bg-white rounded-xl shadow-sm p-4 text-center">
            <div className={`${t.small ? "text-xl" : "text-3xl"} font-bold ${t.color}`}>{t.value}</div>
            <div className="text-xs text-gray-500 mt-1">{t.label}</div>
          </div>
        ))}
      </div>

      {data.overdue_list.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4">
          <h3 className="font-semibold text-red-700 mb-3">⚠ 기한 초과 점검 ({data.overdue_list.length}건)</h3>
          <table className="w-full text-sm">
            <thead><tr className="text-gray-500 text-left border-b"><th className="pb-1 font-medium">설비</th><th className="pb-1 font-medium">점검명</th><th className="pb-1 font-medium">D-Day</th><th className="pb-1 font-medium">담당</th></tr></thead>
            <tbody>
              {data.overdue_list.map(p => (
                <tr key={p.plan_id} className="border-b border-red-100 hover:bg-red-100 cursor-pointer"
                    onClick={() => onNavigate("equipment", p.equip_id)}>
                  <td className="py-1.5 font-medium">{p.equip_name}</td>
                  <td className="py-1.5">{p.title}</td>
                  <td className="py-1.5 text-red-600 font-bold">D{p.dday}</td>
                  <td className="py-1.5">{p.assignee || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data.due_soon_list.length > 0 && (
        <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
          <h3 className="font-semibold text-orange-700 mb-3">📅 7일 내 예정 ({data.due_soon_list.length}건)</h3>
          <table className="w-full text-sm">
            <thead><tr className="text-gray-500 text-left border-b"><th className="pb-1 font-medium">설비</th><th className="pb-1 font-medium">점검명</th><th className="pb-1 font-medium">D-Day</th><th className="pb-1 font-medium">담당</th></tr></thead>
            <tbody>
              {data.due_soon_list.map(p => (
                <tr key={p.plan_id} className="border-b border-orange-100">
                  <td className="py-1.5 font-medium">{p.equip_name}</td>
                  <td className="py-1.5">{p.title}</td>
                  <td className="py-1.5 text-orange-600 font-bold">D+{p.dday}</td>
                  <td className="py-1.5">{p.assignee || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── 설비 목록 ─────────────────────────────────────────────────────────
function EquipList({ onSelect }) {
  const [equips, setEquips] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    API.get("/pm/equipment").then(r => setEquips(r.data));
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!form.name) return alert("설비명 필수");
    setSaving(true);
    try {
      if (form.id) {
        await API.patch(`/pm/equipment/${form.id}`, form);
      } else {
        await API.post("/pm/equipment", form);
      }
      setForm(null); load();
    } finally { setSaving(false); }
  };

  const del = async (id) => {
    if (!confirm("삭제?")) return;
    await API.delete(`/pm/equipment/${id}`);
    load();
  };

  const blank = { name: "", model: "", manufacturer: "", location: "", dept: "", install_date: "", status: "가동중", asset_no: "", note: "" };

  return (
    <div className="p-4 space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-bold">설비 마스터</h2>
        <button onClick={() => setForm({ ...blank })} className="bg-blue-600 text-white px-4 py-1.5 rounded-lg text-sm hover:bg-blue-700">+ 설비 등록</button>
      </div>

      <table className="w-full text-sm bg-white rounded-xl shadow-sm overflow-hidden">
        <thead className="bg-gray-50 text-gray-500">
          <tr>{["설비번호","설비명","모델","위치","부서","상태","계획","초과"].map(h => <th key={h} className="px-3 py-2 text-left font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {equips.map(e => (
            <tr key={e.id} className="border-t hover:bg-blue-50 cursor-pointer" onClick={() => onSelect(e)}>
              <td className="px-3 py-2 text-blue-600 font-mono">{e.equip_no}</td>
              <td className="px-3 py-2 font-medium">{e.name}</td>
              <td className="px-3 py-2 text-gray-500">{e.model || "-"}</td>
              <td className="px-3 py-2">{e.location || "-"}</td>
              <td className="px-3 py-2">{e.dept || "-"}</td>
              <td className="px-3 py-2"><Badge label={e.status} colorMap={STATUS_COLOR} /></td>
              <td className="px-3 py-2 text-center">{e.plan_count}</td>
              <td className="px-3 py-2 text-center">{e.overdue_count > 0 ? <span className="text-red-600 font-bold">{e.overdue_count}</span> : "0"}</td>
            </tr>
          ))}
          {equips.length === 0 && <tr><td colSpan={8} className="text-center py-8 text-gray-400">등록된 설비가 없습니다</td></tr>}
        </tbody>
      </table>

      {/* 등록/수정 모달 */}
      {form && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-lg space-y-3">
            <h3 className="text-lg font-bold">{form.id ? "설비 수정" : "설비 등록"}</h3>
            {[["name","설비명*"],["model","모델"],["manufacturer","제조사"],["location","위치"],["dept","부서"],["asset_no","자산번호"]].map(([k, label]) => (
              <div key={k}>
                <label className="text-xs text-gray-500">{label}</label>
                <input value={form[k] || ""} onChange={e => setForm({...form, [k]: e.target.value})}
                  className="w-full border rounded px-2 py-1.5 text-sm" />
              </div>
            ))}
            <div>
              <label className="text-xs text-gray-500">설치일</label>
              <input type="date" value={form.install_date || ""} onChange={e => setForm({...form, install_date: e.target.value})}
                className="w-full border rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="text-xs text-gray-500">상태</label>
              <select value={form.status} onChange={e => setForm({...form, status: e.target.value})}
                className="w-full border rounded px-2 py-1.5 text-sm">
                {["가동중","대기","수리중","폐기"].map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setForm(null)} className="px-4 py-1.5 border rounded-lg text-sm">취소</button>
              <button onClick={save} disabled={saving} className="px-4 py-1.5 bg-blue-600 text-white rounded-lg text-sm disabled:opacity-50">저장</button>
              {form.id && <button onClick={() => del(form.id)} className="px-4 py-1.5 bg-red-500 text-white rounded-lg text-sm">삭제</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 설비 상세 (계획 + 작업이력) ───────────────────────────────────────
function EquipDetail({ equip, onBack }) {
  const [plans, setPlans] = useState([]);
  const [planForm, setPlanForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const loadPlans = useCallback(() => {
    API.get(`/pm/equipment/${equip.id}/plans`).then(r => setPlans(r.data));
  }, [equip.id]);

  useEffect(() => { loadPlans(); }, [loadPlans]);

  const savePlan = async () => {
    if (!planForm.title) return alert("점검명 필수");
    setSaving(true);
    try {
      if (planForm.id) {
        await API.patch(`/pm/equipment/plans/${planForm.id}`, planForm);
      } else {
        await API.post(`/pm/equipment/${equip.id}/plans`, planForm);
      }
      setPlanForm(null); loadPlans();
    } finally { setSaving(false); }
  };

  const delPlan = async (id) => {
    if (!confirm("삭제?")) return;
    await API.delete(`/pm/equipment/plans/${id}`);
    loadPlans();
  };

  const blankPlan = { title: "", plan_type: "정기점검", cycle_days: 30, last_done: "", next_due: "", assignee: "", std_work_min: 60, note: "" };

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="text-blue-600 hover:underline text-sm">← 목록</button>
        <h2 className="text-lg font-bold">{equip.name}</h2>
        <Badge label={equip.status} colorMap={STATUS_COLOR} />
        <span className="text-sm text-gray-500">{equip.equip_no} · {equip.location || "위치미등록"}</span>
      </div>

      {/* 점검계획 */}
      <div className="bg-white rounded-xl shadow-sm p-4">
        <div className="flex justify-between mb-3">
          <h3 className="font-semibold">점검 계획</h3>
          <button onClick={() => setPlanForm({ ...blankPlan })} className="text-blue-600 text-sm hover:underline">+ 추가</button>
        </div>
        <table className="w-full text-sm">
          <thead className="text-gray-400 border-b"><tr>
            {["유형","점검명","주기","최근완료","다음예정","D-Day","담당",""].map(h => <th key={h} className="pb-1 text-left font-medium text-xs">{h}</th>)}
          </tr></thead>
          <tbody>
            {plans.map(p => (
              <tr key={p.id} className={`border-b ${p.overdue ? "bg-red-50" : p.due_soon ? "bg-orange-50" : ""}`}>
                <td className="py-1.5 text-xs text-gray-500">{p.plan_type}</td>
                <td className="py-1.5 font-medium">{p.title}</td>
                <td className="py-1.5">{p.cycle_days}일</td>
                <td className="py-1.5">{p.last_done || "-"}</td>
                <td className="py-1.5">{p.next_due || "-"}</td>
                <td className={`py-1.5 font-bold ${p.overdue ? "text-red-600" : p.due_soon ? "text-orange-500" : ""}`}>
                  {p.dday !== null ? (p.dday < 0 ? `D${p.dday}` : `D+${p.dday}`) : "-"}
                </td>
                <td className="py-1.5">{p.assignee || "-"}</td>
                <td><button onClick={() => setPlanForm({ ...p })} className="text-xs text-blue-500 hover:underline">수정</button></td>
              </tr>
            ))}
            {plans.length === 0 && <tr><td colSpan={8} className="text-center py-4 text-gray-400">등록된 계획 없음</td></tr>}
          </tbody>
        </table>
      </div>

      {/* 계획 등록/수정 */}
      {planForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-md space-y-3">
            <h3 className="font-bold">{planForm.id ? "계획 수정" : "계획 등록"}</h3>
            <div><label className="text-xs text-gray-500">점검명*</label>
              <input value={planForm.title} onChange={e => setPlanForm({...planForm, title: e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="text-xs text-gray-500">유형</label>
                <select value={planForm.plan_type} onChange={e => setPlanForm({...planForm, plan_type: e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm">
                  {["예방보전","정기점검","윤활","교정"].map(t => <option key={t}>{t}</option>)}
                </select></div>
              <div><label className="text-xs text-gray-500">주기(일)</label>
                <input type="number" value={planForm.cycle_days} onChange={e => setPlanForm({...planForm, cycle_days: +e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="text-xs text-gray-500">최근완료</label>
                <input type="date" value={planForm.last_done || ""} onChange={e => setPlanForm({...planForm, last_done: e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
              <div><label className="text-xs text-gray-500">다음예정</label>
                <input type="date" value={planForm.next_due || ""} onChange={e => setPlanForm({...planForm, next_due: e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
            </div>
            <div><label className="text-xs text-gray-500">담당자</label>
              <input value={planForm.assignee || ""} onChange={e => setPlanForm({...planForm, assignee: e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setPlanForm(null)} className="px-4 py-1.5 border rounded-lg text-sm">취소</button>
              <button onClick={savePlan} disabled={saving} className="px-4 py-1.5 bg-blue-600 text-white rounded-lg text-sm">저장</button>
              {planForm.id && <button onClick={() => delPlan(planForm.id)} className="px-4 py-1.5 bg-red-500 text-white rounded-lg text-sm">삭제</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 작업이력 ──────────────────────────────────────────────────────────
function WorkList() {
  const [works, setWorks] = useState([]);
  const [form, setForm] = useState(null);
  const [equips, setEquips] = useState([]);
  const [saving, setSaving] = useState(false);
  const [filters, setFilters] = useState({ status: "", year: new Date().getFullYear(), month: new Date().getMonth() + 1 });

  const load = useCallback(() => {
    const params = {};
    if (filters.status) params.status = filters.status;
    if (filters.year) params.year = filters.year;
    if (filters.month) params.month = filters.month;
    API.get("/pm/works", { params }).then(r => setWorks(r.data));
  }, [filters]);

  useEffect(() => { load(); API.get("/pm/equipment").then(r => setEquips(r.data)); }, [load]);

  const save = async () => {
    if (!form.title || !form.equip_id) return alert("설비·제목 필수");
    setSaving(true);
    try {
      if (form.id) {
        await API.patch(`/pm/works/${form.id}`, form);
      } else {
        await API.post("/pm/works", form);
      }
      setForm(null); load();
    } finally { setSaving(false); }
  };

  const del = async (id) => {
    if (!confirm("삭제?")) return;
    await API.delete(`/pm/works/${id}`);
    load();
  };

  const blank = { equip_id: "", plan_id: null, work_type: "정기점검", title: "", start_date: new Date().toISOString().slice(0, 10), end_date: "", status: "계획", assignee: "", description: "", result: "", cost: 0, downtime_min: 0 };

  return (
    <div className="p-4 space-y-4">
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h2 className="text-lg font-bold">보전 작업 이력</h2>
        <div className="flex gap-2 items-center">
          <input type="number" value={filters.year} onChange={e => setFilters({...filters, year: +e.target.value})} className="border rounded px-2 py-1 text-sm w-20" />
          <select value={filters.month} onChange={e => setFilters({...filters, month: +e.target.value})} className="border rounded px-2 py-1 text-sm">
            {Array.from({length:12}, (_,i) => <option key={i+1} value={i+1}>{i+1}월</option>)}
          </select>
          <select value={filters.status} onChange={e => setFilters({...filters, status: e.target.value})} className="border rounded px-2 py-1 text-sm">
            <option value="">전체</option>
            {["계획","진행중","완료","취소"].map(s => <option key={s}>{s}</option>)}
          </select>
          <button onClick={() => setForm({ ...blank })} className="bg-blue-600 text-white px-4 py-1.5 rounded-lg text-sm">+ 작업 등록</button>
        </div>
      </div>

      <table className="w-full text-sm bg-white rounded-xl shadow-sm overflow-hidden">
        <thead className="bg-gray-50 text-gray-500">
          <tr>{["작업번호","설비","유형","제목","시작일","종료일","상태","담당","비용(원)",""].map(h => <th key={h} className="px-3 py-2 text-left font-medium text-xs">{h}</th>)}</tr>
        </thead>
        <tbody>
          {works.map(w => (
            <tr key={w.id} className="border-t hover:bg-gray-50">
              <td className="px-3 py-2 font-mono text-xs">{w.work_no}</td>
              <td className="px-3 py-2">{w.equip_name}</td>
              <td className="px-3 py-2 text-gray-500 text-xs">{w.work_type}</td>
              <td className="px-3 py-2 font-medium">{w.title}</td>
              <td className="px-3 py-2">{w.start_date}</td>
              <td className="px-3 py-2">{w.end_date || "-"}</td>
              <td className="px-3 py-2"><Badge label={w.status} colorMap={WORK_STATUS_COLOR} /></td>
              <td className="px-3 py-2">{w.assignee || "-"}</td>
              <td className="px-3 py-2 text-right">{w.cost ? w.cost.toLocaleString() : "-"}</td>
              <td className="px-3 py-2"><button onClick={() => setForm({...w})} className="text-xs text-blue-500 hover:underline">수정</button></td>
            </tr>
          ))}
          {works.length === 0 && <tr><td colSpan={10} className="text-center py-8 text-gray-400">작업 이력 없음</td></tr>}
        </tbody>
      </table>

      {/* 작업 등록/수정 모달 */}
      {form && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-lg space-y-3 max-h-screen overflow-y-auto">
            <h3 className="font-bold">{form.id ? "작업 수정" : "작업 등록"}</h3>
            <div>
              <label className="text-xs text-gray-500">설비*</label>
              <select value={form.equip_id} onChange={e => setForm({...form, equip_id: +e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm">
                <option value="">선택</option>
                {equips.map(e => <option key={e.id} value={e.id}>{e.name} ({e.equip_no})</option>)}
              </select>
            </div>
            <div><label className="text-xs text-gray-500">제목*</label>
              <input value={form.title} onChange={e => setForm({...form, title: e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="text-xs text-gray-500">유형</label>
                <select value={form.work_type} onChange={e => setForm({...form, work_type: e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm">
                  {["정기점검","예방보전","사후보전","교정","기타"].map(t => <option key={t}>{t}</option>)}
                </select></div>
              <div><label className="text-xs text-gray-500">상태</label>
                <select value={form.status} onChange={e => setForm({...form, status: e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm">
                  {["계획","진행중","완료","취소"].map(s => <option key={s}>{s}</option>)}
                </select></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="text-xs text-gray-500">시작일</label>
                <input type="date" value={form.start_date || ""} onChange={e => setForm({...form, start_date: e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
              <div><label className="text-xs text-gray-500">완료일</label>
                <input type="date" value={form.end_date || ""} onChange={e => setForm({...form, end_date: e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
            </div>
            <div><label className="text-xs text-gray-500">담당자</label>
              <input value={form.assignee || ""} onChange={e => setForm({...form, assignee: e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="text-xs text-gray-500">비용(원)</label>
                <input type="number" value={form.cost || 0} onChange={e => setForm({...form, cost: +e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
              <div><label className="text-xs text-gray-500">비가동(분)</label>
                <input type="number" value={form.downtime_min || 0} onChange={e => setForm({...form, downtime_min: +e.target.value})} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
            </div>
            <div><label className="text-xs text-gray-500">작업 내용</label>
              <textarea value={form.description || ""} onChange={e => setForm({...form, description: e.target.value})} rows={2} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
            <div><label className="text-xs text-gray-500">결과</label>
              <textarea value={form.result || ""} onChange={e => setForm({...form, result: e.target.value})} rows={2} className="w-full border rounded px-2 py-1.5 text-sm" /></div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setForm(null)} className="px-4 py-1.5 border rounded-lg text-sm">취소</button>
              <button onClick={save} disabled={saving} className="px-4 py-1.5 bg-blue-600 text-white rounded-lg text-sm">저장</button>
              {form.id && <button onClick={() => del(form.id)} className="px-4 py-1.5 bg-red-500 text-white rounded-lg text-sm">삭제</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 메인 페이지 ───────────────────────────────────────────────────────
export default function PlantMaintenance() {
  const [tab, setTab] = useState("dashboard");
  const [selectedEquip, setSelectedEquip] = useState(null);

  const tabs = [
    { key: "dashboard", label: "대시보드" },
    { key: "equipment", label: "설비 목록" },
    { key: "works",     label: "작업 이력" },
  ];

  const handleSelectEquip = (equip) => {
    setSelectedEquip(equip);
    setTab("equipment_detail");
  };

  const handleNavigate = (view, equipId) => {
    if (view === "equipment") setTab("equipment");
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b px-4 py-3 flex items-center gap-6">
        <h1 className="text-xl font-bold text-gray-800">설비보전 (PM)</h1>
        <nav className="flex gap-1">
          {tabs.map(t => (
            <button key={t.key}
              onClick={() => { setTab(t.key); if (t.key !== "equipment_detail") setSelectedEquip(null); }}
              className={`px-4 py-1.5 rounded-lg text-sm transition-colors ${tab === t.key || (t.key === "equipment" && tab === "equipment_detail") ? "bg-blue-600 text-white" : "text-gray-500 hover:bg-gray-100"}`}>
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      {tab === "dashboard" && <Dashboard onNavigate={handleNavigate} />}
      {tab === "equipment" && <EquipList onSelect={handleSelectEquip} />}
      {tab === "equipment_detail" && selectedEquip && <EquipDetail equip={selectedEquip} onBack={() => setTab("equipment")} />}
      {tab === "works" && <WorkList />}
    </div>
  );
}
