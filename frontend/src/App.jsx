import { useState, useEffect, lazy, Suspense } from 'react'
import { Routes, Route, NavLink, useLocation, useNavigate, Navigate } from 'react-router-dom'
import Login from './pages/Login'
import { getUser, logout, hasPermission, getRole, ROLE_LABELS } from './auth'

const Dashboard      = lazy(() => import('./pages/Dashboard'))
const Inventory      = lazy(() => import('./pages/Inventory'))
const Purchase       = lazy(() => import('./pages/Purchase'))
const Receipt        = lazy(() => import('./pages/Receipt'))
const Sales          = lazy(() => import('./pages/Sales'))
const Quality        = lazy(() => import('./pages/Quality'))
const Production     = lazy(() => import('./pages/Production'))
const Master         = lazy(() => import('./pages/Master'))
const Invoice        = lazy(() => import('./pages/Invoice'))
const Report         = lazy(() => import('./pages/Report'))
const Bom            = lazy(() => import('./pages/Bom'))
const ProductionPlan = lazy(() => import('./pages/ProductionPlanWeekly'))
const MesDashboard   = lazy(() => import('./pages/MesDashboard'))
const MesWorkOrders  = lazy(() => import('./pages/MesWorkOrders'))
const WorkerScreen   = lazy(() => import('./pages/WorkerScreen'))
const MesFloorTV     = lazy(() => import('./pages/MesFloorTV'))
const HrEmployee     = lazy(() => import('./pages/HrEmployee'))
const HrAttendance   = lazy(() => import('./pages/HrAttendance'))
const HrPayroll      = lazy(() => import('./pages/HrPayroll'))
const Cost           = lazy(() => import('./pages/Cost'))
const Mold           = lazy(() => import('./pages/Mold'))
const DeliveryReport = lazy(() => import('./pages/DeliveryReport'))
const MonthlySales   = lazy(() => import('./pages/MonthlySales'))
const MonthlyPurchase = lazy(() => import('./pages/MonthlyPurchase'))
const SalesTarget    = lazy(() => import('./pages/SalesTarget'))
const UserAdmin      = lazy(() => import('./pages/UserAdmin'))
const Mrp            = lazy(() => import('./pages/Mrp'))
const CostActual     = lazy(() => import('./pages/CostActual'))
const InvAdjust      = lazy(() => import('./pages/InvAdjust'))
const Management     = lazy(() => import('./pages/Management'))
const ProductionGantt = lazy(() => import('./pages/ProductionGantt'))
const Exceptions     = lazy(() => import('./pages/Exceptions'))
const LotTrace        = lazy(() => import('./pages/LotTrace'))
const SupplierPortal  = lazy(() => import('./pages/SupplierPortal'))
const AdminPortal     = lazy(() => import('./pages/AdminPortal'))
const Receivable      = lazy(() => import('./pages/Receivable'))
const Project             = lazy(() => import('./pages/Project'))
const PlantMaintenance    = lazy(() => import('./pages/PlantMaintenance'))

