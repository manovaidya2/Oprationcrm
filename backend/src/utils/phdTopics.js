// The topics and the guide's name the TF Panel fills (controllers/phdTf.controller.js), as the letters take them: only after
// the TF Panel confirmed them.
//  - Synopsis topic: the synopsis letter and the RDC letter
//  - Thesis topic:   the pre-thesis and thesis certificates, the viva-voce letter and the notification
//  - Guide name:     the guide allotment, synopsis, RDC and viva-voce letters
//  - RP 1 and RP 2 topics are on no letter
const { phdWorkStage } = require('./phdWork');

const plainTopic = v => String(v || '').replace(/^["'“”‘’\s]+|["'“”‘’\s]+$/g, '');   // a letter puts its topic in quotes itself

// { synopsis, thesis, guide }: '' for what is not filled, and for all of them while they are not confirmed
function phdConfirmed(scholar) {
  const on = !!scholar.topicsSaved?.confirmedAt;
  return {
    synopsis: on ? plainTopic(scholar.topics?.synopsis) : '',
    thesis: on ? plainTopic(scholar.topics?.thesis) : '',
    guide: on ? String(scholar.guideName || '').trim() : '',
  };
}

// The Research Work of this scholar is with the TF Panel: its topics are filled there, not by PhD Inventory
const phdWithTf = scholar => phdWorkStage(scholar.phdWork) === 'tf';

// Where the PhD Accountant's own corrections of them are kept. A newly confirmed value takes their place; a correction made
// after that stays above it.
const PHD_LETTER_EDITS = {
  synopsis: ['entranceResult.synopsisEdits.topic', 'entranceResult.rdcEdits.topic'],
  thesis: ['preThesisEdits', 'thesisEdits', 'vivaEdits', 'notificationEdits'].map(part => `entranceResult.${part}.topic`),
  guide: ['guideAllotment', 'synopsisEdits', 'rdcEdits', 'vivaEdits'].map(part => `entranceResult.${part}.supervisorName`),
};

module.exports = { plainTopic, phdConfirmed, phdWithTf, PHD_LETTER_EDITS };
