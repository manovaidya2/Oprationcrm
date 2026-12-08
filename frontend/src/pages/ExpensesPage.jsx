import { useState, useEffect, useCallback } from 'react';
import { Loader2, Plus, Pencil, Trash2, Search, FileSpreadsheet, Tags, Landmark, Banknote, ReceiptText, Wallet, Check, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { expenseApi } from '@/lib/api';
import { downloadExpensesExcel } from '@/lib/expensesExcel';
import { cn } from '@/lib/utils';

// Expenses (Admin, Accountant): money paid out, kept like a sheet — date, expense head (heads made here by the
// accountant), who was paid, amount, the bank (or cash) it went from, note. This month by default; any dates; totals;
// Excel. "Add expense" above the sheet opens the form; "Manage heads" adds / renames / deletes heads.
const fmt = n => `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const todayIst = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const monthStart = ymd => `${ymd.slice(0, 8)}01`;
const lastMonth = () => {
  const t = todayIst(); const d = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, 1));
  const end = new Date(d.getTime() - 864e5).toISOString().slice(0, 10);
  return { from: monthStart(end), to: end };
};
const nice = ymd => (ymd ? new Date(`${ymd}T00:00:00+05:30`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const field = 'h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-200';
const EMPTY = () => ({ date: todayIst(), head: '', paidTo: '', amount: '', accountId: '', note: '' });

// ── a head written on the spot (in the form, and in Manage heads) ──
function NewHeadInline({ onAdded, autoFocus }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try { const h = await expenseApi.addHead(name); toast.success(`Head added: ${h.name}`); setName(''); onAdded(h); }
    catch (e) { toast.error(e.message || 'Could not add the head'); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex gap-2">
      <Input value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
        placeholder="New head, e.g. Office rent" maxLength={120} autoFocus={autoFocus} className="h-9"/>
      <Button type="button" variant="outline" className="h-9 shrink-0 gap-1" onClick={add} disabled={busy || !name.trim()}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin"/> : <Plus className="h-4 w-4"/>}Add head
      </Button>
    </div>
  );
}

// ── add / edit an expense ──
function ExpenseForm({ editing, value, onChange, accounts, heads, onHeadAdded, busy, onSave, onClose }) {
  const set = (k, v) => onChange({ ...value, [k]: v });
  const [newHead, setNewHead] = useState(heads.length === 0);
  return (
    <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit expense' : 'Add expense'}</DialogTitle>
          <DialogDescription>Details of the money paid out.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); onSave(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="ex-date">Date</Label>
            <Input id="ex-date" type="date" max={todayIst()} value={value.date} onChange={e => set('date', e.target.value)}/>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ex-amount">Amount (₹)</Label>
            <Input id="ex-amount" type="number" min="0" step="0.01" inputMode="decimal" value={value.amount} onChange={e => set('amount', e.target.value)} placeholder="0" className="text-right tabular-nums"/>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="ex-head">Expense head</Label>
              {heads.length > 0 && (
                <button type="button" className="text-xs font-semibold text-indigo-700 hover:underline" onClick={() => setNewHead(v => !v)}>{newHead ? 'Choose from the list' : '+ New head'}</button>
              )}
            </div>
            {newHead ? (
              <NewHeadInline autoFocus onAdded={h => { onHeadAdded(h); set('head', h.name); setNewHead(false); }}/>
            ) : (
              <select id="ex-head" value={value.head} onChange={e => set('head', e.target.value)} className={cn(field, 'w-full')}>
                <option value="">Choose the head…</option>
                {heads.map(h => <option key={h._id} value={h.name}>{h.name}</option>)}
              </select>
            )}
            {heads.length === 0 && <p className="text-xs text-slate-500">No heads yet — add your first one (Salary, Office rent…).</p>}
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ex-paidto">Paid to <span className="font-normal text-slate-400">(optional)</span></Label>
            <Input id="ex-paidto" value={value.paidTo} onChange={e => set('paidTo', e.target.value)} placeholder="Who was paid / where" maxLength={200}/>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ex-bank">Paid from</Label>
            <select id="ex-bank" value={value.accountId} onChange={e => set('accountId', e.target.value)} className={cn(field, 'w-full')}>
              <option value="">Choose the bank…</option>
              {accounts.map(a => <option key={a._id} value={a._id}>{a.label}{a.detail ? ` (${a.detail})` : ''}{a.isActive ? '' : ' — inactive'}</option>)}
              <option value="cash">Cash</option>
            </select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ex-note">Note <span className="font-normal text-slate-400">(optional)</span></Label>
            <textarea id="ex-note" rows={2} maxLength={500} value={value.note} onChange={e => set('note', e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200"/>
          </div>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/> : <Check className="mr-1.5 h-4 w-4"/>}{editing ? 'Save changes' : 'Add expense'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── manage heads: add / rename / delete ──
function HeadsDialog({ heads, onChanged, onClose }) {
  const [editId, setEditId] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  const rename = async h => {
    setBusy(h._id);
    try { const r = await expenseApi.renameHead(h._id, name); toast.success(`Renamed to ${r.name}${r.moved ? ` — ${r.moved} expense${r.moved === 1 ? '' : 's'} moved` : ''}`); setEditId(''); onChanged(); }
    catch (e) { toast.error(e.message || 'Could not rename'); }
    finally { setBusy(''); }
  };
  const remove = async h => {
    setBusy(h._id);
    try { await expenseApi.removeHead(h._id); toast.success(`Head deleted: ${h.name}`); onChanged(); }
    catch (e) { toast.error(e.message || 'Could not delete'); }
    finally { setBusy(''); }
  };
  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Expense heads</DialogTitle>
          <DialogDescription>Your own list. Renaming a head moves its expenses to the new name; a head in use cannot be deleted.</DialogDescription>
        </DialogHeader>
        <NewHeadInline onAdded={() => onChanged()}/>
        <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">
          {heads.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-500">No heads yet.</li>}
          {heads.map(h => (
            <li key={h._id} className="flex items-center gap-2 px-3 py-2">
              {editId === String(h._id) ? (
                <>
                  <Input value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') rename(h); if (e.key === 'Escape') setEditId(''); }} autoFocus className="h-8"/>
                  <Button size="sm" className="h-8 w-8 p-0" onClick={() => rename(h)} disabled={busy === h._id || !name.trim()} aria-label="Save"><Check className="h-4 w-4"/></Button>
                  <Button size="sm" variant="outline" className="h-8 w-8 p-0" onClick={() => setEditId('')} aria-label="Cancel"><X className="h-4 w-4"/></Button>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{h.name}</span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 text-xs tabular-nums text-slate-600">{h.count} expense{h.count === 1 ? '' : 's'}</span>
                  <Button size="sm" variant="ghost" className="h-8 w-8 p-0" title="Rename" aria-label={`Rename ${h.name}`} onClick={() => { setEditId(String(h._id)); setName(h.name); }}><Pencil className="h-3.5 w-3.5"/></Button>
                  <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-red-600 hover:bg-red-50 disabled:opacity-30" title={h.count ? 'In use — cannot delete' : 'Delete'} aria-label={`Delete ${h.name}`}
                    onClick={() => remove(h)} disabled={!!h.count || busy === h._id}><Trash2 className="h-3.5 w-3.5"/></Button>
                </>
              )}
            </li>
          ))}
        </ul>
        <DialogFooter><Button variant="outline" onClick={onClose}>Done</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ icon, label, value, sub, tone }) {
  return (
    <div className={cn('rounded-xl border bg-white px-4 py-3', tone === 'red' ? 'border-red-200' : 'border-slate-200')}>
      <div className={cn('flex items-center gap-1.5 text-xs font-medium', tone === 'red' ? 'text-red-700' : 'text-slate-500')}>{icon}{label}</div>
      <div className={cn('mt-1 text-xl font-bold tabular-nums', tone === 'red' ? 'text-red-700' : 'text-slate-900')}>{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export default function ExpensesPage() {
  const [accounts, setAccounts] = useState([]);
  const [heads, setHeads] = useState([]);
  const [from, setFrom] = useState(() => monthStart(todayIst()));
  const [to, setTo] = useState(todayIst);
  const [head, setHead] = useState('');
  const [accountId, setAccountId] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [result, setResult] = useState(null);   // { key: the filters it is for, data }
  const [tick, setTick] = useState(0);          // bump to load again (after add / edit / delete)
  const [form, setForm] = useState(null);       // { id?, value } — the add / edit form when open
  const [lastBank, setLastBank] = useState('');
  const [saving, setSaving] = useState(false);
  const [headsOpen, setHeadsOpen] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [excelBusy, setExcelBusy] = useState(false);

  const loadHeads = useCallback(() => expenseApi.heads().then(setHeads).catch(() => {}), []);
  useEffect(() => {
    expenseApi.meta().then(m => { setAccounts(m.accounts || []); setHeads(m.heads || []); }).catch(e => toast.error(e.message || 'Could not load the banks'));
  }, []);
  const filterKey = JSON.stringify([from, to, head, accountId, search]);
  useEffect(() => {
    let gone = false;
    expenseApi.list({ from, to, head, accountId, search })
      .then(d => { if (!gone) setResult({ key: JSON.stringify([from, to, head, accountId, search]), data: d }); })
      .catch(e => { if (!gone) toast.error(e.message || 'Could not load the expenses'); });
    return () => { gone = true; };
  }, [from, to, head, accountId, search, tick]);
  const load = useCallback(() => setTick(t => t + 1), []);
  const data = result?.data || null;
  const loading = !result || result.key !== filterKey;

  const openAdd = () => setForm({ value: { ...EMPTY(), accountId: lastBank } });
  const openEdit = r => setForm({ id: String(r._id), value: { date: r.day, head: r.head, paidTo: r.paidTo, amount: String(r.amount), accountId: r.mode === 'Cash' ? 'cash' : String(r.accountId || ''), note: r.note } });
  const save = async () => {
    const v = form.value;
    setSaving(true);
    try {
      const body = { ...v, amount: v.amount === '' ? '' : Number(v.amount) };
      const saved = form.id ? await expenseApi.update(form.id, body) : await expenseApi.create(body);
      toast.success(form.id ? 'Expense updated' : `${fmt(saved.amount)} added — ${saved.head}`);
      if (!form.id) setLastBank(v.accountId);
      setForm(null); load(); loadHeads();
    } catch (e) { toast.error(e.message || 'Could not save'); }
    finally { setSaving(false); }
  };
  const deleteNow = async () => {
    setDeleting(true);
    try {
      await expenseApi.remove(toDelete._id);
      toast.success(`${fmt(toDelete.amount)} expense deleted`);
      setToDelete(null); load(); loadHeads();
    } catch (e) { toast.error(e.message || 'Could not delete'); }
    finally { setDeleting(false); }
  };
  const excel = async () => {
    if (!data) return;
    setExcelBusy(true);
    try {
      const bank = accountId === 'cash' ? 'Cash' : accounts.find(a => String(a._id) === accountId)?.label;
      const n = await downloadExpensesExcel({ ...data, filters: { head, bank, search } });
      toast.success(`Excel downloaded — ${n} expense${n === 1 ? '' : 's'}`);
    } catch (e) { toast.error(e.message || 'Could not make the Excel file'); }
    finally { setExcelBusy(false); }
  };

  const today = todayIst();
  const setRange = (f, t) => { setFrom(f); setTo(t); };
  const preset = from === monthStart(today) && to === today ? 'month' : from === today && to === today ? 'today' : (lastMonth().from === from && lastMonth().to === to ? 'last' : '');
  const seg = on => cn('h-9 px-3.5 text-sm font-semibold transition-colors first:rounded-l-lg last:rounded-r-lg', on ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700 hover:bg-indigo-50');
  const rows = data?.rows || [];
  const cash = (data?.byAccount || []).find(a => a.name === 'Cash');
  const bankTotal = (data?.totals.amount || 0) - (cash?.amount || 0);
  const topHead = data?.byHead?.[0];
  const maxHead = Math.max(1, ...(data?.byHead || []).map(h => h.amount));
  // spreadsheet look
  const TH = 'sticky top-0 z-10 border-b border-r border-slate-300 bg-slate-100 px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-600 whitespace-nowrap last:border-r-0';
  const TD = 'border-b border-r border-slate-200 px-3 py-2 align-top last:border-r-0';

  return (
    <div className="space-y-4">
      {/* title + page actions */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Expenses</h1>
          <p className="text-sm text-muted-foreground">Money paid out, day by day — what it was for, who was paid and the bank it went from.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="gap-1.5 bg-white" onClick={() => setHeadsOpen(true)}><Tags className="h-4 w-4"/>Manage heads</Button>
          <Button variant="outline" className="gap-1.5 border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50" onClick={excel} disabled={!data || excelBusy}>
            {excelBusy ? <Loader2 className="h-4 w-4 animate-spin"/> : <FileSpreadsheet className="h-4 w-4"/>}Download Excel
          </Button>
        </div>
      </div>

      {/* filters, one row */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5">
        <div className="inline-flex divide-x divide-slate-200 overflow-hidden rounded-lg border border-slate-200" role="group" aria-label="Dates">
          <button type="button" className={seg(preset === 'month')} aria-pressed={preset === 'month'} onClick={() => setRange(monthStart(today), today)}>This month</button>
          <button type="button" className={seg(preset === 'last')} aria-pressed={preset === 'last'} onClick={() => { const l = lastMonth(); setRange(l.from, l.to); }}>Last month</button>
          <button type="button" className={seg(preset === 'today')} aria-pressed={preset === 'today'} onClick={() => setRange(today, today)}>Today</button>
        </div>
        <div className="flex items-center gap-1.5">
          <label className="sr-only" htmlFor="f-from">From</label>
          <input id="f-from" type="date" value={from} max={to || today} onChange={e => e.target.value && setFrom(e.target.value)} className={cn(field, 'w-[150px]')}/>
          <span className="text-sm text-slate-400">to</span>
          <label className="sr-only" htmlFor="f-to">To</label>
          <input id="f-to" type="date" value={to} min={from} max={today} onChange={e => e.target.value && setTo(e.target.value)} className={cn(field, 'w-[150px]')}/>
        </div>
        <label className="sr-only" htmlFor="f-head">Head</label>
        <select id="f-head" value={head} onChange={e => setHead(e.target.value)} className={cn(field, 'w-44')}>
          <option value="">All heads</option>
          {heads.map(h => <option key={h._id} value={h.name}>{h.name}</option>)}
        </select>
        <label className="sr-only" htmlFor="f-bank">Bank</label>
        <select id="f-bank" value={accountId} onChange={e => setAccountId(e.target.value)} className={cn(field, 'w-40')}>
          <option value="">All banks</option>
          {accounts.map(a => <option key={a._id} value={a._id}>{a.label}</option>)}
          <option value="cash">Cash</option>
        </select>
        <form className="relative min-w-[200px] flex-1" onSubmit={e => { e.preventDefault(); setSearch(searchInput.trim()); }}>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/>
          <label className="sr-only" htmlFor="f-search">Search</label>
          <input id="f-search" value={searchInput} onChange={e => { setSearchInput(e.target.value); if (!e.target.value) setSearch(''); }} onBlur={() => setSearch(searchInput.trim())}
            placeholder="Search paid to, note…" className={cn(field, 'w-full pl-8')}/>
        </form>
      </div>

      {/* totals */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<Wallet className="h-3.5 w-3.5"/>} tone="red" label="Total spent" value={fmt(data?.totals.amount)} sub={`${nice(from)} – ${nice(to)}`}/>
        <Stat icon={<ReceiptText className="h-3.5 w-3.5"/>} label="Expenses" value={data?.totals.count ?? 0} sub={topHead ? `Most on ${topHead.name}` : 'None yet'}/>
        <Stat icon={<Landmark className="h-3.5 w-3.5"/>} label="Paid from banks" value={fmt(bankTotal)} sub={`${(data?.totals.count || 0) - (cash?.count || 0)} expense${(data?.totals.count || 0) - (cash?.count || 0) === 1 ? '' : 's'}`}/>
        <Stat icon={<Banknote className="h-3.5 w-3.5"/>} label="Paid in cash" value={fmt(cash?.amount)} sub={`${cash?.count || 0} expense${cash?.count === 1 ? '' : 's'}`}/>
      </div>

      {/* the sheet */}
      <div className="overflow-hidden rounded-xl border border-slate-300 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
          <Button onClick={openAdd} className="h-9 gap-1.5"><Plus className="h-4 w-4"/>Add expense</Button>
          <span className="text-xs text-slate-500">{loading ? 'Loading…' : `${rows.length} expense${rows.length === 1 ? '' : 's'} · newest first`}</span>
        </div>
        <div className="relative max-h-[65vh] overflow-auto">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <thead>
              <tr>
                <th className={cn(TH, 'w-12 text-center')}>#</th>
                <th className={cn(TH, 'w-32')}>Date</th>
                <th className={TH}>Expense head</th>
                <th className={TH}>Paid to</th>
                <th className={cn(TH, 'w-36 text-right')}>Amount</th>
                <th className={cn(TH, 'w-40')}>Paid from</th>
                <th className={TH}>Note</th>
                <th className={cn(TH, 'w-20')}><span className="sr-only">Edit or delete</span></th>
              </tr>
            </thead>
            <tbody>
              {loading && !data ? (
                <tr><td colSpan={8} className="py-12 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400"/></td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={8} className="py-12 text-center">
                  <ReceiptText className="mx-auto mb-2 h-8 w-8 text-slate-300"/>
                  <div className="text-sm font-medium text-slate-700">No expenses for {nice(from)} – {nice(to)}{search ? ` matching "${search}"` : ''}</div>
                  <div className="text-xs text-slate-500">Use “Add expense” to write one.</div>
                </td></tr>
              ) : rows.map((r, i) => (
                <tr key={r._id} className="group even:bg-slate-50/60 hover:bg-indigo-50/50">
                  <td className={cn(TD, 'text-center text-xs tabular-nums text-slate-400')}>{i + 1}</td>
                  <td className={cn(TD, 'whitespace-nowrap tabular-nums text-slate-700')}>{nice(r.day)}</td>
                  <td className={cn(TD, 'font-medium text-slate-900')}>{r.head}</td>
                  <td className={cn(TD, 'text-slate-700')}>{r.paidTo}</td>
                  <td className={cn(TD, 'whitespace-nowrap text-right font-semibold tabular-nums text-slate-900')}>{fmt(r.amount)}</td>
                  <td className={cn(TD, 'whitespace-nowrap')}>
                    <span className={cn('inline-flex items-center gap-1 text-xs font-medium', r.mode === 'Cash' ? 'text-amber-800' : 'text-slate-700')}>
                      {r.mode === 'Cash' ? <Banknote className="h-3.5 w-3.5"/> : <Landmark className="h-3.5 w-3.5"/>}{r.accountLabel}
                    </span>
                  </td>
                  <td className={cn(TD, 'max-w-[260px] text-xs text-slate-600')}>{r.note}</td>
                  <td className={cn(TD, 'text-right')}>
                    <div className="flex justify-end gap-0.5 opacity-70 group-hover:opacity-100">
                      <Button type="button" size="sm" variant="ghost" className="h-7 w-7 p-0" title="Edit" aria-label={`Edit ${r.head}`} onClick={() => openEdit(r)}><Pencil className="h-3.5 w-3.5"/></Button>
                      <Button type="button" size="sm" variant="ghost" className="h-7 w-7 p-0 text-red-600 hover:bg-red-50 hover:text-red-700" title="Delete" aria-label={`Delete ${r.head}`} onClick={() => setToDelete(r)}><Trash2 className="h-3.5 w-3.5"/></Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="sticky bottom-0 bg-slate-100 font-semibold">
                  <td className={TD}/>
                  <td colSpan={3} className={TD}>Total</td>
                  <td className={cn(TD, 'text-right tabular-nums text-red-700')}>{fmt(data.totals.amount)}</td>
                  <td colSpan={3} className={TD}/>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* by head */}
      {(data?.byHead || []).length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-2 text-sm font-semibold text-slate-700">By head</div>
          <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {data.byHead.map(h => (
              <li key={h.name} className="text-sm">
                <div className="flex justify-between gap-3"><span className="truncate text-slate-700" title={h.name}>{h.name} <span className="text-xs text-slate-400">· {h.count}</span></span><b className="tabular-nums text-slate-900">{fmt(h.amount)}</b></div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${Math.max(2, (h.amount / maxHead) * 100)}%` }}/></div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {form && (
        <ExpenseForm editing={!!form.id} value={form.value} onChange={v => setForm(f => ({ ...f, value: v }))} accounts={accounts} heads={heads}
          onHeadAdded={h => setHeads(list => [...list, { ...h, count: 0 }].sort((a, b) => a.name.localeCompare(b.name)))}
          busy={saving} onSave={save} onClose={() => setForm(null)}/>
      )}
      {headsOpen && <HeadsDialog heads={heads} onChanged={() => { loadHeads(); load(); }} onClose={() => setHeadsOpen(false)}/>}

      <Dialog open={!!toDelete} onOpenChange={o => { if (!o && !deleting) setToDelete(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this expense?</DialogTitle>
            <DialogDescription>It is removed from the Expenses and from the Bank Book. This cannot be undone.</DialogDescription>
          </DialogHeader>
          {toDelete && (
            <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
              <div className="flex justify-between gap-3"><span className="text-slate-500">Date</span><span>{nice(toDelete.day)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Head</span><span className="text-right">{toDelete.head}</span></div>
              {toDelete.paidTo && <div className="flex justify-between gap-3"><span className="text-slate-500">Paid to</span><span className="text-right">{toDelete.paidTo}</span></div>}
              <div className="flex justify-between gap-3"><span className="text-slate-500">From</span><span>{toDelete.accountLabel}</span></div>
              <div className="flex justify-between gap-3 border-t border-slate-200 pt-1"><span className="text-slate-500">Amount</span><b className="tabular-nums text-red-700">{fmt(toDelete.amount)}</b></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setToDelete(null)} disabled={deleting}>Cancel</Button>
            <Button variant="destructive" onClick={deleteNow} disabled={deleting}>{deleting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/> : <Trash2 className="mr-1.5 h-4 w-4"/>}Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
