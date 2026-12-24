import { useCallback, useEffect, useState } from 'react';
import { Building2, ChevronRight, ClipboardList, Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { phdDate, phdStatus, rupee } from '@/lib/phd';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';

// PhD Work asked for after the admission (not with it): the scholars whose centre applied for it later.
// A scholar opens with the works that were ticked and the payments.
// embedded: shown as a tab of Admin's PhD page, which has the heading already.
export default function PhdWorkRequestsPage({ embedded = false }) {
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [search, setSearch] = useState('');

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTeamApi.workRequests()
      .then(list => { if (alive) setRows(list || []); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading PhD Work'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (openId) return <PhdTeamScholar scholarId={openId} backLabel="PhD Work" onBack={() => { setOpenId(null); load(); }} />;

  const list = rows || [];
  const q = search.trim().toLowerCase();
  const filtered = q ? list.filter(s => [s.name, s.phone, s.subject, s.center?.name, s.phdWorkText].some(v => String(v || '').toLowerCase().includes(q))) : list;

  return (
    <div className="space-y-5">
      {!embedded && (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-800">PhD Work</h1>
            <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">PhD</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">Scholars whose centre applied for PhD Work after the admission. PhD Work taken with the admission is on the scholar&apos;s page in PhD Admissions.</p>
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input aria-label="Search PhD Work" className="h-10 border-slate-200 bg-white pl-10 text-sm placeholder:text-slate-400"
          placeholder="Search by scholar, centre or work…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {!rows ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-16 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50"><ClipboardList className="h-7 w-7 text-teal-700" /></div>
          <p className="text-sm font-semibold text-slate-600">{q ? 'No results found' : 'No PhD Work applied later yet'}</p>
          <p className="mt-1 text-xs text-slate-400">{q ? `No match for "${search}"` : 'A scholar shows here when the centre applies for PhD Work after the admission'}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {filtered.map(s => {
            const st = phdStatus(s.status);
            const fees = s.fees || {};
            return (
              <li key={s._id} className="group relative rounded-xl border border-slate-200 bg-white transition-all hover:border-teal-300 hover:shadow-md">
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* the whole row opens the scholar: the button's click area is stretched over it */}
                      <button type="button" onClick={() => setOpenId(s._id)}
                        className="text-left text-sm font-semibold text-slate-800 after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-teal-600">
                        {s.name}
                      </button>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>
                      {s.enrollmentNumber && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-700">{s.enrollmentNumber}</span>}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                      <span className="flex items-center gap-1 font-semibold text-slate-600"><Building2 className="h-3 w-3" />{s.center?.name || 'Centre not found'}</span>
                      {s.subject && <span>PhD in {s.subject}</span>}
                      {s.phdWork?.appliedAt && <span>Applied on {phdDate(s.phdWork.appliedAt)}</span>}
                    </div>
                    <p className="mt-1.5 text-sm text-slate-700"><span className="text-xs font-semibold text-slate-500">Works asked: </span>{s.phdWorkText || '—'}</p>
                    <div className="mt-1 text-xs text-slate-500">
                      PhD Work fee <span className="font-semibold tabular-nums text-slate-700">{rupee(s.phdWork?.fee)}</span>
                      {' · '}Total <span className="font-semibold tabular-nums text-slate-700">{rupee(fees.total)}</span>
                      {' · '}Paid <span className="font-semibold tabular-nums text-slate-700">{rupee(fees.paid)}</span>
                      {' · '}Balance <span className={`font-semibold tabular-nums ${fees.due > 0 ? 'text-amber-700' : 'text-slate-700'}`}>{rupee(fees.due)}</span>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-slate-500" />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
