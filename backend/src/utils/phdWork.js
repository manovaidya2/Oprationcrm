// Research Work: one optional add-on to a PhD admission, with ONE fee for the whole of it. The centre only applies for
// it (no list to tick): what is needed from the scholar is the PhD team's own list, the demands (utils/phdItems.js).
// In the code and in the data it keeps its first name, phdWork. Requests made while the centre still ticked works may
// hold those ticks in the data (phdWork.items / otherName); they are not shown or asked for any more.
const bad = message => Object.assign(new Error(message), { status: 400 });

// An ORCID iD: 16 characters in four groups, 0000-0002-1825-0097 (the last one may be X). It may be pasted as a link.
// '' when nothing is typed; null when what is typed is not an ORCID iD.
function cleanOrcid(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const chars = raw.replace(/^https?:\/\/(www\.)?orcid\.org\//i, '').replace(/[\s-]/g, '').toUpperCase();
  return /^\d{15}[\dX]$/.test(chars) ? chars.match(/.{4}/g).join('-') : null;
}

// What the centre sent -> what is stored. Only the fee is needed; the centre may leave the ORCID iD empty (the PhD
// Coordinator fills it before the request is sent on) and the document too, which the controller saves. `strict`: the admission is being submitted (or the work applied for), so it
// must be complete; a draft may be half filled.
function cleanPhdWork(input, { strict = false } = {}) {
  const src = input && typeof input === 'object' ? input : {};
  if (!src.selected) return { selected: false, fee: 0, orcidId: '' };
  const fee = Number(src.fee);
  const cleanFee = Number.isFinite(fee) && fee > 0 ? Math.round(fee) : 0;
  if (strict && !cleanFee) throw bad('Research Work: enter its charge');
  const orcid = cleanOrcid(src.orcidId);
  if (strict && orcid === null) throw bad('Research Work: the ORCID iD has 16 digits, like 0000-0002-1825-0097');
  // a draft keeps what was typed, to be corrected before it is submitted
  return { selected: true, fee: cleanFee, orcidId: orcid === null ? String(src.orcidId).trim().slice(0, 40) : orcid };
}

// Where a Research Work request is: 'check' (with the PhD Coordinator), 'back' (sent back to the centre to correct),
// 'forwarded' (the coordinator sent it on to the PhD Accountant), 'tf' (the accountant verified its payment and sent it to
// the TF Panel); '' when Research Work is not applied for.
// A request cannot be with the PhD Accountant without an ORCID iD: one that was sent on before that rule is with the
// coordinator again ('check') until he fills the iD and sends it.
const SENT_ON = ['With_Accountant', 'Accepted'];
const NO_ORCID = { $in: ['', null] };   // (null: also a request saved before the field was there)
const phdWorkCameBack = work => !!work?.selected && SENT_ON.includes(work.status) && !work.orcidId;
function phdWorkStage(work) {
  if (!work?.selected) return '';
  if (work.status === 'Changes_Requested') return 'back';
  if (!SENT_ON.includes(work.status) || !work.orcidId) return 'check';
  return work.tf?.sentAt ? 'tf' : 'forwarded';
}
const phdWorkPastCoordinator = work => ['forwarded', 'tf'].includes(phdWorkStage(work));
// the same as filters for the lists and the badges (forwarded: also the ones that are with the TF Panel by now)
const PHD_WORK_FORWARDED = { 'phdWork.selected': true, 'phdWork.status': { $in: SENT_ON }, 'phdWork.orcidId': { $nin: ['', null] } };
const PHD_WORK_WITH_TF = { ...PHD_WORK_FORWARDED, 'phdWork.tf.sentAt': { $ne: null } };
const PHD_WORK_TO_CHECK = { 'phdWork.selected': true, $or: [
  { 'phdWork.status': { $nin: ['Changes_Requested', ...SENT_ON] } },
  { 'phdWork.status': { $in: SENT_ON }, 'phdWork.orcidId': NO_ORCID },
] };

// The admission fee against the payments entered for it (a rejected payment counts for nothing).
// Research Work is apart from it: its charge is NOT in the total, and a payment entered for it (purpose 'work') is
// counted only under `work`, against that charge. phdWorkFee is the charge the centre wrote.
// A list that reads payments with a short select must take payments.purpose too, or the two would be mixed.
function phdFees(scholar) {
  const admissionFee = Number(scholar?.admissionFee) || 0;
  const phdWorkFee = scholar?.phdWork?.selected ? Number(scholar.phdWork.fee) || 0 : 0;
  const sums = { admission: { verified: 0, pending: 0 }, work: { verified: 0, pending: 0 } };
  for (const p of scholar?.payments || []) {
    const side = sums[p.purpose === 'work' ? 'work' : 'admission'];
    if (p.status === 'verified') side.verified += Number(p.amount) || 0;
    else if (p.status !== 'rejected') side.pending += Number(p.amount) || 0;
  }
  const { verified, pending } = sums.admission;
  const total = admissionFee;
  const work = { charge: phdWorkFee, ...sums.work, paid: sums.work.verified + sums.work.pending, due: Math.max(0, phdWorkFee - sums.work.verified - sums.work.pending) };
  return { admissionFee, phdWorkFee, total, verified, pending, paid: verified + pending, due: Math.max(0, total - verified - pending), work };
}

module.exports = { cleanPhdWork, phdFees, phdWorkStage, phdWorkCameBack, phdWorkPastCoordinator, PHD_WORK_FORWARDED, PHD_WORK_WITH_TF, PHD_WORK_TO_CHECK };
