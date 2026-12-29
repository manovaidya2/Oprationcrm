// Whose turn a PhD payment is. Every payment a centre enters comes to the PhD Coordinator first; the PhD Accountant can
// check it only after the coordinator sent it on:
//  - alone, from the coordinator's payment pages (payment.sentAt), or
//  - together with the admission / the Research Work request it was entered with, when that is sent on.
// A payment entered after that is marked withCoordinator until the coordinator sends it. One without any mark in an
// admission that is already sent on is with the accountant (also the payments entered before this rule).
const { PHD_TIMELINE_STATUSES } = require('./phdTimeline');
const { phdWorkStage, phdWorkPastCoordinator } = require('./phdWork');

// the admission (for a Research Work payment: its request too) is past the coordinator; money that came is counted after a cancel too
function phdPastCoordinator(payment, scholar) {
  if (scholar.status === 'Cancelled') return true;
  if (!PHD_TIMELINE_STATUSES.includes(scholar.status)) return false;
  return payment.purpose !== 'work' || phdWorkPastCoordinator(scholar.phdWork);
}
const phdWithAccountant = (payment, scholar) => !!payment.sentAt || (phdPastCoordinator(payment, scholar) && !payment.withCoordinator);

// 'accountant' | 'coordinator' (to be sent on) | 'centre' (its admission or its request is with the centre to correct)
function phdPaymentPlace(payment, scholar) {
  if (phdWithAccountant(payment, scholar)) return 'accountant';
  if (['Draft', 'Changes_Requested'].includes(scholar.status)) return 'centre';
  if (payment.purpose === 'work' && phdWorkStage(scholar.phdWork) === 'back') return 'centre';
  return 'coordinator';
}
// the select of a list that asks for the place of a payment
const PHD_PLACE_FIELDS = 'status phdWork.selected phdWork.status phdWork.orcidId payments.status payments.purpose payments.sentAt payments.withCoordinator';

// Why the PhD Accountant cannot send a Research Work request to the TF Panel now ('' = it can be sent): its payments
// that are with him must be checked, and at least one verified. A balance of the charge does not hold it.
function phdWorkTfProblem(scholar) {
  if (scholar.status === 'Cancelled') return 'This admission is cancelled';
  const stage = phdWorkStage(scholar.phdWork);
  if (stage === 'tf') return 'This Research Work is already sent to the TF Panel';
  if (stage !== 'forwarded') return 'The PhD Coordinator has not sent this Research Work request to you yet';
  if (!PHD_TIMELINE_STATUSES.includes(scholar.status)) return 'This admission is with the centre or the PhD Coordinator again. Send the Research Work when it comes back to you.';
  const payments = (scholar.payments || []).filter(p => p.purpose === 'work');
  if (payments.some(p => p.status === 'pending' && phdWithAccountant(p, scholar))) return 'Check the waiting Research Work payment first, then send it to the TF Panel';
  if (!payments.some(p => p.status === 'verified')) return 'No Research Work payment is verified yet';
  return '';
}

module.exports = { phdWorkTfProblem, phdPastCoordinator, phdWithAccountant, phdPaymentPlace, PHD_PLACE_FIELDS };
