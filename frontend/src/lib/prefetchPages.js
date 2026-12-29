// After login, the code of the pages in this login's sidebar is fetched quietly in the background (one at a time, once
// the first page is up), so opening a page from the sidebar does not wait for its code to download.
// The same files App.jsx loads lazily: the browser keeps one copy, so a page fetched here opens at once there.
const PAGE_CODE = {
  '/': () => import('@/pages/DashboardPage'),
  '/admission-timeline': () => import('@/pages/AdmissionTimelinePage'),
  '/students': () => Promise.all([import('@/pages/StudentsPage'), import('@/pages/StudentDetailPage')]),
  '/centers': () => import('@/pages/CentersPage'),
  '/new-inventory': () => Promise.all([import('@/pages/NewInventoryPage'), import('@/pages/NewInventoryStudentPage')]),
  '/inventory-pending': () => import('@/pages/InventoryPendingPage'),
  '/university-corrections': () => import('@/pages/UniversityCorrectionsPage'),
  '/inventory-desk': () => import('@/pages/DispatchPage'),
  '/marksheet-requests': () => import('@/pages/DispatchPage'),
  '/dispatch': () => import('@/pages/DispatchPage'),
  '/marksheet-record': () => import('@/pages/RequestMarksheetRecordPage'),
  '/request-marksheets': () => import('@/pages/RequestMarksheetsPage'),
  '/payment-queries': () => import('@/pages/PaymentQueriesPage'),
  '/centre-billing': () => import('@/pages/CentreBillingPage'),
  '/account-ledger': () => import('@/pages/AccountLedgerPage'),
  '/payment-adjust': () => import('@/pages/PaymentAdjustPage'),
  '/invoice': () => import('@/pages/InvoicePage'),
  '/chat': () => import('@/pages/ChatPage'),
  '/help': () => import('@/pages/ChatPage'),
  '/universities': () => import('@/pages/UniversityManagePage'),
  '/activity': () => import('@/pages/ActivityLogPage'),
  '/rejected-payments': () => import('@/pages/RejectedPaymentsPage'),
  '/settings': () => import('@/pages/SettingsPage'),
  '/phd': () => Promise.all([import('@/pages/PhdAdminPage'), import('@/components/phd/admin/PhdDashboard')]),
  '/phd-admissions': () => Promise.all([import('@/pages/PhdAdmissionsPage'), import('@/components/phd/PhdTeamScholar')]),
  '/phd-students': () => import('@/pages/PhdStudentsPage'),
  '/phd-research-work': () => import('@/pages/PhdWorkRequestsPage'),
  '/phd-timeline': () => import('@/pages/PhdTimelinePage'),
  '/phd-inventory': () => import('@/pages/PhdInventoryPage'),
  '/phd-verification': () => import('@/pages/PhdVerificationPage'),
  '/phd-accounts': () => Promise.all([import('@/pages/PhdAccountsPage'), import('@/components/phd/PhdTeamScholar')]),
  '/phd-fees': () => import('@/pages/PhdFeesPage'),
  '/phd-payments': () => import('@/pages/PhdFeesPage'),
  '/phd-research-payments': () => import('@/pages/PhdFeesPage'),
  '/phd-research-accounts': () => Promise.all([import('@/pages/PhdAccountantWorkPage'), import('@/components/phd/PhdTeamScholar')]),
  '/phd-deliverables': () => Promise.all([import('@/pages/PhdDeliverableRequestsPage'), import('@/components/phd/PhdTeamScholar')]),
  '/phd-report-requests': () => import('@/pages/PhdReportRequestsPage'),
  '/phd-tf-work': () => import('@/pages/PhdTfWorkPage'),
  '/phd-tf-confirm': () => import('@/pages/PhdTfConfirmPage'),
  '/phd-rwc-work': () => import('@/pages/PhdRwcWorkPage'),
  '/phd-desk/dispatch': () => import('@/pages/PhdDeskPage'),
  '/university-phd': () => import('@/pages/PhdUniversityPage'),
  '/counselor': () => import('@/pages/CounselorPage'),
  '/center': () => import('@/pages/CenterPortalPage'),
  '/center/phd': () => Promise.all([import('@/pages/CenterPortalPage'), import('@/components/phd/CentrePhdSection')]),
  '/accountant': () => import('@/pages/AccountantPage'),
  '/admissions-sent': () => import('@/pages/AdmissionsSentPage'),
  '/payment-record': () => import('@/pages/PaymentRecordPage'),
  '/expenses': () => import('@/pages/ExpensesPage'),
  '/bank-reconciliation': () => Promise.all([import('@/pages/BankReconciliationPage'), import('@/pages/BankAccountPage')]),
  '/university': () => import('@/pages/UniversityPage'),
  '/admissions': () => import('@/pages/AdmissionMarkerPage'),
  '/monitoring/inventory': () => import('@/pages/MonitoringPage'),
  '/monitoring/dispatch': () => import('@/pages/MonitoringPage'),
};

let started = false;
export function prefetchPages(paths = []) {
  if (started) return () => {};
  started = true;
  let stopped = false;
  const todo = [...new Set(paths)].map(p => PAGE_CODE[p]).filter(Boolean);
  const timer = setTimeout(async () => {
    for (const load of todo) {
      if (stopped) return;
      try { await load(); } catch { /* not there now (e.g. a new release): it loads when opened */ }
    }
  }, 1500);
  return () => { stopped = true; clearTimeout(timer); started = false; };
}
