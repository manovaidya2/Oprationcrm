import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ChevronRight, GraduationCap, Hourglass, Loader2, Phone, Plus, Search, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { phdApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { phdCentreStatus, rupee } from '@/lib/phd';
import PhdScholarForm from './PhdScholarForm';
import PhdScholarDetail from './PhdScholarDetail';

const IN_PROCESS = ['Submitted', 'With_Accountant', 'On_Hold', 'Sent_To_University'];

// The PhD section of a centre's panel: its PhD scholars, the PhD admission form and each scholar's page.
// PhD has its own form, its own team (PhD Coordinator, PhD Accountant) and its own documents; regular students are not here.
// header(onAdd): the page's own header (centre name, Regular / PhD switch), drawn above the list with the add button.
export default function CentrePhdSection({ centerId, header, onCount }) {
  const [rows, setRows] = useState(null);            // null while the first load runs
  const [view, setView] = useState({ name: 'list' });   // list | form (scholar?) | detail (id)
  const [search, setSearch] = useState('');
  const countRef = useRef(onCount);
  useEffect(() => { countRef.current = onCount; });

  // the list is asked for on opening, after every change made here, and when a PhD admission changes anywhere
  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    if (!centerId) return undefined;
    let alive = true;
    phdApi.list(centerId)
      .then(list => { if (!alive) return; setRows(list); countRef.current?.(list.length); })
      .catch(e => { if (!alive) return; toast.error(e.message || 'Problem loading PhD scholars'); setRows(prev => prev || []); });
    return () => { alive = false; };
  }, [centerId, tick]);
  useLiveRefresh(['phd'], load);

  async function deleteDraft(row) {
    if (!confirm(`Delete the draft of "${row.name}"? This cannot be undone.`)) return;
    try {
      await phdApi.remove(row._id);
      toast.success('Draft deleted');
      load();
    } catch (e) { toast.error(e.message || 'Could not delete'); }
  }

  if (view.name === 'form') {
    return (
      <PhdScholarForm
        key={view.scholar?._id || 'new'}
        centerId={centerId}
        scholar={view.scholar}
        startStep={view.step}
        onBack={saved => { load(); setView(saved ? { name: 'detail', id: saved._id } : { name: 'list' }); }}
        onSaved={saved => { load(); setView({ name: 'detail', id: saved._id }); }}
      />
    );
  }
  if (view.name === 'detail') {
    return (
      <PhdScholarDetail
        key={view.id}
        scholarId={view.id}
        onBack={() => { setView({ name: 'list' }); load(); }}
        onEdit={(scholar, step) => setView({ name: 'form', scholar, step })}
        onChanged={load}
        onDeleted={() => { setView({ name: 'list' }); load(); }}
      />
    );
  }

  const openForm = () => setView({ name: 'form' });
  const list = rows || [];
  const q = search.trim().toLowerCase();
  const filtered = q
    ? list.filter(s => [s.name, s.phone, s.subject, s.universityName, s.enrollmentNumber].some(v => String(v || '').toLowerCase().includes(q)))
    : list;
  const count = statuses => list.filter(s => statuses.includes(s.status)).length;
  const stats = [
    { label: 'PhD Scholars',  caption: 'All PhD admissions',             icon: Users,         tone: 'bg-teal-50 text-teal-700',       value: list.length },
    { label: 'Action Needed', caption: 'Drafts and sent back to you',    icon: AlertCircle,   tone: 'bg-amber-50 text-amber-600',     value: count(['Draft', 'Changes_Requested']) },
    { label: 'In Process',    caption: 'With the PhD team', icon: Hourglass,     tone: 'bg-indigo-50 text-indigo-600',   value: count(IN_PROCESS) },
    { label: 'Enrolled',      caption: 'Enrollment number received',     icon: GraduationCap, tone: 'bg-emerald-50 text-emerald-600', value: count(['Enrolled']) },
  ];

  return (
    <div className="space-y-5">
      {header?.(openForm)}

      <p className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
        You are in the PhD section. PhD admissions have their own form and go to the PhD Coordinator. Regular students are not shown here.
      </p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(card => { const { label, caption, icon: Icon, tone, value } = card; return (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-medium text-slate-500">{label}</span>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="h-4 w-4" /></span>
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">{rows ? value : '–'}</div>
            <div className="mt-0.5 truncate text-[11px] text-slate-400" title={caption}>{caption}</div>
          </div>
        ); })}
      </div>

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input aria-label="Search PhD scholars" className="h-10 border-slate-200 bg-white pl-10 text-sm placeholder:text-slate-400"
          placeholder="Search PhD scholars by name, phone or subject…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {!rows ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-16 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50"><GraduationCap className="h-7 w-7 text-teal-700" /></div>
          <p className="text-sm font-semibold text-slate-600">{list.length === 0 ? 'No PhD scholars yet' : 'No results found'}</p>
          <p className="mt-1 text-xs text-slate-400">{list.length === 0 ? 'Add a PhD scholar to start a PhD admission' : `No match for "${search}"`}</p>
          {list.length === 0 && (
            <Button className="mt-4 bg-teal-700 text-white hover:bg-teal-800" onClick={openForm}><Plus className="mr-1.5 h-4 w-4" />Add PhD Scholar</Button>
          )}
        </div>
      ) : (
        <ul className="space-y-2">
          {filtered.map(s => {
            const st = phdCentreStatus(s.status);
            const sentBack = s.status === 'Changes_Requested';
            const fees = s.fees || {};
            return (
              <li key={s._id} className={`group relative rounded-xl border bg-white transition-all hover:shadow-md ${sentBack ? 'border-amber-300 hover:border-amber-400' : s.status === 'Enrolled' ? 'border-emerald-200 hover:border-emerald-300' : 'border-slate-200 hover:border-teal-300'}`}>
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${sentBack ? 'bg-amber-100 text-amber-700' : 'bg-teal-100 text-teal-800'}`}>
                      {s.name?.charAt(0)?.toUpperCase() || '?'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {/* the whole row opens the scholar: the button's click area is stretched over it */}
                        <button type="button" onClick={() => setView({ name: 'detail', id: s._id })}
                          className="text-left text-sm font-semibold text-slate-800 after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-teal-600">
                          {s.name}
                        </button>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>
                        {s.phdWork?.selected && (s.workStage === 'back' && s.status !== 'Cancelled'
                          ? <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-800">Research Work sent back</span>
                          : <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-700">Research Work</span>)}
                        {s.enrollmentNumber && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-700">{s.enrollmentNumber}</span>}
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-400">
                        {s.subject && <span className="font-medium text-slate-500">PhD in {s.subject}</span>}
                        {s.universityName && <span>{s.universityName}</span>}
                        {s.phone && <span className="flex items-center gap-1"><Phone className="h-3 w-3" />{s.phone}</span>}
                      </div>
                      {fees.total > 0 && (
                        <div className="mt-1 text-xs text-slate-500">
                          Fee <span className="font-semibold tabular-nums text-slate-700">{rupee(fees.total)}</span>
                          {' · '}Paid <span className="font-semibold tabular-nums text-slate-700">{rupee(fees.paid)}</span>
                          {' · '}Balance <span className={`font-semibold tabular-nums ${fees.due > 0 ? 'text-amber-700' : 'text-slate-700'}`}>{rupee(fees.due)}</span>
                        </div>
                      )}
                      {sentBack && s.changesRequested && <div className="mt-1.5 truncate text-xs font-medium text-amber-700">To correct: {s.changesRequested}</div>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {s.status === 'Draft' && (
                      <button type="button" onClick={() => deleteDraft(s)} aria-label={`Delete the draft of ${s.name}`}
                        className="relative z-10 rounded-lg p-2 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-500">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                    <ChevronRight className="h-4 w-4 text-slate-300 transition-colors group-hover:text-slate-500" />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
