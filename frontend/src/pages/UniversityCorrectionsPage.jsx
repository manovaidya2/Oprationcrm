import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, CheckCircle2, ClipboardCheck, Loader2, PackageCheck, Search, Truck, Undo2, University, X } from 'lucide-react';
import { toast } from 'sonner';
import { Tabs } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PanelTabsList } from '@/components/PanelTabs';
import { docsApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { refreshNavCounts } from '@/lib/navCounts';

// University Corrections (Inventory): every document sent back to the university for correction, in one place —
// from the Correction check, from the New Inventory, or because a centre found a mistake. At the university → the
// corrected copy is marked received here → checked (it goes back into the New Inventory / on to where it was going).
const TABS = [
  { val: 'at',       label: 'At university',            icon: University },
  { val: 'received', label: 'Received — check it',      icon: ClipboardCheck },
  { val: 'done',     label: 'Corrected',                icon: CheckCircle2 },
];
const FROM = {
  inventory: { label: 'New Inventory',   tone: 'bg-violet-50 text-violet-700' },
  check:     { label: 'Correction check', tone: 'bg-slate-100 text-slate-700' },
  centre:    { label: 'Centre asked',    tone: 'bg-sky-50 text-sky-700' },
};
const fmtDt = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—');
const todayYmd = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const daysSince = d => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400000) : 0);
const fieldCls = 'mt-1 h-10 border-slate-200 bg-white';

function ReceivePanel({ count, busy, onSubmit }) {
  const [f, setF] = useState({ receivedAt: todayYmd(), packetNo: '', company: '', trackingNo: '' });
  const set = patch => setF(p => ({ ...p, ...patch }));
  return (
    <form onSubmit={e => { e.preventDefault(); onSubmit(f); }} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <div><Label htmlFor="uc-date" className="text-xs font-semibold text-slate-600">Received on</Label><Input id="uc-date" type="date" max={todayYmd()} value={f.receivedAt} onChange={e => set({ receivedAt: e.target.value })} className={fieldCls}/></div>
        <div><Label htmlFor="uc-packet" className="text-xs font-semibold text-slate-600">Packet number</Label><Input id="uc-packet" value={f.packetNo} maxLength={60} onChange={e => set({ packetNo: e.target.value })} placeholder="e.g. PKT-104" className={fieldCls}/></div>
        <div><Label htmlFor="uc-courier" className="text-xs font-semibold text-slate-600">Courier (optional)</Label><Input id="uc-courier" value={f.company} maxLength={80} onChange={e => set({ company: e.target.value })} className={fieldCls}/></div>
        <div><Label htmlFor="uc-track" className="text-xs font-semibold text-slate-600">Tracking no. (optional)</Label><Input id="uc-track" value={f.trackingNo} maxLength={80} onChange={e => set({ trackingNo: e.target.value })} className={fieldCls}/></div>
      </div>
      <Button type="submit" disabled={busy || !f.receivedAt} className="h-10 bg-indigo-600 hover:bg-indigo-700">
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <PackageCheck className="mr-2 h-4 w-4"/>}Mark {count} received
      </Button>
      <p className="text-xs text-slate-500">The corrected copy goes back into the student's New Inventory and waits for its correction check (next tab).</p>
    </form>
  );
}

function CheckPanel({ count, busy, onChecked, onSendBack }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button className="h-10 bg-emerald-600 hover:bg-emerald-700" disabled={busy} onClick={onChecked}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <ClipboardCheck className="mr-2 h-4 w-4"/>}Correction checked ({count})
        </Button>
        {!open && <Button variant="outline" className="h-10 border-amber-300 text-amber-800 hover:bg-amber-50" disabled={busy} onClick={() => setOpen(true)}><Undo2 className="mr-1.5 h-4 w-4"/>Still wrong — send back again</Button>}
      </div>
      {open && (
        <form onSubmit={e => { e.preventDefault(); if (!note.trim()) return toast.error('Write what still needs to be corrected'); onSendBack(note.trim()); }}
          className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
          <Label htmlFor="uc-again" className="text-xs font-semibold text-amber-900">What still needs to be corrected?</Label>
          <Input id="uc-again" autoFocus value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder="e.g. Date of birth still wrong" className="h-10 border-amber-200 bg-white"/>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy} className="bg-amber-600 hover:bg-amber-700">Send back to University</Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </form>
      )}
      <p className="text-xs text-slate-500">Checked: a document the Inventory sent back stays in the New Inventory; one a centre asked for goes to Dispatch to be couriered; a soft copy goes on to Upload scan.</p>
    </div>
  );
}

