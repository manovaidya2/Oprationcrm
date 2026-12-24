// PhD Work: one optional add-on to a PhD admission, with ONE fee for the whole of it. The centre ticks what it wants
// from this list; "Other" carries a name the centre types. The same list is in frontend/src/lib/phd.js — keep both alike.
const PHD_WORK_ITEMS = [
  { key: 'guide',                         label: 'Guide' },
  { key: 'topic',                         label: 'Topic' },
  { key: 'synopsis',                      label: 'Synopsis' },
  { key: 'thesis',                        label: 'Thesis' },
  { key: 'plagiarism_report',             label: 'Plagiarism report' },
  { key: 'ai_report',                     label: 'AI report' },
  { key: 'research_papers',               label: '2 Research paper publications (1 national and 1 international)' },
  { key: 'orcid',                         label: 'Research ORCID iD' },
  { key: 'progress_report',               label: 'Research progress periodic report' },
  { key: 'seminar_certificate',           label: 'Seminar certificate' },
  { key: 'shodhganga',                    label: 'Shodhganga' },
  { key: 'other',                         label: 'Other' },
];
const KEYS = PHD_WORK_ITEMS.map(i => i.key);

const bad = message => Object.assign(new Error(message), { status: 400 });

// What the centre sent -> what is stored. `strict`: the admission is being submitted (or the work applied for), so it
// must be complete; a draft may be half filled.
function cleanPhdWork(input, { strict = false } = {}) {
  const src = input && typeof input === 'object' ? input : {};
  if (!src.selected) return { selected: false, items: [], otherName: '', fee: 0 };
  const items = KEYS.filter(k => Array.isArray(src.items) && src.items.includes(k));   // known keys only, in list order
  const otherName = items.includes('other') ? String(src.otherName || '').trim().slice(0, 120) : '';
  const fee = Number(src.fee);
  const cleanFee = Number.isFinite(fee) && fee > 0 ? Math.round(fee) : 0;
  if (strict) {
    if (!items.length) throw bad('PhD Work: tick at least one work');
    if (items.includes('other') && !otherName) throw bad('PhD Work: write the name of the other work');
    if (!cleanFee) throw bad('PhD Work: enter its fee');
  }
  return { selected: true, items, otherName, fee: cleanFee };
}

// "Guide, Topic, Other: Viva preparation"
function phdWorkText(work) {
  if (!work?.selected) return '';
  return (work.items || []).map(k => {
    if (k === 'other') return `Other: ${work.otherName || ''}`.trim();
    return PHD_WORK_ITEMS.find(i => i.key === k)?.label || k;
  }).join(', ');
}

// The admission fee against the payments entered (a rejected payment counts for nothing).
// PhD Work is apart from it: its fee is NOT in the total, its payment and its timeline come separately.
// phdWorkFee is only what the centre asked, to show.
function phdFees(scholar) {
  const admissionFee = Number(scholar?.admissionFee) || 0;
  const phdWorkFee = scholar?.phdWork?.selected ? Number(scholar.phdWork.fee) || 0 : 0;
  let verified = 0, pending = 0;
  for (const p of scholar?.payments || []) {
    if (p.status === 'verified') verified += Number(p.amount) || 0;
    else if (p.status !== 'rejected') pending += Number(p.amount) || 0;
  }
  const total = admissionFee;
  return { admissionFee, phdWorkFee, total, verified, pending, paid: verified + pending, due: Math.max(0, total - verified - pending) };
}

module.exports = { PHD_WORK_ITEMS, cleanPhdWork, phdWorkText, phdFees };
