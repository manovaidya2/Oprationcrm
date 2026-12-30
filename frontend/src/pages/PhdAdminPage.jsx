import { lazy, Suspense } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { CalendarClock, ChevronRight, ClipboardList, GraduationCap, Users, IndianRupee, LayoutDashboard, ListChecks, Loader2, Settings } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { phdRoleLabel } from '@/lib/phd';
import { PHD_AS_ROLES } from '@/lib/phdAs';

const PhdDashboard = lazy(() => import('@/components/phd/admin/PhdDashboard'));
const PhdPayments = lazy(() => import('@/components/phd/admin/PhdPayments'));
const PhdAdmissionsPage = lazy(() => import('@/pages/PhdAdmissionsPage'));
const PhdSettingsPage = lazy(() => import('@/pages/PhdSettingsPage'));
const PhdStudentsPage = lazy(() => import('@/pages/PhdStudentsPage'));
const PhdWorkRequestsPage = lazy(() => import('@/pages/PhdWorkRequestsPage'));
const PhdTimelinePage = lazy(() => import('@/pages/PhdTimelinePage'));
const PhdInventoryPage = lazy(() => import('@/pages/PhdInventoryPage'));

const TABS = [
  { key: '',           label: 'Dashboard',    icon: LayoutDashboard },
  { key: 'admissions', label: 'Admissions',   icon: GraduationCap },
  { key: 'students',   label: 'Students',     icon: Users },
  { key: 'work',       label: 'Research Work',     icon: ClipboardList },
  { key: 'timeline',   label: 'Timeline',     icon: CalendarClock },
  { key: 'inventory',  label: 'Inventory',    icon: ListChecks },
  { key: 'payments',   label: 'Payments',     icon: IndianRupee },
  { key: 'settings',   label: 'PhD Settings', icon: Settings },
];

// Admin's PhD page: everything of PhD behind one menu item, kept apart from the regular admissions.
// Dashboard, Admissions, Students, Research Work, Timeline, Inventory and Payments show everything; a student is deleted on its page.
// To do the work of a PhD login (add, change, verify, send), Admin opens the panel of that login with "Work as" and has
// everything there as that login (lib/phdAs.js). PhD banks and PhD logins are managed in PhD Settings.
export default function PhdAdminPage() {
  const { tab = '' } = useParams();
  const navigate = useNavigate();
  const { workAsPhd } = useAuth();
  if (!TABS.some(t => t.key === tab)) return <Navigate to="/phd" replace />;

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-slate-800">PhD</h1>
          <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">Separate from regular admissions</span>
        </div>
        <p className="mt-1 text-sm text-slate-500">PhD admissions, PhD payments and PhD banks of every centre. Nothing of the regular admissions is counted here.</p>
      </div>

      <section aria-label="Work as a PhD login" className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
        <p className="text-sm font-semibold text-slate-900">Work as a PhD login</p>
        <p className="text-xs text-slate-600">Open the panel of a login and do its work there: add, change, verify, send. It is saved with your name.</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {PHD_AS_ROLES.map(role => (
            <button key={role} type="button" onClick={() => { workAsPhd(role); navigate('/'); }}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-teal-600 bg-white px-3 text-sm font-semibold text-teal-800 hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">{phdRoleLabel(role)}<ChevronRight className="h-4 w-4" /></button>
          ))}
        </div>
      </section>

      <nav aria-label="PhD sections" className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map(item => {
          const { key, label, icon: Icon } = item;
          const active = key === tab;
          return (
            <Link key={key} to={key ? `/phd/${key}` : '/phd'} aria-current={active ? 'page' : undefined}
              className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-sm font-semibold transition-colors ${active ? 'border-teal-700 text-teal-800' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
              <Icon className="h-4 w-4" />{label}
            </Link>
          );
        })}
      </nav>

      <Suspense fallback={<div className="flex h-40 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>}>
        {tab === '' && <PhdDashboard />}
        {tab === 'admissions' && <PhdAdmissionsPage embedded />}
        {tab === 'students' && <PhdStudentsPage embedded />}
        {tab === 'work' && <PhdWorkRequestsPage embedded />}
        {tab === 'timeline' && <PhdTimelinePage embedded />}
        {tab === 'inventory' && <PhdInventoryPage embedded />}
        {tab === 'payments' && <PhdPayments />}
        {tab === 'settings' && <PhdSettingsPage embedded />}
      </Suspense>
    </div>
  );
}
