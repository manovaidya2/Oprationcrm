// The fixed lists of PhD Inventory: these stand in every PhD student's inventory from the start, the PhD Coordinator only
// ticks them. phase: the phase of the admission they belong to (only a heading: a tick is not tied to the timeline's dates).
// The key is what is saved with a tick, so a name can be corrected here later; never reuse or change a key.
const PHD_FIXED_ITEMS = {
  demands: [],   // the list is still to come from the office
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

// A list as the pages get it: the fixed items first (their _id is their key), then the ones added for this student only
function phdItemList(scholar, list) {
  const saved = scholar[list] || [];
  const used = new Set();
  const fixed = PHD_FIXED_ITEMS[list].map(f => {
    const s = savedOf(saved, f);
    if (s) used.add(s);
    return { _id: f.key, name: f.name, phase: f.phase, fixed: true, done: !!s?.done, ...(s?.done ? { doneAt: s.doneAt, doneBy: s.doneBy } : {}) };
  });
  return [...fixed, ...saved.filter(i => !used.has(i) && !i.key)];
}
const phdItemLists = scholar => ({ demands: phdItemList(scholar, 'demands'), deliverables: phdItemList(scholar, 'deliverables') });

module.exports = { PHD_FIXED_ITEMS, savedOf, phdItemList, phdItemLists };
