import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import {
  LayoutDashboard, Building2, GraduationCap, UserCog, Settings, Activity,
  Bell, LogOut, Menu, X, ChevronRight, IndianRupee,
  Truck, BookOpen, University, XCircle, MessageSquare, LifeBuoy,
  CalendarClock, Check, FileCheck2, FileSpreadsheet, FileText, Archive, PanelLeftClose, PanelLeftOpen, ClipboardCheck,
  ScrollText, MessageSquareWarning, Table2, ListChecks, Gauge, Radar, Send, BadgeCheck, Banknote, Wallet, Scale, Undo2, PackageCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { isPhdRole, phdRoleLabel } from '@/lib/phd';
import { notifApi, navApi, phdApi } from '@/lib/api';
import { NAV_COUNTS_EVENT } from '@/lib/navCounts';
import { connectRealtime, disconnectRealtime, onRealtime } from '@/lib/realtime';
import { toast } from 'sonner';
import { clearStudentListFilters } from '@/lib/studentListState';
import { prefetchPages } from '@/lib/prefetchPages';

// the PhD Coordinator's popup of new enrollment numbers (loaded for that login only)
const PhdEnrollmentAlerts = lazy(() => import('@/components/phd/team/PhdEnrollmentAlerts'));
const PhdRwcAlerts = lazy(() => import('@/components/phd/rwc/PhdRwcAlerts'));

// Role-based nav config
const NAV_CONFIG = {
  Admin: [
    { to: '/',             label: 'Dashboard',    icon: LayoutDashboard },
    // everything of PhD (its own dashboard, admissions, payments, banks, logins) is behind this one item
    { to: '/phd',          label: 'PhD',          icon: BookOpen },
    { to: '/admission-timeline', label: 'Admission Timeline', icon: CalendarClock },
    { to: '/students',     label: 'Students',     icon: GraduationCap },
    { to: '/centers',      label: 'Centers',      icon: Building2 },
    { to: '/new-inventory', label: 'New Inventory', icon: Archive },
    { to: '/inventory-pending', label: 'Inventory Pending List', icon: ListChecks },
    { to: '/inventory-desk', label: 'Inventory Desk', icon: ClipboardCheck },
    { to: '/marksheet-requests', label: 'Marksheet Request from Counselor', icon: ScrollText },
    { to: '/marksheet-record', label: 'Request Marksheet Record', icon: Table2 },
    { to: '/university-corrections', label: 'University Corrections', icon: Undo2 },
    { to: '/dispatch',     label: 'Dispatch',     icon: Truck },
    { to: '/monitoring/inventory', label: 'Inventory Monitoring', icon: Gauge },
    { to: '/monitoring/dispatch', label: 'Dispatch Monitoring', icon: Radar },
    { to: '/payment-queries', label: 'Payment Queries', icon: MessageSquareWarning },
    { to: '/centre-billing', label: 'Centre Billing', icon: FileSpreadsheet },
    { to: '/account-ledger', label: 'Account Ledger', icon: FileSpreadsheet },
    { to: '/payment-adjust', label: 'Payment Adjust', icon: Scale },
    { to: '/bank-reconciliation', label: 'Bank Reconciliation', icon: Banknote },
    { to: '/expenses', label: 'Expenses', icon: Wallet },
    { to: '/invoice', label: 'Invoice', icon: FileText },
    { to: '/chat',         label: 'Team Chat',    icon: MessageSquare },
    { to: '/universities', label: 'Universities', icon: University },
    { to: '/activity',          label: 'Activity Log',      icon: Activity },
    { to: '/rejected-payments', label: 'Rejected Payments', icon: XCircle },
    { to: '/settings',          label: 'Settings',          icon: Settings },
  ],
  Counselor: [
    { to: '/admission-timeline', label: 'Admission Timeline', icon: CalendarClock },
    { to: '/counselor', label: 'Applications', icon: LayoutDashboard },
    { to: '/request-marksheets', label: 'Request Marksheets', icon: ScrollText },
    { to: '/payment-queries', label: 'Payment Queries', icon: MessageSquareWarning },
    { to: '/students',  label: 'Students',     icon: GraduationCap },
    { to: '/centers',   label: 'Centers',      icon: Building2 },
    { to: '/new-inventory', label: 'New Inventory', icon: Archive },
    { to: '/centre-billing', label: 'Centre Billing', icon: FileSpreadsheet },
    { to: '/account-ledger', label: 'Account Ledger', icon: FileSpreadsheet },
    { to: '/invoice', label: 'Invoice', icon: FileText },
    { to: '/chat',      label: 'Team Chat',    icon: MessageSquare },
  ],
  ViewerCounselor: [
    { to: '/admission-timeline', label: 'Admission Timeline', icon: CalendarClock },
    { to: '/counselor', label: 'Applications', icon: LayoutDashboard },
    { to: '/payment-queries', label: 'Payment Queries', icon: MessageSquareWarning },
    { to: '/students',  label: 'Students',     icon: GraduationCap },
    { to: '/centers',   label: 'Centers',      icon: Building2 },
    { to: '/new-inventory', label: 'New Inventory', icon: Archive },
    { to: '/centre-billing', label: 'Centre Billing', icon: FileSpreadsheet },
    { to: '/account-ledger', label: 'Account Ledger', icon: FileSpreadsheet },
    { to: '/invoice', label: 'Invoice', icon: FileText },
    { to: '/chat',      label: 'Team Chat',    icon: MessageSquare },
  ],
  Center: [
    { to: '/center', label: 'My Students', icon: GraduationCap },
    { to: '/center/phd', label: 'PhD Admissions', icon: BookOpen },
    { to: '/help',   label: 'Help',        icon: LifeBuoy },
  ],
  Accountant: [
    { to: '/admission-timeline', label: 'Admission Timeline', icon: CalendarClock },
    { to: '/accountant', label: 'Fee Verification', icon: IndianRupee },
    { to: '/payment-queries', label: 'Payment Queries', icon: MessageSquareWarning },
    { to: '/admissions-sent', label: 'Admissions Sent to University', icon: Send },
    { to: '/payment-record', label: 'Verified & Rejected Payments', icon: BadgeCheck },
    { to: '/bank-reconciliation', label: 'Bank Reconciliation', icon: Banknote },
    { to: '/expenses', label: 'Expenses', icon: Wallet },
    { to: '/students',   label: 'Students',         icon: GraduationCap },
    { to: '/centers',    label: 'Centers',          icon: Building2 },
    { to: '/new-inventory', label: 'New Inventory', icon: Archive },
    { to: '/centre-billing', label: 'Centre Billing', icon: FileSpreadsheet },
    { to: '/account-ledger', label: 'Account Ledger', icon: FileSpreadsheet },
    { to: '/payment-adjust', label: 'Payment Adjust', icon: Scale },
    { to: '/invoice', label: 'Invoice', icon: FileText },
    { to: '/chat',       label: 'Team Chat',        icon: MessageSquare },
  ],
  University: [
    { to: '/university', label: 'Student Records', icon: BookOpen },
    { to: '/university-phd', label: 'PhD Admissions', icon: GraduationCap },
  ],
  // Dispatch couriers what is ready to the centres; the New Inventory is view-only for it
  Dispatch: [
    { to: '/dispatch', label: 'Dispatch', icon: Truck },
    { to: '/students', label: 'Students', icon: GraduationCap },
    { to: '/new-inventory', label: 'New Inventory', icon: Archive },
    { to: '/chat', label: 'Team Chat', icon: MessageSquare },
  ],
  // the Inventory team: documents from the university — receive, correction check, scan — and the New Inventory
  Inventory: [
    { to: '/inventory-desk', label: 'Inventory Desk', icon: ClipboardCheck },
    { to: '/marksheet-requests', label: 'Marksheet Request from Counselor', icon: ScrollText },
    { to: '/marksheet-record', label: 'Request Marksheet Record', icon: Table2 },
    { to: '/university-corrections', label: 'University Corrections', icon: Undo2 },
    { to: '/new-inventory', label: 'New Inventory', icon: Archive },
    { to: '/inventory-pending', label: 'Inventory Pending List', icon: ListChecks },
    { to: '/students', label: 'Students', icon: GraduationCap },
    { to: '/chat', label: 'Team Chat', icon: MessageSquare },
  ],
  // a senior watching the Inventory and Dispatch teams
  Monitoring: [
    { to: '/monitoring/inventory', label: 'Inventory Monitoring', icon: Gauge },
    { to: '/monitoring/dispatch', label: 'Dispatch Monitoring', icon: Radar },
    { to: '/chat', label: 'Team Chat', icon: MessageSquare },
  ],
  Payment: [
    { to: '/payment-adjust', label: 'Payment Adjust', icon: Scale },
    { to: '/chat', label: 'Team Chat', icon: MessageSquare },
  ],
  // a PhD-team login (made in Admin → PhD Settings): the PhD admissions of every centre
  PhdCoordinator: [
    { to: '/phd-admissions', label: 'PhD Admissions', icon: BookOpen },
    { to: '/phd-students',   label: 'PhD Students',   icon: GraduationCap },
    { to: '/phd-fees',       label: 'Fees Submitted by Centre', icon: IndianRupee, wrap: true },   // to send to the accountant
    { to: '/phd-research-work', label: 'Research Work', icon: ClipboardCheck },
    { to: '/phd-research-payments', label: 'Research Work Payments', icon: Banknote, wrap: true },
    { to: '/phd-deliverables', label: 'PhD Deliverable Soft Copy', icon: PackageCheck, wrap: true },   // the soft copies of deliverables asked for from the accountant
    { to: '/phd-timeline',   label: 'Timeline',       icon: CalendarClock },
  ],
  // the PhD Accountant (made in Admin → PhD Settings): what the coordinator sent on, and every PhD payment
  PhdAccountant: [
    { to: '/phd-accounts', label: 'PhD Admissions', icon: Wallet },
    { to: '/phd-students', label: 'PhD Students', icon: GraduationCap },
    { to: '/phd-research-accounts', label: 'Research Work', icon: ClipboardCheck },   // the requests the coordinator sent on
    { to: '/phd-payments', label: 'PhD Payments', icon: IndianRupee },
    { to: '/phd-research-payments', label: 'Research Work Payments', icon: Banknote, wrap: true },
    { to: '/phd-report-requests', label: 'Shodhganga and Periodic Report', icon: FileCheck2, wrap: true },   // approved here: on to the TF Panel
    { to: '/phd-inventory', label: 'PhD Inventory', icon: ListChecks },
    { to: '/phd-verification', label: 'Deliverable Soft Copy Verification', icon: BadgeCheck, wrap: true },
  ],
  // PhD Inventory (made in Admin → PhD Settings): the demands, deliverables and letters of every PhD student
  PhdInventory: [{ to: '/phd-inventory', label: 'PhD Inventory', icon: ListChecks }],
  // TF Panel: the Research Work requests the PhD Accountant sent to it, and the works the Research Work Coordinator completed
  PhdTf: [
    { to: '/phd-tf-work', label: 'Research Work Request', icon: ClipboardCheck, wrap: true },
    { to: '/phd-tf-confirm', label: 'Confirm Work', icon: BadgeCheck },
  ],
  // Research Work Coordinator: the works the TF Panel sent to it
  PhdResearchCoordinator: [{ to: '/phd-rwc-work', label: 'Research Work', icon: ClipboardCheck }],
  // a PhD-team login whose work is not decided yet: its own panel only
  PhdDispatch: [{ to: '/phd-desk/dispatch', label: 'PhD Dispatch', icon: Truck }],
  AdmissionMarker: [
    { to: '/admissions', label: 'Admissions', icon: LayoutDashboard },
    { to: '/students',   label: 'Students',   icon: GraduationCap },
    { to: '/centers',    label: 'Centers',    icon: Building2 },
  ],
};

const ROLE_COLORS = {
  Admin:      'bg-red-500',
  Counselor:  'bg-indigo-500',
  ViewerCounselor: 'bg-slate-500',
  Center:     'bg-sky-500',
  Accountant: 'bg-amber-500',
  University: 'bg-purple-500',
  Dispatch:   'bg-teal-500',
  Inventory:  'bg-violet-500',
  Payment: 'bg-sky-500',
  AdmissionMarker: 'bg-lime-500',
  Monitoring: 'bg-rose-500',
  PhdCoordinator: 'bg-teal-600',
  PhdAccountant: 'bg-teal-600',
  PhdInventory: 'bg-teal-600',
  PhdDispatch: 'bg-teal-600',
  PhdResearchCoordinator: 'bg-teal-600',
  PhdTf: 'bg-teal-600',
};

// Readable role names for the sidebar header
const ROLE_LABELS = {
  ViewerCounselor: 'Viewer Counselor',
  Payment: 'Payment Adjust',
  AdmissionMarker: 'Admission Marker',
};

// A new notification pops up for 5 seconds only — also while the mouse is over it or the tab was in the background
// (the toast would pause then) — and once per notification (its id), however many times the list is checked.
const NOTIF_TOAST_MS = 5000;
function showNotifToast(n) {
  const id = `notif-${n._id}`;
  toast.info(n.message, { id, duration: NOTIF_TOAST_MS });
  setTimeout(() => toast.dismiss(id), NOTIF_TOAST_MS);
}

// While the sidebar is collapsed to icons, hovering one shows what it is
function NavTip({ show, label, children }) {
  if (!show) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={10} className="hidden lg:block bg-slate-900 text-white">{label}</TooltipContent>
    </Tooltip>
  );
}

