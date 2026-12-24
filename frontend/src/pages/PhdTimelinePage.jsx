import { useCallback, useEffect, useState } from 'react';
import { Building2, ChevronRight, Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { phdDate, rupee } from '@/lib/phd';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';

const days = n => `${n} day${n === 1 ? '' : 's'}`;

// what a row says on its right side, by the section it is in
function Standing({ s, kind }) {
  const now = s.timelineNow || {};
  const due = s.fees?.due || 0;
  if (kind === 'waiting') return <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">Make timeline</span>;
  if (kind === 'cancelled') return <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">Cancelled {phdDate(s.cancelledAt)}</span>;
  if (kind === 'upcoming') return <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">Starts in {days(now.daysLeft)}</span>;
  if (kind === 'over') {
    return due > 0
      ? <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">{now.cancelInDays > 0 ? `Cancels in ${days(now.cancelInDays)}` : 'Cancels today'}</span>
      : <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">Fee complete</span>;
  }
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${now.daysLeft <= 3 ? 'bg-amber-100 text-amber-800' : 'bg-teal-50 text-teal-800'}`}>{days(now.daysLeft)} left</span>;
}

function Row({ s, kind, onOpen }) {
  const fees = s.fees || {};
  const phase = kind === 'phase' ? s.timeline?.phases?.[(s.timelineNow?.phase || 1) - 1] : null;
  return (
    <li className="group relative rounded-xl border border-slate-200 bg-white transition-all hover:border-teal-300 hover:shadow-md">
      <div className="flex items-center justify-between gap-3 p-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {/* the whole row opens the scholar: the button's click area is stretched over it */}
            <button type="button" onClick={() => onOpen(s._id)}
              className="text-left text-sm font-semibold text-slate-800 after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-teal-600">
              {s.name}
            </button>
            {s.phdWork?.selected && <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-700">PhD Work</span>}
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
            <span className="flex items-center gap-1 font-semibold text-slate-600"><Building2 className="h-3 w-3" />{s.center?.name || 'Centre not found'}</span>
            {s.subject && <span>PhD in {s.subject}</span>}
            {phase && <span>{phdDate(phase.startDate)} to {phdDate(phase.endDate)}</span>}
            {kind === 'upcoming' && <span>Starts on {phdDate(s.timeline.startDate)}</span>}
            {kind === 'over' && <span>Last phase ended on {phdDate(s.timeline.phases.at(-1).endDate)}</span>}
          </div>
          {phase && (
            <p className="mt-1.5 text-sm text-slate-700">
              To take in this phase: <span className="font-semibold tabular-nums">{rupee(phase.amount)}</span>
              {phase.documents?.length > 0 && <> · Documents: <span className="font-medium">{phase.documents.join(', ')}</span></>}
            </p>
          )}
          {kind === 'cancelled' && s.cancelReason && <p className="mt-1.5 text-sm text-red-700">{s.cancelReason}</p>}
          <div className="mt-1 text-xs text-slate-500">
            Total <span className="font-semibold tabular-nums text-slate-700">{rupee(fees.total)}</span>
            {' · '}Paid <span className="font-semibold tabular-nums text-slate-700">{rupee(fees.paid)}</span>
            {' · '}Balance <span className={`font-semibold tabular-nums ${fees.due > 0 ? 'text-amber-700' : 'text-slate-700'}`}>{rupee(fees.due)}</span>
            {s.timeline?.cancelOn && kind !== 'cancelled' && fees.due > 0 && <> · Automatic cancel on {phdDate(s.timeline.cancelOn)}</>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Standing s={s} kind={kind} />
          <ChevronRight className="h-4 w-4 text-slate-300 transition-colors group-hover:text-slate-500" />
        </div>
      </div>
    </li>
  );
}

function Section({ title, about, rows, kind, onOpen, empty }) {
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold text-slate-800">{title}</h2>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">{rows.length}</span>
        {about && <span className="text-xs text-slate-500">{about}</span>}
      </div>
      {rows.length === 0
        ? <p className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-sm text-slate-500">{empty}</p>
        : <ul className="space-y-2">{rows.map(s => <Row key={s._id} s={s} kind={kind} onOpen={onOpen} />)}</ul>}
    </section>
  );
}

// The PhD timeline: every scholar whose timeline is made, under the phase they are in today (Phase 1 to Phase 4).
// Above them: the scholars sent to the PhD Accountant whose timeline is still to be made.
// embedded: shown as a tab of Admin's PhD page, which has the heading already.
export default function PhdTimelinePage({ embedded = false }) {
  const [data, setData] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [search, setSearch] = useState('');

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTeamApi.timeline()
      .then(d => { if (alive) setData(d); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading the PhD timeline'); setData(prev => prev || { rows: [], waiting: [], cancelled: [] }); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (openId) return <PhdTeamScholar scholarId={openId} backLabel="PhD Timeline" onBack={() => { setOpenId(null); load(); }} />;

  const q = search.trim().toLowerCase();
  const match = s => !q || [s.name, s.phone, s.subject, s.center?.name].some(v => String(v || '').toLowerCase().includes(q));
  const rows = (data?.rows || []).filter(match);
  const waiting = (data?.waiting || []).filter(match);
  const cancelled = (data?.cancelled || []).filter(match);
  const inPhase = n => rows.filter(s => s.timelineNow?.phase === n);
  const upcoming = inPhase(0);
  const over = inPhase(5);

  return (
    <div className="space-y-6">
      {!embedded && (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-800">PhD Timeline</h1>
            <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">PhD</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">Each scholar is under the phase they are in today. Every timeline has 4 phases; 5 days after the last phase an admission with an unpaid fee is cancelled automatically.</p>
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input aria-label="Search the PhD timeline" className="h-10 border-slate-200 bg-white pl-10 text-sm placeholder:text-slate-400"
          placeholder="Search by scholar, phone or centre…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {!data ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>
      ) : (
        <>
          {waiting.length > 0 && <Section title="Timeline to make" about="Sent to the PhD Accountant, timeline not made yet" rows={waiting} kind="waiting" onOpen={setOpenId} />}
          {upcoming.length > 0 && <Section title="Not started yet" about="Timeline made, Phase 1 starts later" rows={upcoming} kind="upcoming" onOpen={setOpenId} />}
          {[1, 2, 3, 4].map(n => <Section key={n} title={`Phase ${n}`} rows={inPhase(n)} kind="phase" onOpen={setOpenId} empty={q ? 'No match in this phase' : `No scholar is in Phase ${n} today`} />)}
          {over.length > 0 && <Section title="All phases over" about="Unpaid ones are cancelled automatically 5 days after the last phase" rows={over} kind="over" onOpen={setOpenId} />}
          {cancelled.length > 0 && <Section title="Cancelled automatically" about="Fee was not complete in time" rows={cancelled} kind="cancelled" onOpen={setOpenId} />}
        </>
      )}
    </div>
  );
}
