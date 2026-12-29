// What a centre may see of the PhD team's work. The centre knows the PhD Coordinator; after that it only sees that the
// admission is being verified and processed, not that it is with the PhD Accountant or with the university.
// The names of the steps on the centre's pages are in frontend/src/lib/phd.js (PHD_STEPS, phdCentreStatus).
const CENTRE_SIDE = ['Center', 'Counselor', 'AdmissionMarker'];   // the logins that open a centre's panel

// the notes and messages the system writes, in the centre's words
function centreText(text) {
  return String(text || '')
    .replace(/ and sent to the PhD Accountant/g, ' and sent for verification')
    .replace(/ and sent to the university/g, '')
    .replace(/\bthe PhD Accountant\b/g, 'the PhD team')
    .replace(/\bPhD Accountant\b/g, 'PhD team');
}

// where the Research Work request is, for a centre: it is not told that the request went on to the TF Panel
function centreWork(work, stage) {
  if (!work) return { phdWork: work, workStage: stage };
  const { tf: _tf, ...rest } = work;
  return { phdWork: rest, workStage: stage === 'tf' ? 'forwarded' : stage };
}

// a scholar as the pages get it (controllers/phd.controller.js view) -> as a centre gets it
function forCentre(obj, user) {
  if (!CENTRE_SIDE.includes(user?.role)) return obj;
  // the letter reaches the centre when the PhD team sends it; the topics and the guide are the TF Panel's work; Shodhganga and the
  // periodic report are asked for by the PhD Coordinator, with their own money; so are the deliverables the coordinator asked the accountant for
  const { reportRequests: _reports, itemRequests: _asked, coordinatorRequests: _requests, accountantCheck: _check, entranceResult: _result, topics: _topics, guideName: _guide, topicsSaved: _saved, ...rest } = obj;
  return {
    ...rest,
    ...centreWork(obj.phdWork, obj.workStage),
    cancelReason: centreText(obj.cancelReason),
    ...(obj.demands ? { demands: obj.demands.map(({ doneBy: _by, file: _file, link: _link, hardCopy: _copy, locked: _locked, value: _value, ...item }) => item) } : {}),
    payments: (obj.payments || []).map(({ verifiedBy: _by, place: _place, withCoordinator: _with, sentAt: _sent, sentBy: _sentBy, ...p }) => p),
    // its page shows no history; what the PhD team did does not even reach it (it sees the reason, the payment, the timeline in their place on the page)
    statusHistory: (obj.statusHistory || []).filter(h => CENTRE_SIDE.includes(h.role)),
  };
}

module.exports = { centreText, centreWork, forCentre };
