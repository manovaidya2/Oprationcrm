import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, Hourglass, Landmark, Loader2, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { universityCancelApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';

// Accountant → "Cancel These Admissions": admissions cancelled for late payment come here on their own, 5 days after
// the cancel (a counselor can restore them in those days); so do older admissions the system does not cancel, still
// unpaid 5 days past their cancel day (marking those cancels them here too, as Admin's cancel does). The Accountant
// downloads the list, cancels them on the university's portal, and marks them here — no more restore after that.
const fmtDate = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');
const fmtAmt = n => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const csvCell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;

function downloadList(rows, done) {
  const headers = ['Student', 'Enrollment Number', 'University', 'Course', 'Year', 'Centre', 'City', 'Counselor', 'Phone',
    'Submitted On', 'Cancelled Here On', 'Days Since Cancel', 'Net Fee', 'Paid', 'Due',
    ...(done ? ['Cancelled at University On', 'Marked By', 'Note'] : [])];
  const lines = rows.map(r => [r.name, r.enrollmentNumber, r.university, r.courseName, r.courseYear, r.center?.name, r.center?.city,
    r.counselor?.name, r.phone, fmtDate(r.submittedAt), r.kind === 'active' ? `Not yet (day ${r.dayOfTimeline})` : fmtDate(r.cancelledAt), r.daysSinceCancel ?? '', r.netFee, r.paid, r.due,
    ...(done ? [fmtDate(r.universityCancelledAt), r.universityCancelledBy?.name, r.universityCancelNote] : [])]);
  const csv = '﻿' + [headers, ...lines].map(l => l.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${done ? 'cancelled_at_university' : 'cancel_these_admissions'}_${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast.success(`Downloaded ${rows.length} admission${rows.length === 1 ? '' : 's'}`);
}

// search: the page's search box; the tab's own box narrows it further
export function UniversityCancelTab({ onCount, search: pageSearch = '' }) {
  const [status, setStatus] = useState('pending');   // pending | done
  const [data, setData] = useState({ rows: [], counts: { pending: 0, waiting: 0, done: 0 }, waitDays: 5 });
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);                // bump to reload
  const [search, setSearch] = useState('');
  const [uni, setUni] = useState('');                 // university filter
  const [picked, setPicked] = useState(() => new Set());
  const [marking, setMarking] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    universityCancelApi.list(status)
      .then(r => {
        if (cancelled) return;
        setData(r);
        onCount?.(r.counts?.pending || 0);
        const ids = new Set(r.rows.map(x => String(x._id)));
        setPicked(prev => new Set([...prev].filter(id => ids.has(id))));
      })
      .catch(e => { if (!cancelled) toast.error(e.message || 'Failed to load'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [status, tick, onCount]);
  useLiveRefresh(['students'], () => setTick(t => t + 1));

  const done = status === 'done';
  const universities = useMemo(() => {
    const m = new Map();
    data.rows.forEach(r => { const k = r.university || '—'; m.set(k, (m.get(k) || 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [data.rows]);
  const q = search.trim().toLowerCase();
  const pq = String(pageSearch || '').trim().toLowerCase();
  const hit = (r, x) => !x || [r.name, r.enrollmentNumber, r.university, r.center?.name, r.phone, r.counselor?.name].some(v => String(v || '').toLowerCase().includes(x));
  const shown = data.rows.filter(r => (!uni || (r.university || '—') === uni) && hit(r, q) && hit(r, pq));
  const pickedRows = data.rows.filter(r => picked.has(String(r._id)));
  const pickedActive = pickedRows.filter(r => r.kind === 'active').length;
  const allShownPicked = shown.length > 0 && shown.every(r => picked.has(String(r._id)));

  function switchTo(next) {
    if (next === status) return;
    setLoading(true); setStatus(next); setPicked(new Set()); setUni('');
  }
  function toggle(id) {
    setPicked(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  function toggleAllShown() {
    setPicked(prev => {
      const n = new Set(prev);
      if (allShownPicked) shown.forEach(r => n.delete(String(r._id))); else shown.forEach(r => n.add(String(r._id)));
      return n;
    });
  }

  async function markCancelled() {
    setSaving(true);
    try {
      const r = await universityCancelApi.mark([...picked], note.trim());
      toast.success(`${r.done.length} admission${r.done.length === 1 ? '' : 's'} marked cancelled at the university`,
        r.cancelledHere ? { description: `${r.cancelledHere} of them cancelled here too — their centre and counselor are told` } : undefined);
      if (r.failed?.length) toast.error(r.failed.map(f => `${f.name || 'Admission'}: ${f.error}`).slice(0, 3).join(' · '));
      setMarking(false); setNote(''); setPicked(new Set()); setTick(t => t + 1);
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3">
        <Landmark className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-600"/>
        <p className="text-xs text-rose-900">
          Admissions cancelled for late payment come here on their own <b>{data.waitDays} days after the cancel</b> (a counselor can still restore them in those days),
          and so do older admissions still unpaid {data.waitDays} days past their cancel day — marking those cancels them here too.
          Download the list, cancel them on the university's portal, then mark them here. After that they can no longer be restored.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 text-xs shadow-sm">
          {[['pending', 'To cancel', data.counts.pending], ['done', 'Cancelled at university', data.counts.done]].map(([key, label, n]) => (
            <button key={key} type="button" onClick={() => switchTo(key)}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${status === key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
              {label} <span className="tabular-nums opacity-70">({n})</span>
            </button>
          ))}
        </div>
        {data.counts.waiting > 0 && (
          <span className="inline-flex items-center gap-1 text-xs text-amber-700">
            <Hourglass className="h-3.5 w-3.5"/>{data.counts.waiting} more in their {data.waitDays}-day wait — they come here on their own
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"/>
            <Input className="h-8 w-56 pl-8 text-xs" placeholder="Search name, enrollment, centre…" value={search} onChange={e => setSearch(e.target.value)}/>
          </div>
          <Button size="sm" variant="outline" disabled={!shown.length} onClick={() => downloadList(shown, done)}>
            <Download className="mr-1.5 h-3.5 w-3.5"/>Download list ({shown.length})
          </Button>
        </div>
      </div>

      {universities.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setUni('')}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium ${!uni ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
            All universities ({data.rows.length})
          </button>
          {universities.map(([name, n]) => (
            <button key={name} type="button" onClick={() => setUni(uni === name ? '' : name)}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium ${uni === name ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
              {name} ({n})
            </button>
          ))}
        </div>
      )}

      {!done && picked.size > 0 && (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2 shadow-md">
          <span className="text-sm font-semibold text-slate-800">{picked.size} selected</span>
          <Button size="sm" variant="outline" onClick={() => downloadList(pickedRows, false)}><Download className="mr-1.5 h-3.5 w-3.5"/>Download selected</Button>
          <Button size="sm" className="bg-rose-600 hover:bg-rose-700" onClick={() => setMarking(true)}>
            <Landmark className="mr-1.5 h-3.5 w-3.5"/>Mark cancelled at university
          </Button>
          <button type="button" onClick={() => setPicked(new Set())} className="ml-auto inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
            <X className="h-3.5 w-3.5"/>Clear
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground"/></div>
      ) : !shown.length ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white py-14 text-center text-sm text-slate-400">
          {done ? 'Nothing marked cancelled at the university yet' : data.rows.length ? 'No admissions match' : 'No admissions to cancel at the university right now'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                {!done && (
                  <th className="w-10 px-3 py-2">
                    <input type="checkbox" className="h-4 w-4 accent-rose-600" aria-label="Select all shown" checked={allShownPicked} onChange={toggleAllShown}/>
                  </th>
                )}
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Enrollment no.</th>
                <th className="px-3 py-2">University · Course</th>
                <th className="px-3 py-2">Centre</th>
                <th className="px-3 py-2">Cancelled</th>
                {done ? <th className="px-3 py-2">Cancelled at university</th> : <th className="px-3 py-2 text-right">Fee</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map(r => {
                const id = String(r._id);
                const on = picked.has(id);
                return (
                  <tr key={id} className={`border-t border-slate-100 ${on ? 'bg-rose-50/60' : 'hover:bg-slate-50'}`} onClick={() => !done && toggle(id)}>
                    {!done && (
                      <td className="px-3 py-2" onClick={e => e.stopPropagation()}>
                        <input type="checkbox" className="h-4 w-4 accent-rose-600" aria-label={`Select ${r.name}`} checked={on} onChange={() => toggle(id)}/>
                      </td>
                    )}
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-900">{r.name}</div>
                      <div className="text-xs text-slate-500">{[r.phone, r.counselor?.name && `Counselor: ${r.counselor.name}`].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-slate-700">{r.enrollmentNumber || '—'}</td>
                    <td className="px-3 py-2">
                      <div className="text-slate-800">{r.university || '—'}</div>
                      <div className="text-xs text-slate-500">{[r.courseName, r.courseYear].filter(Boolean).join(' ')}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="text-slate-800">{r.center?.name || '—'}</div>
                      <div className="text-xs text-slate-500">{r.center?.city || ''}</div>
                    </td>
                    <td className="px-3 py-2">
                      {r.kind === 'active' ? (
                        <>
                          <div className="text-xs font-semibold text-amber-700">Not cancelled here yet</div>
                          <div className="text-xs text-slate-500">Day {r.dayOfTimeline} · cancels here too</div>
                        </>
                      ) : (
                        <>
                          <div className="text-slate-800">{fmtDate(r.cancelledAt)}</div>
                          <div className="text-xs text-slate-500">{r.daysSinceCancel != null ? `${r.daysSinceCancel} days ago` : ''}</div>
                        </>
                      )}
                    </td>
                    {done ? (
                      <td className="px-3 py-2">
                        <div className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5"/>{fmtDate(r.universityCancelledAt)}</div>
                        <div className="text-xs text-slate-500">{[r.universityCancelledBy?.name, r.universityCancelNote].filter(Boolean).join(' · ')}</div>
                      </td>
                    ) : (
                      <td className="px-3 py-2 text-right tabular-nums">
                        {r.feeSet ? <><div className="text-slate-800">{fmtAmt(r.paid)} of {fmtAmt(r.netFee)}</div><div className="text-xs font-semibold text-rose-700">{fmtAmt(r.due)} due</div></> : <span className="text-xs text-slate-400">Fee not set</span>}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={marking} onOpenChange={v => { if (!v && !saving) setMarking(false); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Landmark className="h-4 w-4"/>Cancelled at university — {picked.size} admission{picked.size === 1 ? '' : 's'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              {pickedRows.map(r => <div key={r._id}>{r.name}{r.enrollmentNumber ? ` · ${r.enrollmentNumber}` : ''}{r.university ? ` · ${r.university}` : ''}</div>)}
            </div>
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              Confirm these admissions are <b>cancelled at the university</b>. They can no longer be restored after this.
            </div>
            {pickedActive > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <b>{pickedActive}</b> of them {pickedActive === 1 ? 'is' : 'are'} still active here — {pickedActive === 1 ? 'it is' : 'they are'} cancelled here too (as Admin's cancel does), and the centre and counselor are told.
              </div>
            )}
            <div>
              <Label>Note / university reference</Label>
              <Input className="mt-1" value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder="Optional — e.g. portal batch no., date"/>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMarking(false)} disabled={saving}>Cancel</Button>
            <Button onClick={markCancelled} disabled={saving} className="bg-red-600 hover:bg-red-700">
              {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin"/>}Mark cancelled at university
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
