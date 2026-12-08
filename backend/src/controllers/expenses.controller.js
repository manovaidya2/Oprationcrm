// Expenses page (Admin, Accountant): money paid out, entered by hand — the date, the expense head (from the heads the
// accountant makes on the page, not a list in the code), who was paid (optional), the amount, the bank (or cash) it
// went from, and a note. They are the Payment Desk's Expense entries (AccountEntry kind 'Expense'), so the Bank Book
// counts them too.
//   GET    /expenses/meta                       the bank accounts + the heads
//   GET    /expenses/heads   POST /expenses/heads { name }   PATCH /expenses/heads/:id { name }   DELETE /expenses/heads/:id
//   GET    /expenses?from=&to=&head=&accountId=&search=   (dates YYYY-MM-DD; none = this month)
//   POST   /expenses   PATCH /expenses/:id   DELETE /expenses/:id
const asyncHandler = require('express-async-handler');
const AccountEntry = require('../models/AccountEntry');
const PaymentAccount = require('../models/PaymentAccount');
const ExpenseHead = require('../models/ExpenseHead');
const { audit } = require('../utils/helpers');
const { fail, r2, num, isId, esc, parseYmd, parseRange, ist } = require('../utils/accountsUtil');

const MAX_ROWS = 10000;
const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
// no dates given: this month so far (India)
function rangeOf(q) {
  if (q.from || q.to) return { ...parseRange(q), from_: q.from || '', to_: q.to || '' };
  const today = istToday();
  const first = `${today.slice(0, 8)}01`;
  return { ...parseRange({ from: first, to: today }), from_: first, to_: today };
}

// ── Heads ────────────────────────────────────────────────
const headKey = name => String(name || '').replace(/\s+/g, ' ').trim().toLowerCase();
// every head: the ones made on the page, plus any name older expenses already use (they are added to the list once)
async function allHeads() {
  const used = await AccountEntry.aggregate([{ $match: { kind: 'Expense', head: { $nin: [null, ''] } } }, { $group: { _id: '$head', n: { $sum: 1 } } }]);
  const stored = await ExpenseHead.find({}).lean();
  const have = new Set(stored.map(h => h.key));
  for (const u of used) {
    if (!have.has(headKey(u._id))) {
      try { stored.push((await ExpenseHead.create({ name: u._id })).toObject()); } catch (e) { if (e.code !== 11000) throw e; }
      have.add(headKey(u._id));
    }
  }
  const count = new Map();
  used.forEach(u => count.set(headKey(u._id), (count.get(headKey(u._id)) || 0) + u.n));
  return stored.map(h => ({ _id: h._id, name: h.name, count: count.get(h.key) || 0 })).sort((a, b) => a.name.localeCompare(b.name));
}
exports.allHeads = allHeads;

async function cleanHeadName(raw) {
  const name = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!name) throw fail('Write the head name');
  if (name.length > 120) throw fail('The head name is too long (120 characters at most)');
  return name;
}

exports.heads = asyncHandler(async (_req, res) => res.json(await allHeads()));

exports.addHead = asyncHandler(async (req, res) => {
  const name = await cleanHeadName(req.body?.name);
  if (await ExpenseHead.exists({ key: headKey(name) })) throw fail(`"${name}" is already a head`, 409);
  const h = await ExpenseHead.create({ name, createdBy: req.user._id });
  await audit('expense_head_added', 'ExpenseHead', h._id, req.user, { name }, `Expense head added: ${name}`);
  res.status(201).json({ _id: h._id, name: h.name, count: 0 });
});

// rename: the expenses under the old name move to the new name
exports.renameHead = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw fail('Head not found', 404);
  const h = await ExpenseHead.findById(req.params.id);
  if (!h) throw fail('Head not found', 404);
  const name = await cleanHeadName(req.body?.name);
  if (name === h.name) return res.json({ _id: h._id, name: h.name });
  if (headKey(name) !== h.key && await ExpenseHead.exists({ key: headKey(name) })) throw fail(`"${name}" is already a head`, 409);
  const old = h.name;
  h.name = name; await h.save();
  const moved = await AccountEntry.updateMany({ kind: 'Expense', head: old }, { $set: { head: name } });
  await audit('expense_head_renamed', 'ExpenseHead', h._id, req.user, { from: old, to: name, expenses: moved.modifiedCount }, `Expense head renamed: ${old} → ${name} (${moved.modifiedCount} expenses)`);
  res.json({ _id: h._id, name: h.name, moved: moved.modifiedCount });
});

// delete: only a head no expense uses
exports.removeHead = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw fail('Head not found', 404);
  const h = await ExpenseHead.findById(req.params.id).lean();
  if (!h) throw fail('Head not found', 404);
  const used = await AccountEntry.countDocuments({ kind: 'Expense', head: h.name });
  if (used) throw fail(`${used} expense${used === 1 ? ' uses' : 's use'} "${h.name}" — change them first, or rename the head`);
  await ExpenseHead.deleteOne({ _id: h._id });
  await audit('expense_head_deleted', 'ExpenseHead', h._id, req.user, { name: h.name }, `Expense head deleted: ${h.name}`);
  res.status(204).end();
});

