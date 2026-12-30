import { phdAs, phdAsHeader } from './phdAs';
const BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
export const MEDIA = BASE.replace(/\/api\/?$/, '');

function token() { return localStorage.getItem('crm_token'); }

// ── Fewer requests ───────────────────────────────────────────
// 1. The same GET asked twice at the same moment (two parts of a page) is sent once; both get the answer.
// 2. Small lists every page needs (payment accounts, universities, counselors, centres) are kept for half a minute.
//    Anything this login saves empties them, so a change made here shows at once.
const inflight = new Map();   // "token|path" -> promise of the answer's text
const lookups  = new Map();   // "token|path" -> { text, at }
const LOOKUP_MS = 30 * 1000;
const LOOKUP = /^\/(payment-accounts|universities|counselors|centers)(\?|$)/;
const READ_ONLY_POST = /^\/(payments-bulk|centre-billing\/[^/]+\/preview)/;   // a POST that only reads
export function clearApiCache() { lookups.clear(); inflight.clear(); }
const savedSomething = path => { if (!READ_ONLY_POST.test(path)) lookups.clear(); };

async function failure(res) {
  const err = await res.json().catch(() => ({ error: res.statusText }));
  const error = new Error(err.error || err.message || 'Request failed');
  error.status = res.status;
  error.details = err.details;
  return error;
}

async function getOnce(path) {
  const key = `${token()}|${phdAs()}|${path}`;   // (Admin as a PhD login gets that login's answer)
  const kept = LOOKUP.test(path) ? lookups.get(key) : null;
  if (kept && Date.now() - kept.at < LOOKUP_MS) return JSON.parse(kept.text);
  let asked = inflight.get(key);
  if (!asked) {
    asked = (async () => {
      const res = await fetch(`${BASE}${path}`, { headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: `Bearer ${token()}` } : {}), ...phdAsHeader(path) } });
      if (!res.ok) throw await failure(res);
      return res.status === 204 ? '' : res.text();
    })().finally(() => inflight.delete(key));
    inflight.set(key, asked);
  }
  const text = await asked;
  if (text && LOOKUP.test(path)) lookups.set(key, { text, at: Date.now() });
  return text ? JSON.parse(text) : null;   // each caller gets its own copy
}

export async function request(path, options = {}) {
  if ((!options.method || options.method === 'GET') && !options.body && !options.headers && !options.signal) return getOnce(path);
  savedSomething(path);
  const isFormData = options.body instanceof FormData;
  const headers = {
    // Don't set Content-Type for FormData — browser sets multipart/form-data + boundary automatically
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
    ...phdAsHeader(path),
    ...options.headers,
  };
  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  if (!res.ok) throw await failure(res);
  savedSomething(path);
  return res.status === 204 ? null : res.json();
}

// File upload (no Content-Type header — browser sets multipart boundary)
export async function uploadRequest(path, method, formData) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token()}`, ...phdAsHeader(path) },
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Upload failed');
  }
  savedSomething(path);
  return res.json();
}

// ── AUTH ────────────────────────────────────────────────────
export const authApi = {
  me:             ()         => request('/auth/me'),
  listUsers:      (role)     => request(`/auth/users${role ? `?role=${role}` : ''}`),
  createUser:     (data)     => request('/auth/users', { method: 'POST', body: JSON.stringify(data) }),
  resetPassword:  (id, pwd)  => request(`/auth/users/${id}/password`, { method: 'PATCH', body: JSON.stringify({ password: pwd }) }),
  changeOwnPassword: (currentPassword, newPassword) => request(`/auth/me/password`, { method: 'PATCH', body: JSON.stringify({ currentPassword, newPassword }) }),
  updateAvatar:   (avatarSeed) => request('/auth/me/avatar', { method: 'PATCH', body: JSON.stringify({ avatarSeed }) }),
  toggleUser:     (id)       => request(`/auth/users/${id}/toggle`, { method: 'PATCH' }),
  deleteUser:     (id)       => request(`/auth/users/${id}`, { method: 'DELETE' }),
  // team group of a Counselor / Viewer Counselor / Admission Marker login ('' takes them out)
  setTeamGroup:   (id, groupId) => request(`/auth/users/${id}/team-group`, { method: 'PUT', body: JSON.stringify({ groupId: groupId || '' }) }),
  // the one main counselor: every centre and all students go to them
  makeMainCounselor: (id)    => request(`/auth/users/${id}/main-counselor`, { method: 'PUT' }),
};

// ── CANCEL AT THE UNIVERSITY (Accountant / Admin): late-payment cancels, 5 days after the cancel ──
export const universityCancelApi = {
  list: (status = 'pending') => request(`/admission-university-cancel?status=${status}`),
  counts: ()                 => request('/admission-university-cancel?countOnly=1'),
  mark: (ids, note)          => request('/admission-university-cancel', { method: 'POST', body: JSON.stringify({ ids, note }) }),
};

// ── TEAM GROUPS (Admin): a new centre goes to the creator's whole team ──
export const teamGroupsApi = {
  list:   ()         => request('/team-groups'),
  create: (name)     => request('/team-groups', { method: 'POST', body: JSON.stringify({ name }) }),
  rename: (id, name) => request(`/team-groups/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  remove: (id)       => request(`/team-groups/${id}`, { method: 'DELETE' }),
};

