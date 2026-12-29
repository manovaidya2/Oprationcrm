import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Suspense, lazy } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { useAuth } from '@/context/AuthContext';
import { AppLayout } from '@/components/AppLayout';
import LoginPage from '@/pages/LoginPage';

// ── Lazy pages ───────────────────────────────────────────────
const DashboardPage        = lazy(() => import('@/pages/DashboardPage'));
const CenterPortalPage     = lazy(() => import('@/pages/CenterPortalPage'));
const StudentDetailPage    = lazy(() => import('@/pages/StudentDetailPage'));
const CounselorPage        = lazy(() => import('@/pages/CounselorPage'));
const AccountantPage       = lazy(() => import('@/pages/AccountantPage'));
const AdmissionsSentPage   = lazy(() => import('@/pages/AdmissionsSentPage'));
const PaymentRecordPage    = lazy(() => import('@/pages/PaymentRecordPage'));
const BankReconciliationPage = lazy(() => import('@/pages/BankReconciliationPage'));
const BankAccountPage      = lazy(() => import('@/pages/BankAccountPage'));
const ExpensesPage         = lazy(() => import('@/pages/ExpensesPage'));
const UniversityPage       = lazy(() => import('@/pages/UniversityPage'));
const UniversityManagePage = lazy(() => import('@/pages/UniversityManagePage'));
const DispatchPage         = lazy(() => import('@/pages/DispatchPage'));
const NewInventoryPage     = lazy(() => import('@/pages/NewInventoryPage'));
const RequestMarksheetsPage = lazy(() => import('@/pages/RequestMarksheetsPage'));
const RequestMarksheetRecordPage = lazy(() => import('@/pages/RequestMarksheetRecordPage'));
const PaymentQueriesPage   = lazy(() => import('@/pages/PaymentQueriesPage'));
const NewInventoryStudentPage = lazy(() => import('@/pages/NewInventoryStudentPage'));
const InventoryPendingPage = lazy(() => import('@/pages/InventoryPendingPage'));
const UniversityCorrectionsPage = lazy(() => import('@/pages/UniversityCorrectionsPage'));
const MonitoringPage       = lazy(() => import('@/pages/MonitoringPage'));
const StudentsPage         = lazy(() => import('@/pages/StudentsPage'));
const CentersPage          = lazy(() => import('@/pages/CentersPage'));
const SettingsPage              = lazy(() => import('@/pages/SettingsPage'));
const PhdAdminPage              = lazy(() => import('@/pages/PhdAdminPage'));
const PhdAdmissionsPage         = lazy(() => import('@/pages/PhdAdmissionsPage'));
const PhdStudentsPage           = lazy(() => import('@/pages/PhdStudentsPage'));
const PhdWorkRequestsPage       = lazy(() => import('@/pages/PhdWorkRequestsPage'));
const PhdTimelinePage           = lazy(() => import('@/pages/PhdTimelinePage'));
const PhdInventoryPage          = lazy(() => import('@/pages/PhdInventoryPage'));
const PhdAccountsPage           = lazy(() => import('@/pages/PhdAccountsPage'));
const PhdAccountantWorkPage     = lazy(() => import('@/pages/PhdAccountantWorkPage'));
const PhdVerificationPage       = lazy(() => import('@/pages/PhdVerificationPage'));
const PhdFeesPage               = lazy(() => import('@/pages/PhdFeesPage'));
const PhdUniversityPage = lazy(() => import('@/pages/PhdUniversityPage'));
const PhdDeskPage = lazy(() => import('@/pages/PhdDeskPage'));
const PhdDeliverableRequestsPage = lazy(() => import('@/pages/PhdDeliverableRequestsPage'));
const PhdReportRequestsPage = lazy(() => import('@/pages/PhdReportRequestsPage'));
const PhdTfWorkPage = lazy(() => import('@/pages/PhdTfWorkPage'));
const PhdTfConfirmPage = lazy(() => import('@/pages/PhdTfConfirmPage'));
const PhdRwcWorkPage = lazy(() => import('@/pages/PhdRwcWorkPage'));
const RejectedPaymentsPage      = lazy(() => import('@/pages/RejectedPaymentsPage'));
const ActivityLogPage      = lazy(() => import('@/pages/ActivityLogPage'));
const ChatPage             = lazy(() => import('@/pages/ChatPage'));
const CentreBillingPage    = lazy(() => import('@/pages/CentreBillingPage'));
const AccountLedgerPage    = lazy(() => import('@/pages/AccountLedgerPage'));
const InvoicePage          = lazy(() => import('@/pages/InvoicePage'));
const PaymentAdjustPage     = lazy(() => import('@/pages/PaymentAdjustPage'));
const AdmissionMarkerPage   = lazy(() => import('@/pages/AdmissionMarkerPage'));
const AdmissionTimelinePage = lazy(() => import('@/pages/AdmissionTimelinePage'));
const NotFoundPage        = lazy(() => import('@/pages/NotFoundPage'));

