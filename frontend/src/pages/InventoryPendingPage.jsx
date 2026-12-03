import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Check, CheckCircle2, Clock, ListChecks, Loader2, Minus, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PagerBar } from '@/components/PagerBar';
import { toast } from 'sonner';
import { newInventoryApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';

// Inventory Pending List: old students (submitted before the timeline start, 1 Nov 2026) and their marksheets — Done
// (in the New Inventory), Pending (not added yet) or Not needed (e.g. Year Four of a 3-year course). A student leaves the
// list when nothing is pending; adding a marksheet in the New Inventory updates the list at once. (Marksheets only.)
const fmtDate = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—');
const SHORT = { 'Marksheet Year One': 'Year 1', 'Marksheet Year Two': 'Year 2', 'Marksheet Year Three': 'Year 3', 'Marksheet Year Four': 'Year 4',
  'Marksheet Year Five': 'Year 5', 'Consolidated Marksheet': 'Consolidated', 'Final Marksheet': 'Final' };
const PLACE = { office: 'in the office', check: 'in the office — correction check', correction: 'at the university for correction', sent: 'sent to the centre', received: 'with the centre' };

function Cell({ m, busy, onToggle }) {
  if (m.state === 'done') {
    return (
      <span title={`${m.name} — in the New Inventory (${PLACE[m.place] || 'office'})${m.at ? `, ${fmtDate(m.at)}` : ''}`}
        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
        <Check className="h-3 w-3"/>Done
      </span>
    );
  }
  const pending = m.state === 'pending';
  return (
    <button type="button" disabled={busy} onClick={onToggle}
      title={pending ? `${m.name} — not in the New Inventory yet. Click if this student will not have it (not needed).` : `${m.name} — marked not needed. Click to make it pending again.`}
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${pending
        ? 'border-amber-200 bg-amber-50 text-amber-800 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-600'
        : 'border-slate-200 bg-slate-50 text-slate-400 line-through hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700 hover:no-underline'}`}>
      {pending ? <Clock className="h-3 w-3"/> : <Minus className="h-3 w-3"/>}{pending ? 'Pending' : 'Not needed'}
    </button>
  );
}

export default function InventoryPendingPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');        // the search actually sent (after typing stops)
  const [centre, setCentre] = useState('');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let off = false;
    newInventoryApi.pending({ page, limit: 50, ...(query ? { search: query } : {}), ...(centre ? { centerId: centre } : {}) })
      .then(r => { if (!off) setData(r); })
      .catch(e => { if (!off) toast.error(e.message || 'Failed to load'); })
      .finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [page, query, centre, tick]);
  // a marksheet added in the New Inventory (by anyone) shows here at once
  useLiveRefresh(['documents'], () => setTick(t => t + 1));

  // put the new state of one student in place (it leaves the list when nothing is pending)
  function replace(row) {
    setData(d => d && ({ ...d, students: row.pending > 0 ? d.students.map(x => (String(x._id) === String(row._id) ? row : x)) : d.students.filter(x => String(x._id) !== String(row._id)) }));
    setTick(t => t + 1);
  }
  async function toggle(s, m) {
    setBusy(`${s._id}:${m.name}`);
    try { replace(await newInventoryApi.setNotNeeded(s._id, { name: m.name, notNeeded: m.state === 'pending' })); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(''); }
  }
  async function restNotNeeded(s) {
    const left = s.marksheets.filter(m => m.state === 'pending').map(m => SHORT[m.name] || m.name);
    if (!confirm(`${s.name} (${s.enrollmentNumber}) — mark the rest not needed?\n\n${left.join(', ')}\n\nThe student leaves this list.`)) return;
    setBusy(`${s._id}:rest`);
    try { replace(await newInventoryApi.setNotNeeded(s._id, { rest: true })); toast.success(`${s.name}: the rest marked not needed`); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(''); }
  }

  const counts = data?.counts || { students: 0, done: 0, marksheetsPending: 0, marksheetsDone: 0 };
  const all = counts.students + counts.done;
  const pct = all ? Math.round((counts.done / all) * 100) : 0;
  const pickCentre = id => { setLoading(true); setCentre(id); setPage(1); };
  const columns = data?.columns || Object.keys(SHORT);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <h1 className="flex items-center gap-2 text-xl font-semibold"><ListChecks className="h-5 w-5 text-indigo-600"/>Inventory Pending List</h1>
          <p className="text-xs text-muted-foreground">
            Old students (submitted before {data?.from ? fmtDate(data.from) : '01 Nov 2026'}) and their marksheets: <b>Done</b> = in the New Inventory,
            <b> Pending</b> = not added yet. Click a pending one this student will not have to mark it not needed. A student leaves the list when nothing is pending.
          </p>
        </div>
        {data && (
          <div className="min-w-[260px] rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span><b className="text-lg tabular-nums text-amber-700">{counts.students}</b> <span className="text-slate-500">students pending</span></span>
              <span><b className="tabular-nums text-emerald-700">{counts.done}</b> <span className="text-slate-500">done</span></span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-label={`${pct}% of students done`}>
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }}/>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{counts.marksheetsPending} marksheets pending · {counts.marksheetsDone} in the New Inventory</div>
          </div>
        )}
      </div>

      <div className="relative w-full max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
        <Input className="pl-9 pr-9" placeholder="Search name or enrollment no…" value={search} onChange={e => { setLoading(true); setSearch(e.target.value); }}/>
        {search && (
          <button type="button" aria-label="Clear search" onClick={() => setSearch('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4"/></button>
        )}
      </div>
      {data?.centres?.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => pickCentre('')}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium ${!centre ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
            All centres ({counts.students})
          </button>
          {data.centres.map(c => (
            <button key={c._id} type="button" onClick={() => pickCentre(centre === String(c._id) ? '' : String(c._id))}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium ${centre === String(c._id) ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
              {c.name}{c.city ? `, ${c.city}` : ''} ({c.count})
            </button>
          ))}
        </div>
      )}

      {loading && !data ? (
        <div className="flex h-48 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground"/></div>
      ) : !data?.students?.length ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white py-16 text-center text-sm text-slate-500">
          <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-500"/>
          {query || centre ? 'No student with a pending marksheet matches' : 'Nothing pending — every old student\'s marksheets are in the New Inventory'}
        </div>
      ) : (
        <div className={`overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm ${loading ? 'opacity-60' : ''}`}>
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Centre</th>
                {columns.map(c => <th key={c} className="px-2 py-2 text-center" title={c}>{SHORT[c] || c}</th>)}
                <th className="px-3 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {data.students.map(s => (
                <tr key={s._id} className="border-t border-slate-100 align-top hover:bg-slate-50/60">
                  <td className="px-3 py-2">
                    <div className="font-semibold text-slate-900">{s.name}</div>
                    <div className="font-mono text-xs text-emerald-700">{s.enrollmentNumber}</div>
                    <div className="text-xs text-slate-500">{[s.courseName, s.courseYear].filter(Boolean).join(' ')}{s.university?.name ? ` · ${s.university.name}` : ''}</div>
                    <div className="text-[11px] text-slate-400">Submitted {fmtDate(s.submittedAt)}</div>
                    {s.others?.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {s.others.map(o => (
                          <span key={o.name} title={`In the New Inventory (${PLACE[o.place] || 'office'})`}
                            className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 text-[10px] font-semibold text-emerald-700">
                            <Check className="h-2.5 w-2.5"/>{o.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="text-slate-800">{s.center?.name || '—'}</div>
                    <div className="text-xs text-slate-500">{s.counselor?.name ? `Counselor: ${s.counselor.name}` : ''}</div>
                  </td>
                  {s.marksheets.map(m => (
                    <td key={m.name} className="px-2 py-2 text-center">
                      <Cell m={m} busy={busy === `${s._id}:${m.name}` || busy === `${s._id}:rest`} onToggle={() => toggle(s, m)}/>
                    </td>
                  ))}
                  <td className="px-3 py-2">
                    <div className="flex flex-col items-end gap-1.5">
                      <Button asChild size="sm" className="h-8 bg-indigo-600 text-xs hover:bg-indigo-700">
                        <Link to={`/new-inventory/${s._id}`}><Archive className="mr-1.5 h-3.5 w-3.5"/>Add in New Inventory</Link>
                      </Button>
                      <button type="button" disabled={!!busy} onClick={() => restNotNeeded(s)}
                        className="text-[11px] font-medium text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline disabled:opacity-50">
                        Rest not needed
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.pages > 1 && <PagerBar page={data.page} pages={data.pages} total={data.total} loading={loading} onPage={p => { setLoading(true); setPage(p); }}/>}
    </div>
  );
}