// GNB: 대분류 / LNB: 소분류
const allMenus = [
  { id: 'dashboard', label: '현황', items: [
    { to: '/',       label: '대시보드' },
    { to: '/report', label: '보고서·자동발주' },
  ]},
  { id: 'inventory', label: '재고', items: [
    { to: '/inventory',   label: '재고 현황' },
    { to: '/inv-adjust',  label: '재고조정·로스' },
  ]},
  { id: 'purchase', label: '구매', items: [
    { to: '/purchase',         label: '발주 관리' },
    { to: '/receipt',          label: '입고·검사' },
    { to: '/mrp',              label: 'MRP 발주제안' },
    { to: '/monthly-purchase', label: '월 매입 집계표' },
  ]},
  { id: 'sales', label: '영업', items: [
    { to: '/invoice',       label: '거래명세서' },
    { to: '/sales',         label: '수주/출하' },
    { to: '/monthly-sales', label: '월 매출 집계표' },
    { to: '/sales-target',  label: '매출 목표 관리' },
    { to: '/receivable',    label: '수금 관리' },
  ]},
  { id: 'quality', label: '품질', items: [
    { to: '/quality', label: '품질·클레임' },
  ]},
  { id: 'production', label: '생산', items: [
    { to: '/production',       label: '생산 관리' },
    { to: '/production-plan',  label: '주단위 생산계획' },
    { to: '/production-gantt', label: '생산 스케줄러' },
    { to: '/production-mrp',   label: 'MRP 발주제안' },
  ]},
  { id: 'mes', label: 'MES', items: [
    { to: '/mes-dashboard',   label: '안돈 보드' },
    { to: '/mes-work-orders', label: '작업지시' },
    { to: '/worker',          label: '작업자 화면' },
    { to: '/mes-floor-tv',    label: '📺 현장 TV' },
  ]},
  { id: 'hr', label: '인사', items: [
    { to: '/hr-employee',   label: '사원 관리' },
    { to: '/hr-attendance', label: '출퇴근' },
    { to: '/hr-payroll',    label: '급여 명세서' },
  ]},
  { id: 'cost', label: '원가', items: [
    { to: '/cost',        label: '원가 관리' },
    { to: '/cost-actual', label: '실원가 분석' },
  ]},
  { id: 'mold', label: '금형', items: [
    { to: '/mold', label: '금형 수주관리' },
  ]},
  { id: 'project', label: '프로젝트', items: [
    { to: '/project', label: '프로젝트 관리 (PS)' },
  ]},
  { id: 'pm', label: '설비보전', items: [
    { to: '/pm', label: '설비보전 (PM)' },
  ]},
  { id: 'management', label: '경영관리', items: [
    { to: '/management', label: '경영 코크핏' },
    { to: '/exceptions', label: '예외 모니터링' },
  ]},
  { id: 'traceability', label: '추적', items: [
    { to: '/lot-trace', label: 'LOT / 배치 추적' },
  ]},
  { id: 'outsource-admin', label: '외주포탈', items: [
    { to: '/admin-portal', label: '관리자 포탈' },
    { to: '/portal-app', label: '협력사 포탈 (업체용)', external: true },
  ]},
  { id: 'master', label: '기준정보', items: [
    { to: '/master',     label: '품목·거래처' },
    { to: '/bom',        label: 'BOM·구매계획' },
    { to: '/user-admin', label: '계정 관리' },
  ]},
]

function ProtectedRoute({ path, children }) {
  if (!hasPermission(path)) {
    return <Navigate to="/" replace />
  }
  return children
}

function NowClock() {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(t)
  }, [])
  const fmt = now.toLocaleDateString('ko-KR', {
    year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  })
  return <span className="gnb-clock">{fmt}</span>
}

const API = import.meta.env.VITE_API_URL || ''

const PURCHASE_PATHS = ['/purchase', '/receipt', '/mrp', '/monthly-purchase']

function AlertBar() {
  const [alerts, setAlerts] = useState([])
  const loc = useLocation()
  const inPurchase = PURCHASE_PATHS.some(p => loc.pathname === p || loc.pathname.startsWith(p + '/'))

  useEffect(() => {
    fetch(`${API}/dashboard/alerts`)
      .then(r => r.ok ? r.json() : [])
      .then(data => setAlerts(data))
      .catch(() => {})
  }, [])

  // overdue 알림은 구매 그룹에서만 표시
  const visibleAlerts = alerts.filter(a => a.type !== 'overdue' || inPurchase)

  if (!visibleAlerts.length) return null

  const flagClass = (type) => {
    if (type === 'overdue')     return 'alert-flag alert-flag-danger'
    if (type === 'warn')        return 'alert-flag alert-flag-warn'
    if (type === 'new_request') return 'alert-flag alert-flag-info'
    return 'alert-flag alert-flag-info'
  }

  return (
    <div className="alert-bar">
      <span className="alert-bar-label">⚑ ALERT</span>
      {visibleAlerts.map((a, i) => (
        <span key={i} className={flagClass(a.type)} title={a.doc_no}>
          {a.message}
        </span>
      ))}
    </div>
  )
}

