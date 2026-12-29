// The topics and the guide's name the TF Panel fills (controllers/phdTf.controller.js), as the letters take them: only after
// the TF Panel confirmed them.
//  - Synopsis and thesis topic: ONE topic for both. It is on the synopsis letter, the RDC letter, the pre-thesis and thesis
//    certificates, the viva-voce letter and the notification
//  - Guide name:     the guide allotment, synopsis, RDC and viva-voce letters
//  - RP 1 and RP 2 topics: each research paper has its own. They are on no letter
const { phdWorkStage } = require('./phdWork');

const plainTopic = v => String(v || '').replace(/^["'“”‘’\s]+|["'“”‘’\s]+$/g, '');   // a letter puts its topic in quotes itself

// The topics as they are filled: { thesis, rp1, rp2 }. thesis is the one topic of the synopsis and the thesis; it is saved in
// topics.synopsis too. (Once the two were filled apart: where they differ, the thesis one counts.)
const PHD_TOPIC_KEYS = ['thesis', 'rp1', 'rp2'];
const phdTopicsOf = scholar => ({ thesis: scholar.topics?.thesis || scholar.topics?.synopsis || '', rp1: scholar.topics?.rp1 || '', rp2: scholar.topics?.rp2 || '' });

// { synopsis, thesis, guide }: '' for what is not filled, and for all of them while they are not confirmed. synopsis and thesis
// are the same topic
function phdConfirmed(scholar) {
  const on = !!scholar.topicsSaved?.confirmedAt;
  const topic = on ? plainTopic(phdTopicsOf(scholar).thesis) : '';
  return {
    synopsis: topic,
    thesis: topic,
    guide: on ? String(scholar.guideName || '').trim() : '',
  };
}

// The Research Work of this scholar is with the TF Panel: its topics are filled there, not by PhD Inventory
const phdWithTf = scholar => phdWorkStage(scholar.phdWork) === 'tf';

// Where the PhD Accountant's own corrections of them are kept. A newly confirmed value takes their place; a correction made
// after that stays above it.
const PHD_LETTER_EDITS = {
  thesis: ['synopsisEdits', 'rdcEdits', 'preThesisEdits', 'thesisEdits', 'vivaEdits', 'notificationEdits'].map(part => `entranceResult.${part}.topic`),
  guide: ['guideAllotment', 'synopsisEdits', 'rdcEdits', 'vivaEdits'].map(part => `entranceResult.${part}.supervisorName`),
};

module.exports = { plainTopic, PHD_TOPIC_KEYS, phdTopicsOf, phdConfirmed, phdWithTf, PHD_LETTER_EDITS };