const SIDEBAR_KEY = 'crm_sidebar_collapsed';

export function AppLayout() {
  const { user, logout, workAsPhd } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  // desktop: the sidebar can be narrowed to icons (remembered on this browser); phones keep the slide-in menu
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(SIDEBAR_KEY) === '1'; } catch { return false; } });
  function toggleSidebar() {
    setCollapsed(c => {
      try { localStorage.setItem(SIDEBAR_KEY, c ? '0' : '1'); } catch { /* storage may be blocked */ }
      return !c;
    });
  }
  const [notifs, setNotifs] = useState([]);
  const [showNotifs, setShowNotifs] = useState(false);
  const previousPathRef = useRef(location.pathname);

  useEffect(() => {
    const wasInStudents = previousPathRef.current.startsWith('/students');
    const isInStudents = location.pathname.startsWith('/students');
    if (wasInStudents && !isInStudents) clearStudentListFilters();
    previousPathRef.current = location.pathname;
  }, [location.pathname]);

  const baseNavItems = NAV_CONFIG[user?.role] || [];
  // every role gets Team Chat except centres (they have Help), universities and the PhD team (no chat)
  const navItems = user?.role && !['Center', 'University'].includes(user.role) && !isPhdRole(user.role) && !baseNavItems.some(item => item.to === '/chat')
    ? [...baseNavItems, { to: '/chat', label: 'Team Chat', icon: MessageSquare }]
    : baseNavItems;
  // what is open on each work page (badge next to its name): refreshed every 30 s, on a page change and after actions
  // live updates (socket.io) while logged in
  useEffect(() => {
    connectRealtime();
    return () => disconnectRealtime();
  }, [user?._id]);
  // the sidebar's pages: their code is fetched in the background, so opening one does not wait for it
  const navKey = navItems.map(i => i.to).join('|');
  useEffect(() => prefetchPages(navKey.split('|')), [navKey]);
  const [navCounts, setNavCounts] = useState({});
  useEffect(() => {
    let alive = true;
    let timer = null;
    // the PhD pages have their own counts; a centre and a university have both kinds of pages
    const role = user?.role;
    const asks = [
      isPhdRole(role) ? null : navApi.counts,
      isPhdRole(role) || ['Center', 'University'].includes(role) ? phdApi.navCounts : null,
    ].filter(Boolean);
    // a part that fails keeps its last counts (null), the other part still updates
    const load = () => Promise.all(asks.map(ask => ask().catch(() => null)))
      .then(parts => { if (alive && parts.some(Boolean)) setNavCounts(prev => (parts.every(Boolean) ? Object.assign({}, ...parts) : { ...prev, ...Object.assign({}, ...parts.filter(Boolean)) })); });
    load();
    const iv = setInterval(load, 60000);   // live through the socket; this is only a fallback
    window.addEventListener(NAV_COUNTS_EVENT, load);
    const off = onRealtime('changed', () => { clearTimeout(timer); timer = setTimeout(load, 400); });
    return () => { alive = false; clearInterval(iv); clearTimeout(timer); off(); window.removeEventListener(NAV_COUNTS_EVENT, load); };
  }, [user?._id, user?.role, location.pathname]);
  const unread = notifs.filter(n => !n.read).length;
  const chatUnread = notifs.filter(n => !n.read && ['help_ticket', 'ticket_message', 'chat_message'].includes(n.type)).length;

  // the notifications already known here (null until the first load): only a new one pops up
  const seenNotifs = useRef(null);
  useEffect(() => {
    const apply = (list, announce) => {
      const known = seenNotifs.current;
      if (announce && known) list.filter(n => !n.read && !known.has(n._id)).slice(0, 3).forEach(showNotifToast);
      seenNotifs.current = new Set(list.map(n => n._id));
      setNotifs(list);
    };
    notifApi.list().then(list => apply(list, false)).catch(() => {});
    const check = () => { notifApi.list().then(list => apply(list, true)).catch(() => {}); };
    const iv = setInterval(check, 30000);   // a new notification arrives at once through the socket; this is a fallback
    const off = onRealtime('notification', check);
    return () => { clearInterval(iv); off(); };
  }, []);

  async function markAllRead() {
    try { await notifApi.readAll(); setNotifs(p => p.map(n => ({ ...n, read: true }))); }
    catch { toast.error('Failed to mark read'); }
  }

  const initials = user?.name?.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'U';
  const roleColor = ROLE_COLORS[user?.role] || 'bg-gray-500';

  return (
    <TooltipProvider delayDuration={0}>
    <div className="min-h-screen bg-background flex">
      {/* Sidebar */}
      <aside className={cn(
        'fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r bg-card transition-[transform,width] duration-200',
        collapsed && 'lg:w-16',
        open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      )}>
        {/* Brand */}
        <div className={cn('flex h-14 items-center gap-3 border-b px-4', collapsed && 'lg:justify-center lg:px-0')}>
          <div className={cn('h-7 w-7 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0', roleColor)}>
            {user?.role?.[0]}
          </div>
          <div className={cn('flex-1 min-w-0', collapsed && 'lg:hidden')}>
            <div className="text-sm font-semibold leading-none">EduCRM</div>
            <div className="text-xs text-muted-foreground mt-0.5 truncate">
              {user?.role === 'University' && user?.universityId
                ? typeof user.universityId === 'object'
                  ? user.universityId.name
                  : user.role
                : ROLE_LABELS[user?.role] || phdRoleLabel(user?.role)}
            </div>
          </div>
          <button className="ml-auto lg:hidden" onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
        </div>

        {/* Nav */}
        <nav className={cn('flex-1 overflow-y-auto p-3 space-y-1', collapsed && 'lg:px-2')}>
          {navItems.map(item => {
            // a page under another one in the menu (/center/phd under /center): only the closer one is lit
            const active = item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
              && !navItems.some(o => o.to !== item.to && o.to.startsWith(item.to) && location.pathname.startsWith(o.to));
            return (
              <NavTip key={item.to} show={collapsed} label={item.label}>
                <Link to={item.to} onClick={() => setOpen(false)} aria-label={collapsed ? (navCounts[item.to] > 0 ? `${item.label} (${navCounts[item.to]} open)` : item.label) : undefined}
                  className={cn(
                    'relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors',
                    collapsed && 'lg:justify-center lg:px-0 lg:py-2.5',
                    active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  )}>
                  <item.icon className={cn('h-4 w-4 flex-shrink-0', collapsed && 'lg:h-5 lg:w-5')} />
                  <span className={cn(item.wrap ? 'min-w-0 leading-snug' : 'truncate', collapsed && 'lg:hidden')}>{item.label}</span>
                  {['/chat', '/help'].includes(item.to) && chatUnread > 0 && (
                    <span className={cn(
                      'ml-auto flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold',
                      collapsed && 'lg:absolute lg:right-1 lg:top-0.5 lg:ml-0 lg:h-4 lg:min-w-4 lg:px-1',
                      active ? 'bg-white text-primary' : 'bg-red-500 text-white'
                    )}>
                      {chatUnread > 9 ? '9+' : chatUnread}
                    </span>
                  )}
                  {navCounts[item.to] > 0 && (
                    <span title={`${navCounts[item.to]} open`} className={cn(
                      'ml-auto flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold tabular-nums',
                      collapsed && 'lg:absolute lg:right-1 lg:top-0.5 lg:ml-0 lg:h-4 lg:min-w-4 lg:px-1',
                      active ? 'bg-white text-primary' : 'bg-violet-600 text-white'
                    )}>
                      {navCounts[item.to] > 99 ? '99+' : navCounts[item.to]}
                    </span>
                  )}
                  {active && <ChevronRight className={cn('h-3.5 w-3.5', !(navCounts[item.to] > 0) && 'ml-auto', collapsed && 'lg:hidden')} />}
                </Link>
              </NavTip>
            );
          })}
        </nav>

        {/* User info */}
        <div className={cn('border-t p-3', collapsed && 'lg:px-2')}>
          <div className={cn('flex items-center gap-2.5 mb-2', collapsed && 'lg:justify-center')}>
            <NavTip show={collapsed} label={`${user?.name || ''}${user?.email ? ` · ${user.email}` : ''}`}>
              <div className={cn('h-8 w-8 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0', roleColor)}>
                {initials}
              </div>
            </NavTip>
            <div className={cn('flex-1 min-w-0', collapsed && 'lg:hidden')}>
              <div className="text-sm font-medium truncate">{user?.name}</div>
              <div className="text-xs text-muted-foreground truncate">{user?.email}</div>
            </div>
          </div>
          <NavTip show={collapsed} label="Logout">
            <Button variant="ghost" size="sm" aria-label="Logout" className={cn('w-full justify-start text-muted-foreground hover:text-foreground', collapsed && 'lg:justify-center lg:px-0')} onClick={logout}>
              <LogOut className={cn('h-4 w-4 mr-2', collapsed && 'lg:mr-0')} /><span className={cn(collapsed && 'lg:hidden')}>Logout</span>
            </Button>
          </NavTip>
        </div>
      </aside>

      {/* Overlay */}
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}

      {/* Main */}
      <div className={cn('flex-1 min-w-0 overflow-x-clip flex flex-col min-h-screen transition-[margin] duration-200', collapsed ? 'lg:ml-16' : 'lg:ml-60')}>
        {/* Top bar */}
        <header className="sticky top-0 z-40 flex h-14 min-w-0 items-center overflow-visible border-b bg-card/95 backdrop-blur px-4 gap-3">
          <button className="lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></button>
          <button type="button" onClick={toggleSidebar} aria-label={collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'} title={collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
            className="hidden lg:inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
            {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>
          <div className="flex-1" />

          {/* Light / dark mode, for every role */}
          <ThemeToggle />

          {/* Notifications */}
          <div className="relative">
            <button className="relative p-2 rounded-lg hover:bg-accent" onClick={() => setShowNotifs(p => !p)}>
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-4 w-4 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center font-bold">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>

            {showNotifs && (
              <div className="absolute right-0 top-full z-[120] mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-xl border bg-card shadow-xl">
                <div className="flex items-center justify-between border-b px-4 py-2.5">
                  <span className="text-sm font-semibold">Notifications</span>
                  <div className="flex items-center gap-2">
                    {unread > 0 && (
                      <button onClick={markAllRead} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">
                        Mark all read
                      </button>
                    )}
                    <button onClick={() => setShowNotifs(false)}><X className="h-4 w-4" /></button>
                  </div>
                </div>
                <div className="max-h-80 overflow-y-auto">
                  {notifs.length === 0 ? (
                    <div className="py-8 text-center text-sm text-muted-foreground">No notifications</div>
                  ) : notifs.slice(0, 20).map(n => (
                    <div key={n._id} className={cn('px-4 py-3 text-sm border-b last:border-0 flex items-start gap-2', !n.read && 'bg-blue-50')}>
                      <div className="flex-1 min-w-0">
                        <div className={cn(!n.read && 'font-medium')}>{n.message}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          {new Date(n.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                      {!n.read && (
                        <button
                          title="Mark as read"
                          onClick={async () => {
                            try {
                              await notifApi.readOne(n._id);
                              setNotifs(prev => prev.map(x => x._id === n._id ? { ...x, read: true } : x));
                            } catch {}
                          }}
                          className="flex-shrink-0 h-6 w-6 rounded-full border border-slate-300 hover:border-emerald-500 hover:bg-emerald-50 flex items-center justify-center text-slate-400 hover:text-emerald-600 transition-colors"
                        >
                          <Check className="h-3.5 w-3.5"/>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Admin doing the work of a PhD login (lib/phdAs.js) */}
        {user?.adminAs && (
          <div role="status" className="sticky top-14 z-30 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-950">
            <span><span className="font-semibold">Admin, working as {phdRoleLabel(user.role)}.</span> What you do here is saved with your name.</span>
            <button type="button" onClick={() => { workAsPhd(''); navigate('/phd'); }} className="inline-flex h-8 items-center rounded-lg border border-amber-500 bg-white px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600">Back to Admin</button>
          </div>
        )}

        {/* Page content */}
        <main className={cn('flex-1 min-w-0 overflow-x-clip p-4 md:p-6 mx-auto w-full',
          ['/centre-billing', '/account-ledger', '/invoice', '/payment-adjust', '/marksheet-record', '/dispatch', '/inventory-desk', '/marksheet-requests'].some(p => location.pathname.startsWith(p))
            ? cn('max-w-[100vw]', collapsed ? 'lg:max-w-[calc(100vw-4rem)]' : 'lg:max-w-[calc(100vw-15rem)]')
            : collapsed ? 'max-w-6xl lg:max-w-[1400px]' : 'max-w-6xl')}>
          <Outlet />
        </main>
        {user?.role === 'PhdCoordinator' && <Suspense fallback={null}><PhdEnrollmentAlerts /></Suspense>}
        {user?.role === 'PhdResearchCoordinator' && <Suspense fallback={null}><PhdRwcAlerts /></Suspense>}
      </div>
    </div>
    </TooltipProvider>
  );
}
