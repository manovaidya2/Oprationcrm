// The fixed lists of PhD Inventory: these stand in every PhD student's inventory from the start, PhD Inventory only
// ticks them. phase (deliverables): the phase of the admission they belong to (only a heading: a tick is not tied to the
// timeline's dates); the demands have no phases.
// The key is what is saved with a tick, so a name can be corrected here later; never reuse or change a key.
const { phdSchedule } = require('./phdSessions');
const { phdWorkPastCoordinator } = require('./phdWork');
const PHD_FIXED_ITEMS = {
  demands: [
    { key: 'guide',                        name: 'Guide' },
    { key: 'topics',                       name: 'Topics' },
    { key: 'synopsis',                     name: 'Synopsis' },
    { key: 'thesis',                       name: 'Thesis' },
    { key: 'plagiarism_report',            name: 'Plagiarism report' },
    { key: 'ai_report',                    name: 'AI report' },
    { key: 'research_paper_indian',        name: 'Research paper publication (Indian)' },
    { key: 'research_paper_international', name: 'Research paper publication (International)' },
    { key: 'orcid_id',                     name: 'Research ORCID ID' },
    { key: 'progress_report',              name: 'Research progress periodic report' },
    { key: 'seminar_certificate',          name: 'Seminar certificate' },
    { key: 'shodhganga',                   name: 'Shodhganga' },
  ],
  deliverables: [
    { key: 'entrance_exam_letter',    phase: 1, name: 'Entrance exam result' },
    { key: 'admission_offer_letter',  phase: 1, name: 'Admission offer letter' },
    { key: 'registration_letter',     phase: 2, name: 'PhD registration letter' },
    { key: 'course_work_marksheet',   phase: 2, name: 'Course work marksheet' },
    { key: 'course_work_certificate', phase: 2, name: 'Course work certificate' },
    { key: 'guide_allotment_letter',  phase: 3, name: 'Guide allotment letter' },
    { key: 'synopsis_letter',         phase: 3, name: 'Synopsis letter' },
    { key: 'rdc_letter',              phase: 3, name: 'RDC letter' },
    { key: 'pre_thesis_letter',       phase: 4, name: 'Pre-thesis letter' },
    { key: 'thesis_letter',           phase: 4, name: 'Thesis letter' },
    { key: 'viva_voce_letter',        phase: 4, name: 'Viva voce letter' },
    { key: 'notification',            phase: 4, name: 'Notification' },
  ],
};

// what is saved for a fixed item: by its key, or a line with the same name typed before the list was fixed
const savedOf = (saved, fixed) => saved.find(i => i.key === fixed.key) || saved.find(i => !i.key && i.name.toLowerCase() === fixed.name.toLowerCase());

// What the TF Panel did for a demand (phdWork.tf.works, utils/phdTfRequest.js): the final PDF, the link, the hard copy. locked: why
// PhD Inventory cannot change the tick itself.
function fromTf(scholar, id) {
  const w = (scholar.phdWork?.tf?.works || []).find(x => x.item === String(id));
  if (!w) return {};
  const locked = w.filledAt ? 'The TF Panel filled this. Only the TF Panel can change it.'
    : w.rwc?.sentAt || w.publisher?.sentAt ? 'The TF Panel is getting this made. It is ticked by itself when the TF Panel uploads it.' : '';
  return {
    ...(w.file?.fileUrl ? { file: w.file } : {}), ...(w.link ? { link: w.link } : {}),
    ...(w.printer?.sentAt ? { hardCopy: { sentAt: w.printer.sentAt, receivedAt: w.printer.receivedAt || null } } : {}),
    ...(locked ? { locked } : {}),
  };
}
// the ORCID iD is with the Research Work request: its demand is filled by it, nobody ticks it
const orcidOf = scholar => (phdWorkPastCoordinator(scholar.phdWork) ? scholar.phdWork.orcidId : '');

// A list as the pages get it: the fixed items first (their _id is their key), then the ones added for this student only
function phdItemList(scholar, list) {
  const saved = scholar[list] || [];
  const dates = list === 'deliverables' && phdSchedule(scholar.session);
  const scheduled = dates && {
    entrance_exam_letter: dates.entrance, admission_offer_letter: dates.offer, registration_letter: dates.registration,
    course_work_marksheet: dates.marksheet, course_work_certificate: dates.marksheet,
    guide_allotment_letter: dates.guideAllotment, synopsis_letter: dates.synopsis, rdc_letter: dates.rdcLetter,
    pre_thesis_letter: dates.preThesis, thesis_letter: dates.thesis, viva_voce_letter: dates.viva, notification: dates.notification,
  };
  const demands = list === 'demands', orcid = demands ? orcidOf(scholar) : '';
  const used = new Set();
  const fixed = PHD_FIXED_ITEMS[list].map(f => {
    const s = savedOf(saved, f);
    if (s) used.add(s);
    if (orcid && f.key === 'orcid_id') {
      return { _id: f.key, name: f.name, fixed: true, value: orcid, locked: 'It is filled with the ORCID iD of the Research Work.', done: true, doneAt: s?.done ? s.doneAt : scholar.phdWork.forwardedAt, ...(s?.done ? { doneBy: s.doneBy } : {}) };
    }
    return { _id: f.key, ...(scheduled?.[f.key] ? { scheduledDate: scheduled[f.key] } : {}), name: f.name, phase: f.phase, fixed: true, done: !!s?.done, ...(s?.done ? { doneAt: s.doneAt, doneBy: s.doneBy } : {}), ...(demands ? fromTf(scholar, f.key) : {}) };
  });
  const added = saved.filter(i => !used.has(i) && !i.key);
  return [...fixed, ...(demands ? added.map(i => ({ ...i, ...fromTf(scholar, i._id) })) : added)];
}
const phdItemLists = scholar => ({ demands: phdItemList(scholar, 'demands'), deliverables: phdItemList(scholar, 'deliverables') });

module.exports = { PHD_FIXED_ITEMS, savedOf, phdItemList, phdItemLists };