// ── UNIVERSITIES ─────────────────────────────────────────────
export const universitiesApi = {
  getAll:  ()         => request('/universities'),
  getOne:  (id)       => request(`/universities/${id}`),
  stats:   (id)       => request(`/universities/${id}/stats`),
  create:  (data)     => request('/universities', { method: 'POST', body: JSON.stringify(data) }),
  update:  (id, data) => request(`/universities/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete:  (id)       => request(`/universities/${id}`, { method: 'DELETE' }),
};

// ── CENTERS ─────────────────────────────────────────────────
export const centersApi = {
  // name, place and counselors of each centre only (a list to pick from): a fraction of the full records
  getNames:        ()            => request('/centers?slim=1'),
  uploadDoc:  (id, fd)       => request(`/centers/${id}/docs`, { method: 'POST', body: fd }),
  deleteDoc:  (id, docId)    => request(`/centers/${id}/docs/${docId}`, { method: 'DELETE' }),
  getAll:  (params = {}) => request(`/centers?${new URLSearchParams(params)}`),
  getOne:  (id)       => request(`/centers/${id}`),
  create:  (data)     => request('/centers', { method: 'POST', body: data instanceof FormData ? data : JSON.stringify(data) }),
  update:  (id, data) => request(`/centers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete:     (id)    => request(`/centers/${id}`, { method: 'DELETE' }),
  getStudents:(id)    => request(`/centers/${id}/students`),
  assignViewerCounselor: (id, counselorId) => request(`/centers/${id}/viewer-counselor`, { method: 'POST', body: JSON.stringify({ counselorId }) }),
  assignAdmissionMarker: (id, userId)      => request(`/centers/${id}/admission-marker`, { method: 'PUT', body: JSON.stringify({ userId: userId || '' }) }),
  // All counselors working on a centre (main + extra)
  getCounselors:   (id)              => request(`/centers/${id}/counselors`),
  addCounselor:    (id, counselorId) => request(`/centers/${id}/counselors`, { method: 'POST', body: JSON.stringify({ counselorId }) }),
  removeCounselor: (id, counselorId) => request(`/centers/${id}/counselors/${counselorId}`, { method: 'DELETE' }),
  // University access control
  getUniversities: (id)     => request(`/centers/${id}/universities`),
  setUniversities: (id, ids)=> request(`/centers/${id}/universities`, { method: 'PUT', body: JSON.stringify({ universityIds: ids }) }),
  getPaymentAccounts: (id)     => request(`/centers/${id}/payment-accounts`),
  setPaymentAccounts: (id, ids)=> request(`/centers/${id}/payment-accounts`, { method: 'PUT', body: JSON.stringify({ accountIds: ids }) }),
};

// ── COUNSELORS ───────────────────────────────────────────────
export const counselorsApi = {
  getAll:      ()         => request('/counselors'),
  getOne:      (id)       => request(`/counselors/${id}`),
  create:      (data)     => request('/counselors', { method: 'POST', body: JSON.stringify(data) }),
  update:      (id, data) => request(`/counselors/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete:      (id)       => request(`/counselors/${id}`, { method: 'DELETE' }),
  addCenter:   (id, cId)  => request(`/counselors/${id}/centers`, { method: 'POST', body: JSON.stringify({ centerId: cId }) }),
};

// ── STUDENTS ─────────────────────────────────────────────────
export const studentsApi = {
  getAll:          (params = {}) => request(`/students?${new URLSearchParams(params)}`), // pass {page, limit} for paginated response
  getOne:          (id)          => request(`/students/${id}`),
  // Unpaid submitted admissions with their timeline stage; pass { centerId } to limit to one centre
  admissionTimeline: (params = {}) => request(`/admission-timeline?${new URLSearchParams(params)}`),
  // Who cancelled / restored admissions and when; pass { centerId } to limit to one centre
  admissionHistory: (params = {}) => request(`/admission-timeline/history?${new URLSearchParams(params)}`),
  // Restore an auto-cancelled admission with the payment that came in late
  restore: (id, data) => request(`/students/${id}/restore`, { method: 'POST', body: JSON.stringify(data) }),
  // (marking an admission cancelled at the university is the Accountant's "Cancel These Admissions" tab: universityCancelApi)
  // Remove that mark when the university starts the admission again
  undoUniversityCancel: (id, reason) => request(`/students/${id}/university-cancelled/undo`, { method: 'POST', body: JSON.stringify({ reason }) }),
  addedDocs: {
    list:       (id, category, asCentre) => request(`/students/${id}/added-docs?category=${category || ''}${asCentre ? '&asCentre=1' : ''}`),
    uploadFile: (id, docId, fd)   => uploadRequest(`/students/${id}/added-docs/${docId}/file`, 'POST', fd),
    setVisible: (id, docId, visible) => request(`/students/${id}/added-docs/${docId}/visibility`, { method: 'PATCH', body: JSON.stringify({ visible }) }),
    add:        (id, d)           => request(`/students/${id}/added-docs`, { method: 'POST', body: JSON.stringify(d) }),
    update:     (id, docId, d)    => request(`/students/${id}/added-docs/${docId}`, { method: 'PATCH', body: JSON.stringify(d) }),
    remove:     (id, docId)       => request(`/students/${id}/added-docs/${docId}`, { method: 'DELETE' }),
    addPayment: (id, docId, fd)   => uploadRequest(`/students/${id}/added-docs/${docId}/payments`, 'POST', fd),
    removePayment: (id, docId, payId) => request(`/students/${id}/added-docs/${docId}/payments/${payId}`, { method: 'DELETE' }),
  },
  create:          (data)        => request('/students', { method: 'POST', body: JSON.stringify(data) }),
  createExistingAdmission: (formData) => uploadRequest('/students/existing-admission', 'POST', formData),
  update:          (id, data)    => request(`/students/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete:          (id, data)    => request(`/students/${id}`, { method: 'DELETE', body: JSON.stringify(data || {}) }),
  // Flow actions
  submit:          (id, data)    => request(`/students/${id}/submit`, { method: 'POST', body: JSON.stringify(data || {}) }),
  approve:         (id)          => request(`/students/${id}/approve`, { method: 'POST' }),
  counselorReforward:    (id)       => request(`/students/${id}/counselor-reforward`, { method: 'POST' }),
  counselorSendToCenter: (id, note) => request(`/students/${id}/counselor-send-to-center`, { method: 'POST', body: JSON.stringify({ note }) }),
  reject:          (id, reason)  => request(`/students/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) }),
  requestChanges:  (id, note)    => request(`/students/${id}/request-changes`, { method: 'POST', body: JSON.stringify({ note }) }),
  accountantAction:(id, action, note) => request(`/students/${id}/accountant-action`, { method: 'POST', body: JSON.stringify({ action, note }) }),
  assignEnrollment:(id, num)     => request(`/students/${id}/enrollment`, { method: 'POST', body: JSON.stringify({ enrollmentNumber: num }) }),
  checkEnrollment: (id, note='', data = {}) => request(`/students/${id}/enrollment-check`, { method: 'POST', body: JSON.stringify({ note, ...data }) }),
  universityReject:(id, reason)  => request(`/students/${id}/university-reject`, { method: 'POST', body: JSON.stringify({ reason }) }),
  accountantForwardToCounselor:(id, note) => request(`/students/${id}/accountant-forward-to-counselor`, { method: 'POST', body: JSON.stringify({ note }) }),
  counselorSendToCenterFinal:(id, note)   => request(`/students/${id}/counselor-send-to-center`, { method: 'POST', body: JSON.stringify({ note, finalReject: true }) }),
  amountSettle:      (id)          => request(`/students/${id}/amount-settle`,      { method: 'POST' }),
  cancelApplication: (id, reason)  => request(`/students/${id}/cancel`,             { method: 'POST', body: JSON.stringify({ reason: reason || '' }) }),
  transferCenter:    (id, centerId, note='') => request(`/students/${id}/transfer-center`, { method: 'POST', body: JSON.stringify({ centerId, note }) }),
  requestSettlement: (id, note, data = {}) => request(`/students/${id}/request-settlement`, { method: 'POST', body: JSON.stringify({ note: note || '', ...data }) }),
  forwardSettlement: (id, note)    => request(`/students/${id}/forward-settlement`, { method: 'POST', body: JSON.stringify({ note: note || '' }) }),
};

// ── PAYMENTS ─────────────────────────────────────────────────
export const paymentsApi = {  get:            (sid, opts = {}) => request(`/payments/${sid}${opts.checkDuplicates ? '?checkDuplicates=1' : ''}`),
  upsertFee:      (sid, data)    => request(`/payments/${sid}`, { method: 'PUT', body: JSON.stringify(data) }),
  addTransaction: (sid, data)    => request(`/payments/${sid}/transactions`, { method: 'POST', body: JSON.stringify(data) }),
  updateTransaction:      (sid, txId, data) => request(`/payments/${sid}/transactions/${txId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  updateTransactionForm:  (sid, txId, fd)   => request(`/payments/${sid}/transactions/${txId}`, { method: 'PATCH', body: fd }),  // FormData for file upload
  accountantFeePayments:  (params = {})     => request(`/accountant/fee-payments?${new URLSearchParams(params)}`),
  resendTransaction: async (sid, txId, formData) => {
    const BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
    const token = localStorage.getItem('crm_token');
    const res = await fetch(`${BASE}/payments/${sid}/transactions/${txId}/resend`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: formData,
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Failed'); }
    return res.json();
  },
  counselorForwardPayment:(sid, txId)       => request(`/payments/${sid}/transactions/${txId}/counsel-verify`, { method: 'PATCH' }),
  counselorRejectPayment: (sid, txId, note) => request(`/payments/${sid}/transactions/${txId}/counsel-reject`, { method: 'PATCH', body: JSON.stringify({ note }) }),
  accountantVerifyPayment:(sid, txId, data) => request(`/payments/${sid}/transactions/${txId}/account-verify`, { method: 'PATCH', body: JSON.stringify(data) }),
 deleteTransaction:      (sid, txId)       => request(`/payments/${sid}/transactions/${txId}`, { method: 'DELETE' }),
  getRejectedPayments:    ()                => request('/payments-rejected'),
  // extra: { only: 'paid' | 'totals' | 'pending_counselor' } for part of each record; { mine: true } for every student of this counselor
  bulkGet:                (studentIds, extra = {}) => request('/payments-bulk', { method: 'POST', body: JSON.stringify({ studentIds, ...extra }) }),
};

// ── DOCUMENTS ────────────────────────────────────────────────
export const docsApi = {
  list:           (params = {}) => request(`/documents?${new URLSearchParams(params)}`),
  get:            (id)          => request(`/documents/${id}`),
  create:         (fd)          => uploadRequest('/documents', 'POST', fd),
  // Other documents, one or several, with their payment (together = one payment split by charge, or one each)
  createOtherBatch: (fd)        => uploadRequest('/documents/other-batch', 'POST', fd),
  update:         (id, fd)      => uploadRequest(`/documents/${id}`, 'PATCH', fd),
  delete:         (id)          => request(`/documents/${id}`, { method: 'DELETE' }),
  // Flow
  forward:        (id)          => request(`/documents/${id}/forward`, { method: 'PATCH' }),
  setUrgent:      (id, urgent)  => request(`/documents/${id}/urgent`, { method: 'PATCH', body: JSON.stringify({ urgent }) }),
  requestChanges: (id, note)    => request(`/documents/${id}/request-changes`, { method: 'PATCH', body: JSON.stringify({ note }) }),
  accountantAction:(id, action, note) => request(`/documents/${id}/accountant-action`, { method: 'PATCH', body: JSON.stringify({ action, note }) }),
  dispatchReceive:(id)          => request(`/documents/${id}/dispatch-receive`, { method: 'PATCH' }),
  // { ids, receivedAt?, company?, trackingNo?, note? } -> { received: [ids], failed: [{ id, name?, error }] }
  dispatchReceiveMany: (data)   => request('/documents/dispatch-receive', { method: 'POST', body: JSON.stringify(data) }),
  // Dispatch closes old requests that are not moving ({ ids, reason? }) / reopens them ({ ids })
  closeRequests:  (data)        => request('/documents/close', { method: 'POST', body: JSON.stringify(data) }),
  // couriered requests the centre has received (Dispatch marks them) { ids }
  centreReceivedMany: (data)    => request('/documents/centre-received', { method: 'POST', body: JSON.stringify(data) }),
  // Dispatch's correction check: { ids } -> { checked, failed, next: { id: 'scan' | 'dispatch' | 'payment' } } /
  // back to the university { ids, note }
  correctionChecked: (data)     => request('/documents/correction-checked', { method: 'POST', body: JSON.stringify(data) }),
  sendForCorrection: (data)     => request('/documents/send-for-correction', { method: 'POST', body: JSON.stringify(data) }),
  reopenRequests: (data)        => request('/documents/reopen', { method: 'POST', body: JSON.stringify(data) }),
  dispatchDelete: (id)          => request(`/documents/${id}/dispatch-delete`, { method: 'PATCH' }),
  // marksheets not in the New Inventory: the Inventory team asks the university { ids } -> { requested, failed }
  requestFromUniversity: (data) => request('/documents/request-from-university', { method: 'POST', body: JSON.stringify(data) }),
  uploadScan:     (id, fd)      => uploadRequest(`/documents/${id}/upload-scan`, 'PATCH', fd),
  addPayment:     (id, data)    => request(`/documents/${id}/payments`, { method: 'POST', body: JSON.stringify(data) }),
  verifyPayment:  (id, approved, note) => request(`/documents/${id}/verify-payment`, { method: 'PATCH', body: JSON.stringify({ approved, note }) }),
  dispatchToCenter:(id, data)   => request(`/documents/${id}/dispatch-to-center`, { method: 'PATCH', body: JSON.stringify(data) }),
  dispatchManyToCenter: (data)  => request('/documents/dispatch-to-center', { method: 'POST', body: JSON.stringify(data) }),   // { ids (one centre), company, trackingNo, dispatchDate, documentsDesc }
  accountantForwardScan:(id)    => request(`/documents/${id}/accountant-forward-scan`, { method: 'PATCH' }),
  universityDispatch:(id, data) => request(`/documents/${id}/university-dispatch`, { method: 'PATCH', body: JSON.stringify(data) }),
  // the counselor sent the scanned copy to the centre's coordinator (the centre sees that, not the file)
  markScanSent:     (id)        => request(`/documents/${id}/scan-sent`, { method: 'PATCH' }),
  requestDispatch:  (id, data = {}) => request(`/documents/${id}/request-dispatch`, { method: 'PATCH', body: JSON.stringify(data) }),
  forwardPayment:   (id)        => request(`/documents/${id}/forward-payment`, { method: 'PATCH' }),
  updatePayment:    (id, payId, data) => request(`/documents/${id}/payments/${payId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  confirmDelivery:  (id, data = {}) => request(`/documents/${id}/confirm-delivery`, { method: 'PATCH', body: JSON.stringify(data) }),
  // the centre needs a correction in a couriered document ({ note, actingAsCenter }): counselor -> accountant -> university
  centreCorrection: (id, data)  => request(`/documents/${id}/centre-correction`, { method: 'POST', body: JSON.stringify(data) }),
  correctionForward: (id, data = {}) => request(`/documents/${id}/correction-forward`, { method: 'PATCH', body: JSON.stringify(data) }),          // counselor -> accountant
  correctionToUniversity: (id, data = {}) => request(`/documents/${id}/correction-to-university`, { method: 'PATCH', body: JSON.stringify(data) }),   // accountant -> university
  // the open corrections: { mode, pending, moving } (mode: counselor | accountant; countOnly: 1 -> { count })
  centreCorrections: (params = {}) => request(`/documents/centre-corrections?${new URLSearchParams(params)}`),
  // University Corrections page: { tab: 'at' | 'received' | 'done', search }
  universityCorrections: (params = {}) => request(`/documents/university-corrections?${new URLSearchParams(params)}`),
};

// New Inventory: each student's marksheets / other documents — in the office, sent to the centre, received by it
// (it replaced the old Document Inventory)
export const newInventoryApi = {
  students: (params = {})      => request(`/new-inventory/students?${new URLSearchParams(params)}`),
  student:  (id)               => request(`/new-inventory/students/${id}`),
  addItem:  (id, data)         => request(`/new-inventory/students/${id}/items`, { method: 'POST', body: JSON.stringify(data) }),   // { section, names, packetNo, receivedAt, note, state }
  updateDetails: (itemId, data) => request(`/new-inventory/items/${itemId}/details`, { method: 'PATCH', body: JSON.stringify(data) }),   // { packetNo, receivedAt }
  // where a document is now: 'office' | 'sent' | 'received' (by the centre)
  setCentreState: (itemId, state) => request(`/new-inventory/items/${itemId}/centre`, { method: 'PATCH', body: JSON.stringify({ state }) }),
  // marksheets added straight to the inventory, waiting for Dispatch's correction check / checked { ids }
  checkPending: () => request('/new-inventory/check-pending'),
  correctionChecked: (data) => request('/new-inventory/correction-checked', { method: 'POST', body: JSON.stringify(data) }),
  // held documents back to the university for correction { ids, note }
  sendForCorrection: (data) => request('/new-inventory/send-for-correction', { method: 'POST', body: JSON.stringify(data) }),
  // Inventory Pending List: old students with a marksheet not in the New Inventory yet
  pending: (params = {}) => request(`/new-inventory/pending?${new URLSearchParams(params)}`),
  // a marksheet the student will not have ({ name, notNeeded }) — or { rest: true }: every one still pending
  setNotNeeded: (id, data) => request(`/new-inventory/pending/${id}/not-needed`, { method: 'POST', body: JSON.stringify(data) }),
};

// A counselor's marksheet requests straight to the Inventory team (enrolled students with part of the fee paid)
export const marksheetRequestsApi = {
  students: (params = {}) => request(`/marksheet-requests/students?${new URLSearchParams(params)}`),
  list:     ()            => request('/marksheet-requests'),
  create:   (data)        => request('/marksheet-requests', { method: 'POST', body: JSON.stringify(data) }),   // { studentId, names }
};

// Inventory / Dispatch Monitoring: one team's pending work, work done, time taken (team: Inventory | Dispatch, days: 7 | 30 | 90)
export const monitoringApi = {
  overview: (team, days = 30) => request(`/monitoring/overview?${new URLSearchParams({ team, days })}`),
  remind:   (data)      => request('/monitoring/remind', { method: 'POST', body: JSON.stringify(data) }),   // { team, userId?, message }
};

// what is open on each work page of this login: { '/payment-queries': 3, ... } (sidebar badges)
export const navApi = {
  counts: () => request('/nav-counts'),
};

// Payment queries: counselor -> the centre's Viewer Counselors, to get the course fee from the centre
export const paymentQueriesApi = {
  list:      (status = 'Open') => request(`/payment-queries?status=${status}`),   // Open | Requery | Closed
  create:    (data)            => request('/payment-queries', { method: 'POST', body: JSON.stringify(data) }),   // { studentId, message, billId? } or { centreBillId, message }
  addUpdate: (id, text)        => request(`/payment-queries/${id}/updates`, { method: 'POST', body: JSON.stringify({ text }) }),
  close:     (id, note)        => request(`/payment-queries/${id}/close`, { method: 'POST', body: JSON.stringify({ confirm: true, note }) }),
  attachBill: (id, billId, text) => request(`/payment-queries/${id}/bill`, { method: 'POST', body: JSON.stringify({ billId, text }) }),   // a newer bill on the same open query
  requery:   (id, text)        => request(`/payment-queries/${id}/requery`, { method: 'POST', body: JSON.stringify({ text }) }),   // ask again: the Viewer Counselor's Re-query tab
  setEta:    (id, date, note)  => request(`/payment-queries/${id}/eta`, { method: 'POST', body: JSON.stringify({ date, note }) }),   // Viewer Counselor: expected settle date ('' removes it)
};

// Cancel list (Admission Timeline): a counselor lists old unpaid admissions past day 50, Admin cancels them
export const admissionCancelListApi = {
  add:    (ids, reason) => request('/admission-cancel-list', { method: 'POST', body: JSON.stringify({ ids, reason }) }),
  remove: (ids)         => request('/admission-cancel-list/remove', { method: 'POST', body: JSON.stringify({ ids }) }),
  cancel: (ids, note)   => request('/admission-cancel-list/cancel', { method: 'POST', body: JSON.stringify({ ids, note }) }),
};

// Request Marksheet Record (Inventory): students × marksheets, request the missing ones from the university
export const marksheetRecordApi = {
  list:    (params = {}) => request(`/marksheet-record?${new URLSearchParams(params)}`),
  request: (items)       => request('/marksheet-record/request', { method: 'POST', body: JSON.stringify({ items }) }),   // [{ studentId, name }]
};

// a student's billing from the Admission Timeline: what is due, bills to send with a payment query
// Centre Billing: a bill to a centre for many of its students (sent with a centre payment query)
export const centreBillingApi = {
  list:       (centerId)       => request(`/centre-billing/${centerId}/bills`),
  preview:    (centerId, studentIds) => request(`/centre-billing/${centerId}/preview`, { method: 'POST', body: JSON.stringify({ studentIds }) }),
  createBill: (centerId, data) => request(`/centre-billing/${centerId}/bills`, { method: 'POST', body: JSON.stringify(data) }),
  bill:       (id)             => request(`/centre-bills/${id}`),
};

export const studentBillingApi = {
  get:        (studentId)       => request(`/student-billing/${studentId}`),
  createBill: (studentId, data) => request(`/student-billing/${studentId}/bills`, { method: 'POST', body: JSON.stringify(data || {}) }),
  bill:       (id)              => request(`/student-bills/${id}`),
};

export const chatApi = {
  users:         ()             => request('/chat/users'),
  conversations: (params = {}) => request(`/chat/conversations?${new URLSearchParams(params)}`),
  createChat:    (data)        => request('/chat/conversations', { method: 'POST', body: JSON.stringify(data) }),
  deleteChat:    (id)          => request(`/chat/conversations/${id}`, { method: 'DELETE' }),
  createTicket:  (data)        => request('/chat/tickets', { method: 'POST', body: JSON.stringify(data) }),
  messages:      (id)          => request(`/chat/conversations/${id}/messages`),
  sendMessage:   (id, body)    => request(`/chat/conversations/${id}/messages`, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify({ body }) }),   // text, or FormData (body, files, meta, billKind, billId)
  bills:         (search = '') => request(`/chat/bills?${new URLSearchParams(search ? { search } : {})}`),   // bills this login can attach
  messageBill:   (messageId)   => request(`/chat/messages/${messageId}/bill`),   // a bill shared in a chat, to open
  updateTicket:  (id, status, data = {})  => request(`/chat/tickets/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, ...data }) }),
};


// Bank Reconciliation: the banks with their totals, and one bank's payments (tab = 'verified' | 'pending')
export const bankRecApi = {
  accounts: (params = {}) => request(`/bank-reconciliation/accounts?${new URLSearchParams(params)}`),
  payments: (params = {}) => request(`/bank-reconciliation/payments?${new URLSearchParams(params)}`),
  // verify one waiting payment ({ kind: 'Fee' | 'Document', parentId, txId }) — the same record the other pages use
  verify:   (body)        => request('/bank-reconciliation/verify', { method: 'POST', body: JSON.stringify(body) }),
  // opening + received − withdrawn − expenses = the balance a bank should have (the Bank Book's numbers)
  balance:  (params = {}) => request(`/bank-reconciliation/balance?${new URLSearchParams(params)}`),
};

export const accountantQueueApi = {
  history:       (params = {}) => request(`/accountant/history?${new URLSearchParams(params)}`),
  studentsQueue: (queue, params = {}) => request(`/accountant/students-queue?${new URLSearchParams({ queue, ...params })}`),
  docsQueue:     (queue, params = {}) => request(`/accountant/docs-queue?${new URLSearchParams({ queue, ...params })}`),
  // record pages, by the day the accountant acted: date = 'today' | 'all' | 'YYYY-MM-DD'
  sentAdmissions: (params = {}) => request(`/accountant/sent-admissions?${new URLSearchParams(params)}`),
  paymentRecord:  (params = {}) => request(`/accountant/payment-record?${new URLSearchParams(params)}`),
};

// ── NOTIFICATIONS ─────────────────────────────────────────────
export const notifApi = {
  list:     ()   => request('/notifications'),
  readAll:  ()   => request('/notifications/read-all', { method: 'PATCH' }),
  readOne:  (id) => request(`/notifications/${id}/read`, { method: 'PATCH' }),
};

// ── DASHBOARD ─────────────────────────────────────────────────
export const dashApi = {
  stats: () => request('/dashboard/stats'),
  // one account's payments, for its window on the Dashboard (loaded when the window opens)
  accountTransactions: (accountId) => request(`/dashboard/account-transactions?${new URLSearchParams({ accountId })}`),
};

export const accountLedgerApi = {
  students: (params = {}) => {
    const query = new URLSearchParams(params);
    return request(`/account-ledger${query.toString() ? `?${query}` : ''}`);
  },
  centers: () => request('/account-ledger/centers'),
  centerStudents: (id, params = {}) => {
    const query = new URLSearchParams(params);
    return request(`/account-ledger/centers/${id}${query.toString() ? `?${query}` : ''}`);
  },
  centerSettlements: (id, params = {}) => request(`/account-ledger/centers/${id}/settlements?${new URLSearchParams(params)}`),
  createCenterSettlement: (id, data) => request(`/account-ledger/centers/${id}/settlements`, { method: 'POST', body: JSON.stringify(data) }),
  updateCenterSettlement: (id, settlementId, data) => request(`/account-ledger/centers/${id}/settlements/${settlementId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  reverseCenterSettlement: (id, settlementId, reason) => request(`/account-ledger/centers/${id}/settlements/${settlementId}/reverse`, { method: 'POST', body: JSON.stringify({ reason }) }),
};

// ── AUDIT LOG ────────────────────────────────────────────────
export const auditApi = {
  list: (params = {}) => request(`/audit?${new URLSearchParams(params)}`),
};
// ── PAYMENT ACCOUNTS ─────────────────────────────────────────
export const paymentAccountsApi = {
  list:   ()         => request('/payment-accounts'),
  listAll:()         => request('/payment-accounts/all'),
  create: (data)     => request('/payment-accounts', { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => request(`/payment-accounts/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  remove: (id)       => request(`/payment-accounts/${id}`, { method: 'DELETE' }),
};

// ── PhD ADMISSIONS (a separate flow): the centre's side ──────
// a form with files: everything else travels as one JSON field, "data"
function phdForm(data, files = {}) {
  const fd = new FormData();
  fd.append('data', JSON.stringify(data || {}));
  Object.entries(files).forEach(([field, file]) => { if (file) fd.append(field, file); });
  return fd;
}
const phdCentre = centerId => (centerId ? `?centerId=${centerId}` : '');
export const phdApi = {
  navCounts: () => request('/phd/nav-counts'),   // what waits on each PhD page of this login (sidebar badges)
  list:   (centerId)        => request(`/phd/scholars${phdCentre(centerId)}`),
  count:  (centerId)        => request(`/phd/scholars/count${phdCentre(centerId)}`),
  get:    (id)              => request(`/phd/scholars/${id}`),
  // data.submit = true sends it to the PhD Coordinator; files = { doc_0: File, …, paymentScreenshot: File }
  create: (data, files)     => request('/phd/scholars', { method: 'POST', body: phdForm(data, files) }),
  update: (id, data, files) => request(`/phd/scholars/${id}`, { method: 'PUT', body: phdForm(data, files) }),
  submit: (id)              => request(`/phd/scholars/${id}/submit`, { method: 'POST' }),
  remove: (id, name)        => request(`/phd/scholars/${id}`, { method: 'DELETE', ...(name ? { body: JSON.stringify({ name }) } : {}) }),   // name: Admin deletes one that is not a draft
  addPayment:    (id, payment, screenshot) => request(`/phd/scholars/${id}/payments`, { method: 'POST', body: phdForm(payment, { paymentScreenshot: screenshot }) }),
  removePayment: (id, payId)               => request(`/phd/scholars/${id}/payments/${payId}`, { method: 'DELETE' }),
  // Research Work applied for after the admission: { fee, orcidId, payment? }; files = { workDocument, paymentScreenshot }, both optional
  applyPhdWork:  (id, work, files)         => request(`/phd/scholars/${id}/phd-work`, { method: 'POST', body: phdForm(work, files) }),
  resendPhdWork: (id, work, files) => request(`/phd/scholars/${id}/phd-work/resend`, { method: 'POST', body: phdForm(work, files) }),   // sent back by the coordinator: corrected and sent again
};

// The PhD team's side: the PhD admissions of every centre (PhD Coordinator, Admin); drafts are not in it
export const phdTeamApi = {
  admissions: () => request('/phd/admissions'),
  // the PhD Coordinator's work on a submitted admission
  sendBack:         (id, reason) => request(`/phd/scholars/${id}/send-back`, { method: 'POST', body: JSON.stringify({ reason }) }),
  sendToAccountant: (id, checks) => request(`/phd/scholars/${id}/send-to-accountant`, { method: 'POST', body: JSON.stringify({ checks }) }),
  sendPayment:      (id, payId)  => request(`/phd/scholars/${id}/payments/${payId}/send`, { method: 'POST' }),   // a centre's payment: on to the PhD Accountant
  saveFaculty: (id, faculty, registrationMode) => request(`/phd/scholars/${id}/faculty`, { method: 'PUT', body: JSON.stringify({ faculty, registrationMode }) }),
  saveCourseMarks: (id, data) => request(`/phd/scholars/${id}/course-marks`, { method: 'PUT', body: JSON.stringify(data) }),
  verifyCourseMarks: (id, savedAt) => request(`/phd/scholars/${id}/course-marks/verify`, { method: 'POST', body: JSON.stringify({ savedAt }) }),
  verifiedCourseMarks: id => request(`/phd/scholars/${id}/course-marks/verified`),
  verifiedCourseCertificate: id => request(`/phd/scholars/${id}/course-certificate/verified`),
  editRegistration: (id, changes) => request(`/phd/scholars/${id}/registration-letter`, { method: 'PATCH', body: JSON.stringify(changes) }),
  saveTimeline:     (id, data)   => request(`/phd/scholars/${id}/timeline`, { method: 'PUT', body: JSON.stringify(data) }),
  saveWorkTimeline: (id, data)   => request(`/phd/scholars/${id}/work-timeline`, { method: 'PUT', body: JSON.stringify(data) }),   // Research Work, apart from the admission
  // the PhD Coordinator's work on a Research Work request
  forwardWork:  id           => request(`/phd/scholars/${id}/phd-work/forward`, { method: 'POST' }),
  sendBackWork: (id, reason) => request(`/phd/scholars/${id}/phd-work/send-back`, { method: 'POST', body: JSON.stringify({ reason }) }),
  editWork:     (id, data)   => request(`/phd/scholars/${id}/phd-work`, { method: 'PUT', body: JSON.stringify(data) }),
  timeline:         () => request('/phd/timeline'),        // scholars under their phase, who needs a timeline, auto-cancelled
  workRequests:     () => request('/phd/work-requests'),   // every Research Work request
  // the popup of new enrollment numbers: what this coordinator has not pressed OK on, and OK ({ id, enrollmentNumber } each)
  enrollmentAlerts:     () => request('/phd/enrollment-alerts'),
  enrollmentAlertsSeen: items => request('/phd/enrollment-alerts/seen', { method: 'POST', body: JSON.stringify({ items }) }),
  students:         () => request('/phd/students'),        // every scholar checked and sent on by the coordinator
  editAdmissionOffer: (id, changes) => request(`/phd/scholars/${id}/admission-offer`, { method: 'PATCH', body: JSON.stringify(changes) }),
  editEntranceResult: (id, changes) => request(`/phd/scholars/${id}/entrance-result`, { method: 'PATCH', body: JSON.stringify(changes) }),
  saveEntranceResult: id => request(`/phd/scholars/${id}/entrance-result`, { method: 'PUT' }),
  // a document made in the CRM (key: its deliverable): PhD Inventory sends it for verification, the accountant verifies it
  requestCheck: (id, key) => request(`/phd/scholars/${id}/deliverables/${key}/request`, { method: 'POST' }),
  verifyCheck:  (id, key, hash) => request(`/phd/scholars/${id}/deliverables/${key}/verify`, { method: 'POST', body: JSON.stringify({ hash }) }),
  saveResearchTopic: (id, topic) => request(`/phd/scholars/${id}/research-topic`, { method: 'PUT', body: JSON.stringify({ topic }) }),   // PhD Inventory: printed on the synopsis letter
  researchLetter: (id, key) => request(`/phd/scholars/${id}/research-letters/${key}`),
  editViva: (id, changes) => request('/phd/scholars/' + id + '/viva-letter', { method: 'PATCH', body: JSON.stringify(changes) }),
  editNotification: (id, changes) => request('/phd/scholars/' + id + '/notification-letter', { method: 'PATCH', body: JSON.stringify(changes) }),
  editThesis: (id, changes) => request('/phd/scholars/' + id + '/thesis-letter', { method: 'PATCH', body: JSON.stringify(changes) }),
  editPreThesis: (id, changes) => request('/phd/scholars/' + id + '/pre-thesis-letter', { method: 'PATCH', body: JSON.stringify(changes) }),
  editRdcLetter: (id, changes) => request(`/phd/scholars/${id}/rdc-letter`, { method: 'PATCH', body: JSON.stringify(changes) }),
  editSynopsisLetter: (id, changes) => request(`/phd/scholars/${id}/synopsis-letter`, { method: 'PATCH', body: JSON.stringify(changes) }),   // the PhD Accountant's corrections
  editGuideAllotment: (id, changes) => request(`/phd/scholars/${id}/guide-allotment`, { method: 'PATCH', body: JSON.stringify(changes) }),   // the PhD Accountant's corrections
  editCourseCertificate: (id, changes) => request(`/phd/scholars/${id}/course-certificate`, { method: 'PATCH', body: JSON.stringify(changes) }),   // the PhD Accountant's corrections
  // PhD Inventory: the two lists of a student (list: 'demands' | 'deliverables')
  inventory:        () => request('/phd/inventory'),
  addItems:         (id, list, names)        => request(`/phd/scholars/${id}/items/${list}`, { method: 'POST', body: JSON.stringify({ names }) }),
  tickItem:         (id, list, itemId, done) => request(`/phd/scholars/${id}/items/${list}/${itemId}`, { method: 'PATCH', body: JSON.stringify({ done }) }),
  removeItem:       (id, list, itemId)       => request(`/phd/scholars/${id}/items/${list}/${itemId}`, { method: 'DELETE' }),
};

// Admin's PhD pages (read only): the PhD dashboard and every PhD payment, counted apart from the regular admissions
export const phdAdminApi = {
  dashboard: () => request('/phd/dashboard'),
  payments:  () => request('/phd/payments'),
};

// The PhD Accountant's work on an admission the coordinator sent on. Every call answers with the fresh scholar.
const phdAct = (id, action, body) => request(`/phd/scholars/${id}/${action}`, { method: 'POST', body: JSON.stringify(body || {}) });
// the university's login: the PhD admissions approved for it
export const phdUniversityApi = {
  list:   () => request('/phd/university'),
  enroll: (id, enrollmentNumber) => request(`/phd/university/${id}/enrollment`, { method: 'POST', body: JSON.stringify({ enrollmentNumber }) }),   // gives the number, or corrects it
};

// the deliverables of a student: asked for by the PhD Coordinator, verified by the PhD Accountant
export const phdAskApi = {
  list:    () => request('/phd/item-requests'),   // the students something is asked for
  seen:    () => request('/phd/item-requests/seen', { method: 'POST' }),
  request: (id, items) => request(`/phd/scholars/${id}/item-requests`, { method: 'POST', body: JSON.stringify({ items }) }),
  sent:    (id, items, at) => request(`/phd/scholars/${id}/item-requests/sent`, { method: 'POST', body: JSON.stringify({ items, at }) }),   // sent to the centre on WhatsApp, at: when
  verify:  (id, item) => request(`/phd/scholars/${id}/item-requests/verify`, { method: 'POST', body: JSON.stringify({ item }) }),   // a line added for the student; not the letters and the marksheet
};

// Shodhganga and the periodic report: asked for by the PhD Coordinator, approved by the PhD Accountant
export const phdReportApi = {
  list:     () => request('/phd/report-requests'),   // the PhD Accountant's page
  create:     (id, data, screenshot)        => request(`/phd/scholars/${id}/report-requests`, { method: 'POST', body: phdForm(data, { paymentScreenshot: screenshot }) }),   // { items: [{ item, charge }], payment }
  addPayment: (id, reqId, data, screenshot) => request(`/phd/scholars/${id}/report-requests/${reqId}/payments`, { method: 'POST', body: phdForm(data, { paymentScreenshot: screenshot }) }),
  remove:     (id, reqId)                   => request(`/phd/scholars/${id}/report-requests/${reqId}`, { method: 'DELETE' }),
  check:      (id, reqId, body)             => request(`/phd/scholars/${id}/report-requests/${reqId}/check`, { method: 'POST', body: JSON.stringify(body) }),   // { payId, decision: 'approved' | 'rejected', reason }
};

// the TF Panel: the Research Work requests sent to it (no money in them)
export const phdTfApi = {
  list:   () => request('/phd/tf/requests'),
  get:    id => request(`/phd/tf/requests/${id}`),
  opened: id => request(`/phd/tf/requests/${id}/opened`, { method: 'POST' }),   // the first time its page is open
  saveTopics: (id, body) => request(`/phd/tf/requests/${id}/topics`, { method: 'PUT', body: JSON.stringify(body) }),   // { topics, guideName, savedAt }
  saveMeeting: (id, body) => request(`/phd/tf/requests/${id}/meeting`, { method: 'PUT', body: JSON.stringify(body) }),   // { at, notes, savedAt }
  // the demands (item: one of them). To the Research Work Coordinator: the student's request with all of its works that are empty
  sendToRwc: (id, note) => request(`/phd/tf/requests/${id}/send`, { method: 'POST', body: JSON.stringify({ to: 'rwc', note }) }),
  sendOut:   (id, to, items) => request(`/phd/tf/requests/${id}/send`, { method: 'POST', body: JSON.stringify({ to, items }) }),   // to: 'publisher' | 'printer'
  received: (id, items) => request(`/phd/tf/requests/${id}/received`, { method: 'POST', body: JSON.stringify({ items }) }),   // the hard copies are back
  confirm:  (id, item) => request(`/phd/tf/requests/${id}/works/${item}/confirm`, { method: 'POST' }),   // the work is right
  sendBack: (id, item, note) => request(`/phd/tf/requests/${id}/works/${item}/send-back`, { method: 'POST', body: JSON.stringify({ note }) }),   // … or something is to be changed
  fill: (id, item, link, file) => request(`/phd/tf/requests/${id}/works/${item}/fill`, { method: 'POST', body: phdForm({ link }, { file }) }),   // the final PDF and / or a link; neither: only marked
  undo: (id, item, what) => request(`/phd/tf/requests/${id}/works/${item}/undo`, { method: 'POST', body: JSON.stringify({ what }) }),   // 'fill' | 'publisher' | 'printer'
};

// the Research Work Coordinator: the students' requests the TF Panel sent (no money in them). item: one of the works in a request
export const phdRwcApi = {
  list:   () => request('/phd/research-coordinator/requests'),
  get:    id => request(`/phd/research-coordinator/requests/${id}`),
  alerts: () => request('/phd/research-coordinator/alerts'),   // for the popups
  accept: ids => request('/phd/research-coordinator/accept', { method: 'POST', body: JSON.stringify({ ids }) }),   // OK on the popup: the countdown starts. ids: "<scholar>.<work>"
  start:  id => request(`/phd/research-coordinator/requests/${id}/start`, { method: 'POST' }),
  mark:   (id, item, body) => request(`/phd/research-coordinator/requests/${id}/works/${item}/mark`, { method: 'POST', body: JSON.stringify(body) }),   // { state: 'whatsapp' (sent there) | 'changes' (being changed), at: when it happened, note }
  send:   (id, item) => request(`/phd/research-coordinator/requests/${id}/works/${item}/send`, { method: 'POST' }),   // to the TF Panel for the final approval
};

export const phdAccountantApi = {
  sendWorkToTf: id => phdAct(id, 'phd-work/send-to-tf'),   // Research Work, after its payment is verified
  // decision: 'verified' | 'rejected' (with a reason) | 'pending' (take the check back)
  checkPayment: (id, payId, decision, reason) => phdAct(id, `payments/${payId}/check`, { decision, reason }),
  // the centre's two forms corrected (files: photo, studentSignature, guardianSignature)
  editForms: (id, data, files) => request(`/phd/scholars/${id}/forms`, { method: 'PUT', body: phdForm(data, files) }),
  approve:  (id)         => phdAct(id, 'approve'),              // sent to the university
  hold:     (id, reason) => phdAct(id, 'hold', { reason }),
  resume:   (id)         => phdAct(id, 'resume'),               // take the hold off
  sendBack: (id, reason) => phdAct(id, 'return', { reason }),   // to the centre to correct
  cancel:   (id, reason) => phdAct(id, 'cancel', { reason }),
};

// PhD-team logins (Admin → PhD Settings): made and managed there only, never in the regular Settings
export const phdLoginsApi = {
  list:          ()             => request('/phd/logins'),
  create:        (data)         => request('/phd/logins', { method: 'POST', body: JSON.stringify(data) }),
  resetPassword: (id, password) => request(`/phd/logins/${id}/password`, { method: 'PATCH', body: JSON.stringify({ password }) }),
  toggle:        (id)           => request(`/phd/logins/${id}/toggle`, { method: 'PATCH' }),
  remove:        (id)           => request(`/phd/logins/${id}`, { method: 'DELETE' }),
};

// PhD banks: the accounts PhD payments are paid into (Admin → PhD Settings); their own list, apart from the regular
// payment accounts, so PhD money is reconciled separately
export const phdBanksApi = {
  list:    ()         => request('/phd/banks'),        // the active ones (a centre chooses from these)
  listAll: ()         => request('/phd/banks/all'),    // Admin: with the switched-off ones and payment counts
  create:  (data)     => request('/phd/banks', { method: 'POST', body: JSON.stringify(data) }),
  update:  (id, data) => request(`/phd/banks/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  remove:  (id)       => request(`/phd/banks/${id}`, { method: 'DELETE' }),
};

// ── PAYMENT DESK (roles: Payment, Admin) ─────────────────────
const qs = (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const q = new URLSearchParams(clean).toString();
  return q ? `?${q}` : '';
};

async function downloadFile(path, params = {}) {
  const res = await fetch(`${BASE}${path}${qs(params)}`, { headers: { Authorization: `Bearer ${token()}`, ...phdAsHeader(path) } });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Download failed');
  }
  const disposition = res.headers.get('Content-Disposition') || '';
  const name = (disposition.match(/filename="?([^";]+)"?/) || [])[1] || 'download.csv';
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

const send = (method, path, data) => request(path, { method, body: data instanceof FormData ? data : JSON.stringify(data || {}) });

// Expenses page (Admin, Accountant): money paid out, entered by hand
export const expenseApi = {
  meta:   ()         => request('/expenses/meta'),
  list:   (p)        => request(`/expenses${qs(p)}`),
  create: (d)        => send('POST', '/expenses', d),
  update: (id, d)    => send('PATCH', `/expenses/${id}`, d),
  remove: (id)       => request(`/expenses/${id}`, { method: 'DELETE' }),
  // the heads, made by the accountant
  heads:      ()         => request('/expenses/heads'),
  addHead:    (name)     => send('POST', '/expenses/heads', { name }),
  renameHead: (id, name) => send('PATCH', `/expenses/heads/${id}`, { name }),
  removeHead: (id)       => request(`/expenses/heads/${id}`, { method: 'DELETE' }),
};

export const deskApi = {
  meta:            ()             => request('/payment-desk/meta'),
  dayBook:         (p)            => request(`/payment-desk/day-book${qs(p)}`),
  searchStudents:  (q, centerId)  => request(`/payment-desk/students/search${qs({ q, centerId })}`),
  studentSummary:  (id)           => request(`/payment-desk/students/${id}/summary`),
  addPayment:      (d)            => send('POST', '/payment-desk/payments', d),
  addStudent:      (fd)           => send('POST', '/payment-desk/students', fd),
  advanceSummary:  (p)            => request(`/payment-desk/advance${qs(p)}`),
  advanceHistory:  (centerId)     => request(`/payment-desk/advance/${centerId}/history`),
  addAdvance:      (fd)           => send('POST', '/payment-desk/advance', fd),
  payFromAdvance:  (d)            => send('POST', '/payment-desk/advance/pay', d),
  reverseAdvance:  (id, reason)   => send('POST', `/payment-desk/advance/entries/${id}/reverse`, { reason }),
  reviewPayments:  (d)            => send('POST', '/payment-desk/payments/review', d),
  settlementStudents: (p)         => request(`/payment-desk/settlement/students${qs(p)}`),
  createSettlement:(fd)           => send('POST', '/payment-desk/settlements', fd),
  settlement:      (id)           => request(`/payment-desk/settlements/${id}`),
  updateSettlement:(id, d)        => send('PATCH', `/payment-desk/settlements/${id}`, d),
  reverseSettlement:(id, reason)  => send('POST', `/payment-desk/settlements/${id}/reverse`, { reason }),
  editFeePayment:  (parentId, txId, d) => send('PATCH', `/payment-desk/payments/fee/${parentId}/${txId}`, d),
  editDocPayment:  (parentId, txId, d) => send('PATCH', `/payment-desk/payments/doc/${parentId}/${txId}`, d),
  editStudent:     (id, d)        => send('PATCH', `/payment-desk/students/${id}`, d),
  ledger:          (p)            => request(`/payment-desk/ledger${qs(p)}`),
  docStatus:       (p)            => request(`/payment-desk/doc-status${qs(p)}`),
  addedDocs: {
    list:       (id, category)    => request(`/payment-desk/students/${id}/added-docs?category=${category || ''}`),
    uploadFile: (id, docId, fd)   => send('POST', `/payment-desk/students/${id}/added-docs/${docId}/file`, fd),
    setVisible: (id, docId, visible) => send('PATCH', `/payment-desk/students/${id}/added-docs/${docId}/visibility`, { visible }),
    add:        (id, d)           => send('POST', `/payment-desk/students/${id}/added-docs`, d),
    update:     (id, docId, d)    => send('PATCH', `/payment-desk/students/${id}/added-docs/${docId}`, d),
    remove:     (id, docId)       => request(`/payment-desk/students/${id}/added-docs/${docId}`, { method: 'DELETE' }),
    addPayment: (id, docId, fd)   => send('POST', `/payment-desk/students/${id}/added-docs/${docId}/payments`, fd),
    removePayment: (id, docId, payId) => request(`/payment-desk/students/${id}/added-docs/${docId}/payments/${payId}`, { method: 'DELETE' }),
  },
  bankBook:        (p)            => request(`/payment-desk/bank-book${qs(p)}`),
  entries:         (p)            => request(`/payment-desk/entries${qs(p)}`),
  createEntry:     (d)            => send('POST', '/payment-desk/entries', d),
  updateEntry:     (id, d)        => send('PATCH', `/payment-desk/entries/${id}`, d),
  deleteEntry:     (id)           => request(`/payment-desk/entries/${id}`, { method: 'DELETE' }),
  billFetch:       (d)            => send('POST', '/payment-desk/university-bills/fetch', d),
  bills:           (p)            => request(`/payment-desk/university-bills${qs(p)}`),
  bill:            (id)           => request(`/payment-desk/university-bills/${id}`),
  createBill:      (d)            => send('POST', '/payment-desk/university-bills', d),
  updateBill:      (id, d)        => send('PUT', `/payment-desk/university-bills/${id}`, d),
  deleteBill:      (id)           => request(`/payment-desk/university-bills/${id}`, { method: 'DELETE' }),
  download:        downloadFile,
};