// ── Expenses ─────────────────────────────────────────────
async function clean(b) {
  const date = parseYmd(b.date, 'Date');
  // one of the heads made on the page
  const found = String(b.head || '').trim() ? await ExpenseHead.findOne({ key: headKey(b.head) }).lean() : null;
  if (!found) throw fail(String(b.head || '').trim() ? 'This head is not in the list — add it first' : 'Choose the expense head');
  const head = found.name;
  const paidTo = String(b.paidTo || '').trim();
  if (paidTo.length > 200) throw fail('"Paid to" is too long (200 characters at most)');
  const amount = r2(num(b.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw fail('Enter the amount spent (more than zero)');
  const mode = b.accountId === 'cash' || b.mode === 'Cash' ? 'Cash' : 'Bank';
  let account;
  if (mode === 'Bank') {
    if (!isId(b.accountId)) throw fail('Choose the bank it was paid from');
    if (!(await PaymentAccount.exists({ _id: b.accountId }))) throw fail('Bank account not found', 404);
    account = b.accountId;
  }
  const note = String(b.note || '').trim();
  if (note.length > 500) throw fail('The note is too long (500 characters at most)');
  return { kind: 'Expense', date, head, paidTo, amount, mode, account, note };
}

const shape = e => ({
  _id: e._id, day: ist(e.date), date: e.date, head: e.head || '', paidTo: e.paidTo || '', amount: e.amount || 0,
  mode: e.mode || 'Bank', accountId: e.account?._id || e.account || null, accountLabel: e.mode === 'Cash' ? 'Cash' : (e.account?.label || ''),
  note: e.note || '', createdBy: e.createdBy?.name || '', createdAt: e.createdAt, updatedBy: e.updatedBy?.name || '', updatedAt: e.updatedAt,
});

exports.meta = asyncHandler(async (_req, res) => {
  const accounts = await PaymentAccount.find({}).select('label mode bankName accountNumber upiId isActive').sort({ isActive: -1, label: 1 }).lean();
  res.json({
    heads: await allHeads(),
    accounts: accounts.map(a => ({ _id: a._id, label: a.label, mode: a.mode, detail: a.mode === 'UPI' ? (a.upiId || '') : [a.bankName, a.accountNumber ? `••${String(a.accountNumber).slice(-4)}` : ''].filter(Boolean).join(' · '), isActive: a.isActive !== false })),
  });
});

exports.list = asyncHandler(async (req, res) => {
  const q = req.query;
  const { from, toExcl, from_, to_ } = rangeOf(q);
  const filter = { kind: 'Expense', date: { $gte: from, $lt: toExcl } };
  if (q.head) filter.head = String(q.head);
  if (q.accountId === 'cash') filter.mode = 'Cash';
  else if (isId(q.accountId)) filter.account = q.accountId;
  const s = String(q.search || '').trim();
  if (s) { const rx = new RegExp(esc(s), 'i'); filter.$or = [{ paidTo: rx }, { note: rx }, { head: rx }]; }

  const total = await AccountEntry.countDocuments(filter);
  if (total > MAX_ROWS) throw fail(`${total} expenses in these dates — choose a shorter range (at most ${MAX_ROWS})`);
  const list = await AccountEntry.find(filter).populate('account', 'label').populate('createdBy', 'name').populate('updatedBy', 'name')
    .sort({ date: -1, createdAt: -1 }).lean();
  const rows = list.map(shape);

  const sumBy = key => Object.values(rows.reduce((m, r) => {
    const k = key(r);
    m[k] = m[k] || { name: k, amount: 0, count: 0 };
    m[k].amount = r2(m[k].amount + r.amount); m[k].count += 1;
    return m;
  }, {})).sort((a, b) => b.amount - a.amount);
  res.json({
    rows,
    from: from_, to: to_,
    totals: { amount: r2(rows.reduce((t, r) => t + r.amount, 0)), count: rows.length },
    byHead: sumBy(r => r.head),
    byAccount: sumBy(r => r.accountLabel || '—'),
    byDay: sumBy(r => r.day).sort((a, b) => (a.name < b.name ? 1 : -1)),
  });
});

exports.create = asyncHandler(async (req, res) => {
  const data = await clean(req.body);
  const e = await AccountEntry.create({ ...data, createdBy: req.user._id });
  await audit('expense_added', 'AccountEntry', e._id, req.user, { head: data.head, paidTo: data.paidTo, amount: data.amount, mode: data.mode },
    `Expense ₹${data.amount} — ${data.head} — ${data.paidTo} (${ist(data.date)})`);
  const saved = await AccountEntry.findById(e._id).populate('account', 'label').populate('createdBy', 'name').lean();
  res.status(201).json(shape(saved));
});

exports.update = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw fail('Expense not found', 404);
  const e = await AccountEntry.findOne({ _id: req.params.id, kind: 'Expense' });
  if (!e) throw fail('Expense not found', 404);
  const data = await clean(req.body);
  const before = { date: ist(e.date), head: e.head, paidTo: e.paidTo, amount: e.amount, mode: e.mode, account: String(e.account || '') };
  Object.assign(e, data, { updatedBy: req.user._id });
  if (data.mode === 'Cash') e.account = undefined;
  await e.save();
  await audit('expense_edited', 'AccountEntry', e._id, req.user, { before, after: { ...data, date: ist(data.date) } },
    `Expense edited: ₹${before.amount} → ₹${data.amount} — ${data.head} — ${data.paidTo}`);
  const saved = await AccountEntry.findById(e._id).populate('account', 'label').populate('createdBy', 'name').populate('updatedBy', 'name').lean();
  res.json(shape(saved));
});

exports.remove = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw fail('Expense not found', 404);
  const e = await AccountEntry.findOne({ _id: req.params.id, kind: 'Expense' }).lean();
  if (!e) throw fail('Expense not found', 404);
  await AccountEntry.deleteOne({ _id: e._id });
  await audit('expense_deleted', 'AccountEntry', e._id, req.user, e, `Expense deleted: ₹${e.amount} — ${e.head || ''} — ${e.paidTo || ''} (${ist(e.date)})`);
  res.status(204).end();
});