export default function UniversityCorrectionsPage() {
  const [tab, setTab] = useState('at');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState({ key: '', data: null });
  const [tick, setTick] = useState(0);
  const [selected, setSelected] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const key = `${tab}|${query}|${tick}`;

  useEffect(() => { const t = setTimeout(() => setQuery(search.trim()), 300); return () => clearTimeout(t); }, [search]);
  useEffect(() => {
    let off = false;
    docsApi.universityCorrections({ tab, ...(query ? { search: query } : {}) })
      .then(data => { if (!off) setResult({ key, data }); })
      .catch(e => { if (!off) { toast.error(e.message); setResult({ key, data: { rows: [], counts: {} } }); } });
    return () => { off = true; };
  }, [key, tab, query]);
  const reload = useCallback(() => setTick(t => t + 1), []);
  useLiveRefresh(['documents'], reload);

  const data = result.data;
  const loading = result.key !== key;
  const rows = useMemo(() => data?.rows || [], [data]);
  const chosen = rows.filter(r => selected.has(r._id));
  const allOn = rows.length > 0 && rows.every(r => selected.has(r._id));
  const pick = id => setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const changeTab = v => { setTab(v); setSelected(new Set()); };

  const run = async (work, ok) => {
    setBusy(true);
    try {
      const res = await work();
      const done = res.received || res.checked || res.sent || [];
      const failed = res.failed || [];
      if (done.length) toast.success(`${done.length} ${ok}`);
      failed.forEach(f => toast.error(`${f.name || 'Document'}: ${f.error}`));
      setSelected(new Set());
      reload();
      refreshNavCounts();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const ids = chosen.map(r => r._id);
  const receive = f => run(() => docsApi.dispatchReceiveMany({ ids, ...f }), 'marked received — now in "Received — check it"');
  const checked = () => run(() => docsApi.correctionChecked({ ids }), 'correction checked');
  const sendBack = note => run(() => docsApi.sendForCorrection({ ids, note }), 'sent back to the university again');

  const counts = data?.counts || {};
  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-700"><Undo2 className="h-5 w-5"/></span>
          University Corrections
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">Every document sent back to the university for correction — from the Correction check, from the New Inventory, or because a centre found a mistake. Mark the corrected copy received when it comes, then check it.</p>
      </div>

      <Tabs value={tab} onValueChange={changeTab}>
        <PanelTabsList label="University corrections" tabs={TABS.map(t => ({ ...t, count: counts[t.val] || 0 }))}/>
      </Tabs>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/>
        <Input className="h-10 bg-white pl-9 pr-9" aria-label="Search" placeholder="Student, enrollment no., document or the correction…" value={search} onChange={e => setSearch(e.target.value)}/>
        {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"><X className="h-4 w-4"/></button>}
      </div>

      {tab !== 'done' && chosen.length > 0 && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4">
          <div className="mb-3 text-sm font-semibold text-slate-800">{chosen.length} selected</div>
          {tab === 'at' && <ReceivePanel key={ids.join()} count={chosen.length} busy={busy} onSubmit={receive}/>}
          {tab === 'received' && <CheckPanel key={ids.join()} count={chosen.length} busy={busy} onChecked={checked} onSendBack={sendBack}/>}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              {tab !== 'done' && (
                <th className="w-10 px-3 py-3"><input type="checkbox" aria-label="Select all shown" checked={allOn} onChange={() => setSelected(allOn ? new Set() : new Set(rows.map(r => r._id)))} className="h-4 w-4 accent-indigo-600"/></th>
              )}
              <th className="px-3 py-3">Student</th>
              <th className="px-3 py-3">Document</th>
              <th className="px-3 py-3">What to correct</th>
              <th className="px-3 py-3">{tab === 'done' ? 'Sent back' : 'Sent back on'}</th>
              <th className="px-3 py-3">{tab === 'at' ? 'Now' : tab === 'received' ? 'Received' : 'Checked'}</th>
              <th className="px-3 py-3"/>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && !data && <tr><td colSpan={7} className="py-12 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-300"/></td></tr>}
            {data && rows.length === 0 && (
              <tr><td colSpan={7} className="py-12 text-center text-sm text-slate-400">
                {query ? `Nothing matches “${query}”` : tab === 'at' ? 'Nothing is at the university for correction' : tab === 'received' ? 'No corrected copy is waiting for its check' : 'No corrected document yet'}
              </td></tr>
            )}
            {rows.map(r => {
              const from = FROM[r.from] || FROM.check;
              const waited = daysSince(r.correctionSentAt);
              return (
                <tr key={r._id} className={selected.has(r._id) ? 'bg-indigo-50/60' : 'hover:bg-slate-50'}>
                  {tab !== 'done' && <td className="px-3 py-3 align-top"><input type="checkbox" aria-label={`Select ${r.name} of ${r.student?.name || 'student'}`} checked={selected.has(r._id)} onChange={() => pick(r._id)} className="mt-1 h-4 w-4 accent-indigo-600"/></td>}
                  <td className="px-3 py-3 align-top">
                    <div className="font-semibold text-slate-900">{r.student?.name || '—'}</div>
                    <div className="text-xs text-slate-500">{[r.student?.enrollmentNumber, r.center?.name].filter(Boolean).join(' · ')}</div>
                    {r.university?.name && <div className="text-xs text-slate-400">{r.university.shortName || r.university.name}</div>}
                  </td>
                  <td className="px-3 py-3 align-top">
                    <div className="font-medium text-slate-800">{r.name}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{r.section === 'Other' ? 'Other document' : 'Marksheet'}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${from.tone}`}>{from.label}</span>
                      {r.correctionCount > 1 && <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700">Sent back {r.correctionCount}×</span>}
                    </div>
                  </td>
                  <td className="max-w-xs px-3 py-3 align-top"><div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-900">{r.correctionNote || '—'}</div></td>
                  <td className="whitespace-nowrap px-3 py-3 align-top text-slate-600">
                    {fmtDt(r.correctionSentAt)}
                    {r.correctionSentBy?.name && <div className="text-xs text-slate-400">by {r.correctionSentBy.name}</div>}
                    {tab === 'at' && waited > 0 && <div className={`text-xs font-semibold ${waited > 15 ? 'text-red-600' : 'text-slate-500'}`}>{waited} day{waited === 1 ? '' : 's'} ago</div>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 align-top text-slate-600">
                    {tab === 'at' && (r.status === 'University_Dispatched'
                      ? <span className="inline-flex items-center gap-1 font-semibold text-blue-700"><Truck className="h-3.5 w-3.5"/>University sent it{r.universityDispatchedAt ? ` · ${fmtDt(r.universityDispatchedAt)}` : ''}{r.courierInfo?.trackingNo ? <span className="block text-xs font-normal text-slate-500">{[r.courierInfo.company, r.courierInfo.trackingNo].filter(Boolean).join(' · ')}</span> : null}</span>
                      : <span className="font-semibold text-amber-700">With the university</span>)}
                    {tab === 'received' && fmtDt(r.receivedFromUniversityAt)}
                    {tab === 'done' && <>{fmtDt(r.correctionCheckedAt)}{r.correctionCheckedBy?.name && <div className="text-xs text-slate-400">by {r.correctionCheckedBy.name}</div>}</>}
                  </td>
                  <td className="px-3 py-3 text-right align-top">
                    {r.student?._id && <Button asChild variant="ghost" size="sm" className="h-8 text-xs text-indigo-600"><Link to={`/new-inventory/${r.student._id}`}><Archive className="mr-1 h-3.5 w-3.5"/>New Inventory</Link></Button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