export default function App() {
  const [user, setUser] = useState(getUser)
  const loc = useLocation()
  const navigate = useNavigate()

  if (!user) {
    return <Login onLogin={() => {
      const u = getUser()
      setUser(u)
      if (u?.role === 'supplier') navigate('/portal')
    }} />
  }

  // admin이 /portal에 접근하면 관리자 포탈로 리다이렉트
  if (user.role === 'admin' && loc.pathname === '/portal') {
    return <Navigate to="/admin-portal" replace />
  }

  // supplier 역할은 포털 전용
  if (user.role === 'supplier' && loc.pathname !== '/portal') {
    return <Navigate to="/portal" replace />
  }

  // 현재 경로로 활성 GNB 그룹 판별
  const activeGroup = allMenus.find(g =>
    g.items.some(item =>
      item.to === '/'
        ? loc.pathname === '/'
        : loc.pathname === item.to || loc.pathname.startsWith(item.to + '/')
    )
  ) ?? allMenus[0]

  // 역할에 따라 접근 가능한 메뉴만 표시
  // executive(대표/전무): 현황판 그룹 제외 — 대신 경영관리로 대체
  const HIDE_GROUPS_FOR_ROLE = { executive: ['dashboard'] }
  const hiddenGroups = HIDE_GROUPS_FOR_ROLE[getRole()] ?? []
  const visibleMenus = allMenus
    .filter(g => !hiddenGroups.includes(g.id))
    .map(g => ({
      ...g,
      items: g.items.filter(m => hasPermission(m.to)),
    })).filter(g => g.items.length > 0)

  const handleLogout = () => { logout(); setUser(null) }

  return (
    <div className="layout">

      {/* ── GNB ─────────────────────────────────────────── */}
      <div className="gnb">
        <div className="gnb-logo">
          <span className="gnb-logo-mark">K</span>
          <span className="gnb-logo-name">NEXGEM ERP</span>
        </div>

        <div className="gnb-tabs">
          {visibleMenus.map(g => (
            <button
              key={g.id}
              className={`gnb-tab${activeGroup?.id === g.id ? ' active' : ''}`}
              onClick={() => navigate(g.items[0].to)}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div className="gnb-right">
          <NowClock />
          <span className="gnb-user">{user.name}</span>
          {getRole() !== 'admin' && (
            <span className="badge badge-amber" style={{ fontSize: 10 }}>{ROLE_LABELS[getRole()] ?? getRole()}</span>
          )}
          <button className="gnb-logout" onClick={handleLogout}>로그아웃</button>
        </div>
      </div>

      {/* ── LNB ─────────────────────────────────────────── */}
      {activeGroup && (
        <div className="lnb">
          <span className="lnb-module">{activeGroup.label}</span>
          {activeGroup.items
            .filter(item => hasPermission(item.to))
            .map(item => item.external ? (
              <a
                key={item.to}
                href={item.to}
                target="_blank"
                rel="noopener noreferrer"
                className="lnb-tab"
              >
                {item.label} ↗
              </a>
            ) : (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) => `lnb-tab${isActive ? ' active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
        </div>
      )}

      {/* ── Alert bar ───────────────────────────────────── */}
      <AlertBar />

      {/* ── Page content ────────────────────────────────── */}
      <div className="page">
        <Suspense fallback={
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-xs)', fontSize: 13 }}>
            로딩 중...
          </div>
        }>
          <Routes>
            <Route path="/" element={
              getRole() === 'executive'
                ? <Navigate to="/management" replace />
                : <Dashboard />
            } />
            <Route path="/inventory" element={<Inventory />} />
            <Route path="/receipt" element={<Receipt />} />
            <Route path="/invoice" element={<Invoice />} />
            <Route path="/sales" element={<Sales />} />
            <Route path="/purchase" element={
              <ProtectedRoute path="/purchase"><Purchase /></ProtectedRoute>
            } />
            <Route path="/report" element={
              <ProtectedRoute path="/report"><Report /></ProtectedRoute>
            } />
            <Route path="/quality" element={
              <ProtectedRoute path="/quality"><Quality /></ProtectedRoute>
            } />
            <Route path="/production" element={
              <ProtectedRoute path="/production"><Production /></ProtectedRoute>
            } />
            <Route path="/master" element={
              <ProtectedRoute path="/master"><Master /></ProtectedRoute>
            } />
            <Route path="/bom" element={
              <ProtectedRoute path="/bom"><Bom /></ProtectedRoute>
            } />
            <Route path="/production-plan" element={
              <ProtectedRoute path="/production-plan"><ProductionPlan /></ProtectedRoute>
            } />
            <Route path="/cost" element={
              <ProtectedRoute path="/cost"><Cost /></ProtectedRoute>
            } />
            <Route path="/mold" element={
              <ProtectedRoute path="/mold"><Mold /></ProtectedRoute>
            } />
            <Route path="/delivery-report" element={<DeliveryReport />} />
            <Route path="/monthly-sales" element={
              <ProtectedRoute path="/monthly-sales"><MonthlySales /></ProtectedRoute>
            } />
            <Route path="/monthly-purchase" element={
              <ProtectedRoute path="/monthly-purchase"><MonthlyPurchase /></ProtectedRoute>
            } />
            <Route path="/mrp" element={
              <ProtectedRoute path="/mrp"><Mrp /></ProtectedRoute>
            } />
            <Route path="/production-mrp" element={
              <ProtectedRoute path="/production-mrp"><Mrp /></ProtectedRoute>
            } />
            <Route path="/cost-actual" element={
              <ProtectedRoute path="/cost-actual"><CostActual /></ProtectedRoute>
            } />
            <Route path="/sales-target" element={
              <ProtectedRoute path="/sales-target"><SalesTarget /></ProtectedRoute>
            } />
            <Route path="/user-admin" element={
              <ProtectedRoute path="/user-admin"><UserAdmin /></ProtectedRoute>
            } />
            <Route path="/inv-adjust" element={
              <ProtectedRoute path="/inv-adjust"><InvAdjust /></ProtectedRoute>
            } />
            <Route path="/management" element={
              <ProtectedRoute path="/management"><Management /></ProtectedRoute>
            } />
            <Route path="/production-gantt" element={
              <ProtectedRoute path="/production-gantt"><ProductionGantt /></ProtectedRoute>
            } />
            <Route path="/exceptions" element={
              <ProtectedRoute path="/exceptions"><Exceptions /></ProtectedRoute>
            } />
            <Route path="/lot-trace" element={
              <ProtectedRoute path="/lot-trace"><LotTrace /></ProtectedRoute>
            } />
            <Route path="/mes-dashboard" element={
              <ProtectedRoute path="/mes-dashboard"><MesDashboard /></ProtectedRoute>
            } />
            <Route path="/mes-work-orders" element={
              <ProtectedRoute path="/mes-work-orders"><MesWorkOrders /></ProtectedRoute>
            } />
            <Route path="/hr-employee" element={
              <ProtectedRoute path="/hr-employee"><HrEmployee /></ProtectedRoute>
            } />
            <Route path="/hr-attendance" element={
              <ProtectedRoute path="/hr-attendance"><HrAttendance /></ProtectedRoute>
            } />
            <Route path="/hr-payroll" element={
              <ProtectedRoute path="/hr-payroll"><HrPayroll /></ProtectedRoute>
            } />
            <Route path="/worker" element={<WorkerScreen />} />
            <Route path="/mes-floor-tv" element={<MesFloorTV />} />
            <Route path="/portal" element={<SupplierPortal />} />
            <Route path="/admin-portal" element={
              <ProtectedRoute path="/admin-portal"><AdminPortal /></ProtectedRoute>
            } />
            <Route path="/receivable" element={
              <ProtectedRoute path="/receivable"><Receivable /></ProtectedRoute>
            } />
            <Route path="/project" element={
              <ProtectedRoute path="/project"><Project /></ProtectedRoute>
            } />
            <Route path="/pm" element={
              <ProtectedRoute path="/pm"><PlantMaintenance /></ProtectedRoute>
            } />
          </Routes>
        </Suspense>
      </div>
    </div>
  )
}