// while a page's code loads (rarely now: the sidebar's pages are fetched in the background, lib/prefetchPages.js) — a
// small spinner in the page area, not a blank screen
const Spin = () => (
  <div className="flex h-48 items-center justify-center">
    <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
  </div>
);
const W = ({ children }) => <Suspense fallback={<Spin />}>{children}</Suspense>;

// Role → home route mapping
const ROLE_HOME = {
  Admin:      '/',
  Counselor:  '/counselor',
  ViewerCounselor: '/counselor',
  Center:     '/center',
  Accountant: '/accountant',
  University: '/university',
  Dispatch:   '/dispatch',
  Inventory:  '/inventory-desk',
  Payment:    '/payment-adjust',
  AdmissionMarker: '/admissions',
  Monitoring: '/monitoring/inventory',
  PhdCoordinator: '/phd-admissions',
  PhdAccountant: '/phd-accounts',
  PhdInventory: '/phd-inventory',
  PhdDispatch: '/phd-desk/dispatch',
  PhdResearchCoordinator: '/phd-rwc-work',
  PhdTf: '/phd-tf-work',
};

// Routes each role can access
const ROLE_ALLOWED = {
  Center:     ['/center', '/students/', '/help'],
  Accountant: ['/admission-timeline', '/accountant', '/payment-queries', '/admissions-sent', '/payment-record', '/bank-reconciliation', '/expenses', '/students', '/students/', '/centers', '/new-inventory', '/centre-billing', '/account-ledger', '/invoice', '/payment-adjust', '/chat'],
  University: ['/university', '/students/', '/university-phd'],
  Dispatch:   ['/dispatch', '/students', '/students/', '/new-inventory', '/chat'],
  Inventory:  ['/inventory-desk', '/marksheet-requests', '/marksheet-record', '/university-corrections', '/students', '/students/', '/new-inventory', '/inventory-pending', '/chat'],
  Payment:    ['/payment-adjust', '/chat'],
  // a senior watching the Inventory and Dispatch teams: their pending work and performance (view only) + reminders
  Monitoring: ['/monitoring', '/chat'],
  // a PhD-team login: the PhD admissions of every centre, nothing of the regular admissions
  // '/phd-work' is the page's old address: it only leads on to '/phd-research-work'
  PhdCoordinator: ['/phd-admissions', '/phd-students', '/phd-research-work', '/phd-work', '/phd-timeline', '/phd-fees', '/phd-research-payments', '/phd-deliverables'],
  // the PhD Accountant: what the coordinator sent on, and every PhD payment
  PhdAccountant: ['/phd-accounts', '/phd-students', '/phd-research-accounts', '/phd-payments', '/phd-research-payments', '/phd-report-requests', '/phd-inventory', '/phd-verification'],
  // PhD Inventory: the demands, deliverables and letters of every PhD student
  PhdInventory: ['/phd-inventory'],
  // TF Panel: the Research Work requests the PhD Accountant sent to it, and the works to confirm
  PhdTf: ['/phd-tf-work', '/phd-tf-confirm'],
  // Research Work Coordinator: the works the TF Panel sent to it
  PhdResearchCoordinator: ['/phd-rwc-work'],
  // a PhD-team login whose work is not decided yet: only its own panel
  PhdDispatch: ['/phd-desk/dispatch'],
  // Adds admissions inside a centre's panel (/center); students and centres are view-only
  AdmissionMarker: ['/admissions', '/center', '/students', '/students/', '/centers', '/chat'],
  Counselor:  ['/admission-timeline', '/counselor', '/request-marksheets', '/payment-queries', '/center', '/students', '/centers', '/dashboard', '/new-inventory', '/centre-billing', '/account-ledger', '/invoice', '/chat'],
  // no '/center': a Viewer Counselor does not switch into a centre panel
  ViewerCounselor: ['/admission-timeline', '/counselor', '/payment-queries', '/students', '/students/', '/centers', '/new-inventory', '/centre-billing', '/account-ledger', '/invoice', '/chat'],
};

