// Admin does the work of a PhD login: it opens that login's panel and everything there is as that login has it.
// Which login is kept for this tab only; every request of the PhD flow says it to the server (X-Phd-As), which takes it from
// an Admin alone (backend middleware/auth.js). The record of what is done keeps the Admin's own name.
const KEY = 'crm_phd_as';
export const PHD_AS_ROLES = ['PhdCoordinator', 'PhdAccountant', 'PhdInventory', 'PhdTf', 'PhdResearchCoordinator'];   // (PhD Dispatch has an empty panel)

export function phdAs() {
  try { const role = sessionStorage.getItem(KEY); return PHD_AS_ROLES.includes(role) ? role : ''; } catch { return ''; }
}
export function setPhdAs(role) {
  try { if (PHD_AS_ROLES.includes(role)) sessionStorage.setItem(KEY, role); else sessionStorage.removeItem(KEY); } catch { /* no storage: it stays off */ }
}
// the header for a request to this path of the API ('/phd/…'); nothing for the rest of the CRM
export const phdAsHeader = path => (phdAs() && /^\/phd(\/|\?|$)/.test(path) ? { 'X-Phd-As': phdAs() } : {});
