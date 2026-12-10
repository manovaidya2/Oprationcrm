const Payment = require('../models/Payment');
const StudentDocument = require('../models/StudentDocument');

function normalizeUtr(value) {
  return String(value || '').trim().toUpperCase();
}

function sourceLabel(type) {
  return type === 'Document' ? 'Document Payment' : 'Fee Payment';
}

// the same UTR in any letter case (the models have an index with this collation)
const ANY_CASE = { locale: 'en', strength: 2 };

// Every payment (fee or document) carrying one of these UTRs: Map(UTR in capitals -> its payments).
// Two queries whatever the number of UTRs — a queue of 20 payments is checked at once, not one by one.
async function utrUseMap(utrRefs) {
  const wanted = [...new Set((utrRefs || []).map(normalizeUtr).filter(Boolean))];
  const map = new Map(wanted.map(u => [u, []]));
  if (!wanted.length) return map;

  const [payments, docs] = await Promise.all([
    Payment.find({ 'transactions.utrRef': { $in: wanted } }).collation(ANY_CASE)
      .select('student center transactions._id transactions.utrRef transactions.type transactions.amount transactions.paidAt transactions.verificationStatus')
      .populate('student', 'name courseName enrollmentNumber')
      .populate('center', 'name organisationName')
      .lean(),
    StudentDocument.find({ 'payments.utrRef': { $in: wanted } }).collation(ANY_CASE)
      .select('student center name status payments._id payments.utrRef payments.amount payments.paidAt payments.verified')
      .populate('student', 'name courseName enrollmentNumber')
      .populate('center', 'name organisationName')
      .lean(),
  ]);

  for (const payment of payments) {
    for (const tx of payment.transactions || []) {
      const list = map.get(normalizeUtr(tx.utrRef));
      if (!list) continue;
      list.push({
        source: sourceLabel(tx.type),
        studentId: payment.student?._id,
        studentName: payment.student?.name || 'Unknown student',
        centerName: payment.center?.name || payment.center?.organisationName || '',
        courseName: payment.student?.courseName || '',
        enrollmentNumber: payment.student?.enrollmentNumber || '',
        amount: tx.amount || 0,
        paidAt: tx.paidAt,
        status: tx.verificationStatus || '',
        paymentId: payment._id,
        transactionId: tx._id,
      });
    }
  }
  for (const doc of docs) {
    for (const pay of doc.payments || []) {
      const list = map.get(normalizeUtr(pay.utrRef));
      if (!list) continue;
      list.push({
        source: 'Document Payment',
        studentId: doc.student?._id,
        studentName: doc.student?.name || 'Unknown student',
        centerName: doc.center?.name || doc.center?.organisationName || '',
        courseName: doc.student?.courseName || '',
        enrollmentNumber: doc.student?.enrollmentNumber || '',
        documentId: doc._id,
        documentName: doc.name,
        amount: pay.amount || 0,
        paidAt: pay.paidAt,
        status: pay.verified ? 'verified' : doc.status || '',
        transactionId: pay._id,
      });
    }
  }
  return map;
}

// the other payments with this UTR: everything in the map but the payment itself
function othersWith(map, utrRef, exclude = {}) {
  const same = (a, b) => a && b && String(a) === String(b);
  return (map.get(normalizeUtr(utrRef)) || []).filter(m => {
    if (m.paymentId && same(m.paymentId, exclude.paymentId) && same(m.transactionId, exclude.txId)) return false;
    if (m.documentId && same(m.documentId, exclude.documentId) && same(m.transactionId, exclude.docPaymentId)) return false;
    return true;
  });
}

async function findDuplicateUtrMatches(utrRef, exclude = {}) {
  if (!normalizeUtr(utrRef)) return [];
  return othersWith(await utrUseMap([utrRef]), utrRef, exclude);
}

// Marks many payments at once: items = [{ target (a transaction / document payment), exclude }]
async function markDuplicateUtrs(items) {
  if (!items.length) return;
  const map = await utrUseMap(items.map(i => i.target.utrRef));
  for (const { target, exclude } of items) {
    const matches = othersWith(map, target.utrRef, exclude);
    target.duplicateUtrMatches = matches;
    target.utrDuplicate = matches.length > 0;
  }
}

async function enrichPaymentDuplicateUtrs(payment) {
  if (!payment) return null;
  const obj = typeof payment.toObject === 'function' ? payment.toObject() : { ...payment };
  // Only check duplicates for transactions still under review — verified/old ones don't need re-checking on every fetch
  const checkable = (obj.transactions || []).filter(tx => ['pending_counselor', 'pending_accountant', 'rejected'].includes(tx.verificationStatus) && tx.utrRef);
  await markDuplicateUtrs(checkable.map(tx => ({ target: tx, exclude: { paymentId: obj._id, txId: tx._id } })));
  return obj;
}

async function enrichDocumentDuplicateUtrs(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  await markDuplicateUtrs((obj.payments || []).map(pay => ({ target: pay, exclude: { documentId: obj._id, docPaymentId: pay._id } })));
  return obj;
}

module.exports = {
  findDuplicateUtrMatches,
  markDuplicateUtrs,
  enrichPaymentDuplicateUtrs,
  enrichDocumentDuplicateUtrs,
  normalizeUtr,
};