function ProtectedRoute({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace />;

  const home = ROLE_HOME[user.role] || '/';
  if (location.pathname === '/' && user.role !== 'Admin') {
    return <Navigate to={home} replace />;
  }

  const allowed = ROLE_ALLOWED[user.role];
  if (allowed && !allowed.some(p => location.pathname === p || location.pathname.startsWith(p))) {
    return <Navigate to={home} replace />;
  }

  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
          <Route index element={<W><DashboardPage /></W>} />
          {/* Center portal */}
          <Route path="center"              element={<W><CenterPortalPage /></W>} />
          {/* the panel's PhD section (a separate flow): the same page, on its PhD side */}
          <Route path="center/phd"          element={<W><CenterPortalPage /></W>} />
          <Route path="students/:id"        element={<W><StudentDetailPage /></W>} />
          {/* Counselor */}
          <Route path="counselor"           element={<W><CounselorPage /></W>} />
          {/* Accountant */}
          <Route path="accountant"          element={<W><AccountantPage /></W>} />
          {/* the accountant's record: admissions sent / sent back, payments verified / rejected — by day */}
          <Route path="admissions-sent"     element={<W><AdmissionsSentPage /></W>} />
          <Route path="payment-record"      element={<W><PaymentRecordPage /></W>} />
          <Route path="bank-reconciliation" element={<W><BankReconciliationPage /></W>} />
          <Route path="bank-reconciliation/:accountId" element={<W><BankAccountPage /></W>} />
          {/* Expenses: money paid out, entered by hand (Admin, Accountant) */}
          <Route path="expenses"            element={<W><ExpensesPage /></W>} />
          {/* University portal (for University role) */}
          <Route path="university"          element={<W><UniversityPage /></W>} />
          {/* University management (Admin only) */}
          <Route path="universities"        element={<W><UniversityManagePage /></W>} />
          {/* Inventory team: documents from the university (receive, check, scan); Dispatch: courier to centres */}
          <Route path="inventory-desk"      element={<W><DispatchPage key="inventory" mode="inventory" /></W>} />
          <Route path="dispatch"            element={<W><DispatchPage key="dispatch" mode="dispatch" /></W>} />
          {/* counselors' marksheet requests straight to the Inventory team (its page / the counselor's) */}
          <Route path="marksheet-requests"  element={<W><DispatchPage key="marksheet" mode="marksheet" /></W>} />
          <Route path="marksheet-record"    element={<W><RequestMarksheetRecordPage /></W>} />
          <Route path="request-marksheets"  element={<W><RequestMarksheetsPage /></W>} />
          {/* course fee queries: counselor -> the centre's Viewer Counselor */}
          <Route path="payment-queries"     element={<W><PaymentQueriesPage /></W>} />
          <Route path="new-inventory"       element={<W><NewInventoryPage /></W>} />
          <Route path="new-inventory/:studentId" element={<W><NewInventoryStudentPage /></W>} />
          <Route path="inventory-pending"    element={<W><InventoryPendingPage /></W>} />
          <Route path="university-corrections" element={<W><UniversityCorrectionsPage /></W>} />
          {/* a senior watching the teams: one page per team */}
          <Route path="monitoring"           element={<Navigate to="/monitoring/inventory" replace />} />
          <Route path="monitoring/inventory" element={<W><MonitoringPage key="Inventory" team="Inventory" /></W>} />
          <Route path="monitoring/dispatch"  element={<W><MonitoringPage key="Dispatch" team="Dispatch" /></W>} />
          {/* Admin / Counselor shared */}
          <Route path="students"            element={<W><StudentsPage /></W>} />
          <Route path="centers"             element={<W><CentersPage /></W>} />
          <Route path="settings"            element={<W><SettingsPage /></W>} />
          {/* Admin's PhD page: everything of PhD in one place (dashboard, admissions, payments, PhD settings) */}
          <Route path="phd"                 element={<W><PhdAdminPage /></W>} />
          <Route path="phd/:tab"            element={<W><PhdAdminPage /></W>} />
          <Route path="phd-settings"        element={<Navigate to="/phd/settings" replace />} />
          {/* the PhD team's page (PhD Coordinator, Admin): PhD admissions of every centre */}
          <Route path="phd-admissions"      element={<W><PhdAdmissionsPage /></W>} />
          <Route path="phd-students"        element={<W><PhdStudentsPage /></W>} />
          <Route path="phd-research-work"   element={<W><PhdWorkRequestsPage /></W>} />
          <Route path="phd-work"            element={<Navigate to="/phd-research-work" replace />} />
          <Route path="phd-timeline"        element={<W><PhdTimelinePage /></W>} />
          <Route path="phd-inventory"       element={<W><PhdInventoryPage /></W>} />
          {/* the PhD Accountant's pages */}
          <Route path="phd-accounts"        element={<W><PhdAccountsPage /></W>} />
          <Route path="phd-research-accounts" element={<W><PhdAccountantWorkPage /></W>} />
          <Route path="phd-verification"    element={<W><PhdVerificationPage /></W>} />
          {/* Shodhganga and the periodic report: asked for by the coordinator, approved by the accountant */}
          <Route path="phd-deliverables" element={<W><PhdDeliverableRequestsPage /></W>} />
          <Route path="phd-report-requests" element={<W><PhdReportRequestsPage /></W>} />
          <Route path="phd-tf-work"         element={<W><PhdTfWorkPage /></W>} />
          <Route path="phd-tf-confirm"      element={<W><PhdTfConfirmPage /></W>} />
          <Route path="phd-rwc-work"        element={<W><PhdRwcWorkPage /></W>} />
          {/* the panel of PhD Dispatch */}
          <Route path="phd-desk/*"          element={<W><PhdDeskPage /></W>} />
          <Route path="university-phd"      element={<W><PhdUniversityPage /></W>} />
          {/* the payments of the centres: the coordinator sends them (phd-fees), the accountant checks them (phd-payments) */}
          <Route path="phd-fees"            element={<W><PhdFeesPage /></W>} />
          <Route path="phd-payments"        element={<W><PhdFeesPage /></W>} />
          <Route path="phd-research-payments" element={<W><PhdFeesPage work /></W>} />
          <Route path="chat"                element={<W><ChatPage /></W>} />
          <Route path="centre-billing"           element={<W><CentreBillingPage /></W>} />
          <Route path="centre-billing/:centerId" element={<W><CentreBillingPage /></W>} />
          <Route path="account-ledger"           element={<W><AccountLedgerPage /></W>} />
          <Route path="invoice"                  element={<W><InvoicePage /></W>} />
          <Route path="invoice/:centerId"        element={<W><InvoicePage /></W>} />
          <Route path="payment-desk"        element={<Navigate to="/payment-adjust" replace />} />   {/* the old page */}
          <Route path="payment-adjust"      element={<W><PaymentAdjustPage /></W>} />
          <Route path="admissions"          element={<W><AdmissionMarkerPage /></W>} />
          <Route path="admission-timeline"  element={<W><AdmissionTimelinePage /></W>} />
          <Route path="help"               element={<W><ChatPage /></W>} />
          <Route path="rejected-payments"   element={<W><RejectedPaymentsPage /></W>} />
          <Route path="activity"            element={<W><ActivityLogPage /></W>} />
          <Route path="*"                   element={<W><NotFoundPage /></W>} />
        </Route>
      </Routes>
      <Toaster richColors position="top-right" />
    </BrowserRouter>
  );
}

