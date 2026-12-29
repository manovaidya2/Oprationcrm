import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, ChevronRight, ClipboardList, GraduationCap } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { PHD_PHASES, PHD_PHASE_STYLES, PHD_WORK_PHASES, phdDate, phdDaysSince, phdStatus, phdWorkPastCoordinator, rupee } from '@/lib/phd';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';
import { PhdEmpty, PhdFilters, PhdLoading, PhdNameCell, PhdPageHead, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';

const days = n => `${n} day${n === 1 ? '' : 's'}`;
const shortDate = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '');
const notSent = s => s.status === 'Submitted';   // still with the coordinator: nothing is cancelled before the admission is sent on
const willCancel = s => s.fees?.due > 0 && !notSent(s);
const NotSent = () => <span className="whitespace-nowrap rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">Not sent to accountant yet</span>;
const SOON_DAYS = 5;   // "cancels in N days" turns red from this many days before

// One scholar on the board, under the phase running today
function PhaseCard({ s, stage, onOpen }) {
  const now = s.timelineNow || {};
  const fees = s.fees || {};
  const phase = s.timeline.phases[stage.no - 1] || {};
  const pct = fees.total > 0 ? Math.min(100, Math.round(((fees.paid || 0) / fees.total) * 100)) : 0;
  const lastPhase = stage.no === PHD_PHASES;
  const unpaid = willCancel(s);
  const cancelSoon = unpaid && now.cancelInDays <= SOON_DAYS;
  return (
    <button type="button" onClick={() => onOpen(s._id)}
      className={`w-full rounded-lg border bg-white p-3 text-left shadow-sm transition hover:-translate-y-px hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${cancelSoon ? 'border-red-300 ring-1 ring-red-200' : 'border-slate-200 hover:border-slate-300'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-slate-900">{s.name}</div>
          <div className="truncate text-xs text-slate-500">{[s.center?.name, s.subject].filter(Boolean).join(' · ') || '—'}</div>
        </div>
        <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${stage.pill}`}>{days(now.daysLeft)} left</span>
      </div>

      <div className="mt-2 text-xs text-slate-600">{shortDate(phase.startDate)} to {shortDate(phase.endDate)}</div>

      <div className="mt-2.5">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div className={`h-full rounded-full ${stage.fill}`} style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums">
          <span className="text-slate-500">{rupee(fees.paid)} of {rupee(fees.total)}</span>
          <span className="font-semibold text-slate-800">{fees.due > 0 ? `${rupee(fees.due)} due` : 'Fee complete'}</span>
        </div>
      </div>

      {(notSent(s) || fees.pending > 0 || ((cancelSoon || lastPhase) && unpaid)) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          {notSent(s) && <NotSent />}
          {fees.pending > 0 && <span className="rounded-full bg-blue-50 px-2 py-0.5 font-medium text-blue-700">{rupee(fees.pending)} to be checked</span>}
          {unpaid && (cancelSoon || lastPhase) && (
            <span className={`rounded-full px-2 py-0.5 font-semibold ${cancelSoon ? 'bg-red-600 text-white' : 'bg-red-50 text-red-700'}`}>
              {now.cancelInDays > 0 ? `Auto-cancel in ${days(now.cancelInDays)}` : 'Auto-cancel today'}
            </span>
          )}
        </div>
      )}
    </button>
  );
}

// One scholar's Research Work on the board, under the phase running today
function WorkCard({ s, stage, onOpen }) {
  const phase = s.workTimeline.phases[stage.no - 1] || {};
  return (
    <button type="button" onClick={() => onOpen(s._id)}
      className="w-full rounded-lg border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:-translate-y-px hover:border-slate-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-slate-900">{s.name}</div>
          <div className="truncate text-xs text-slate-500">{[s.center?.name, s.subject].filter(Boolean).join(' · ') || '—'}</div>
        </div>
        <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${stage.pill}`}>{days(s.workTimelineNow?.daysLeft || 0)} left</span>
      </div>
      <div className="mt-2 text-xs text-slate-600">{shortDate(phase.startDate)} to {shortDate(phase.endDate)}</div>
      <div className="mt-2 rounded-md bg-violet-50/70 px-2.5 py-2 text-xs text-slate-800">
        Research Work charge <span className="font-semibold tabular-nums">{rupee(s.phdWork?.fee)}</span>
      </div>
      {!phdWorkPastCoordinator(s) && <div className="mt-2"><NotSent /></div>}
    </button>
  );
}

const KINDS = [
  { key: 'admission', label: 'Admission timeline', icon: GraduationCap, on: 'bg-teal-700 text-white', focus: 'focus-visible:ring-teal-600' },
  { key: 'work',      label: 'Research Work timeline',  icon: ClipboardList, on: 'bg-violet-700 text-white', focus: 'focus-visible:ring-violet-600' },
];

// Timeline: two boards kept apart, the admission timelines and the Research Work timelines (kind). On a board: every scholar whose timeline is made, as a board: one tall column for each phase, the scholar
// under the phase that is running today (as the Admission Timeline of the regular courses has its columns).
// The other tabs: who still needs a timeline, who has not started, whose phases are over, who was cancelled.
// embedded: shown as a tab of Admin's PhD page, which has the heading already.
export default function PhdTimelinePage({ embedded = false }) {
  const { user } = useAuth();
  const coordinator = user?.role === 'PhdCoordinator';
  const [data, setData] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [making, setMaking] = useState(false);   // opened with "Make timeline": its form is open at once
  const [kind, setKind] = useState('admission');   // 'admission' | 'work'
  const [tab, setTab] = useState('board');
  const [search, setSearch] = useState('');
  const [centre, setCentre] = useState('all');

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

  if (openId) return <PhdTeamScholar scholarId={openId} area={kind} section="timeline" backLabel="Timeline" make={making} onBack={() => { setOpenId(null); setMaking(false); load(); }} />;

  const isWork = kind === 'work';
  const source = isWork ? data?.work : data;
  const timelineOf = s => (isWork ? s.workTimeline : s.timeline);
  const nowOf = s => (isWork ? s.workTimelineNow : s.timelineNow);
  const everyone = [...(data?.rows || []), ...(data?.waiting || []), ...(data?.cancelled || [])];
  const centres = [...new Map(everyone.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const match = s => (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.center?.name].some(v => String(v || '').toLowerCase().includes(q)));
  const rows = (source?.rows || []).filter(match);
  const waiting = (source?.waiting || []).filter(match);
  const cancelled = isWork ? [] : (data?.cancelled || []).filter(match);
  const phaseCount = isWork ? PHD_WORK_PHASES : PHD_PHASES;
  const inPhase = n => rows.filter(s => nowOf(s)?.phase === n).sort((a, b) => (nowOf(a).daysLeft || 0) - (nowOf(b).daysLeft || 0));
  const onBoard = rows.filter(s => nowOf(s)?.phase >= 1 && !nowOf(s).over);
  const upcoming = inPhase(0);
  const over = inPhase(phaseCount + 1);
  const cancelSoon = isWork ? 0 : rows.filter(s => willCancel(s) && s.timelineNow?.phase >= 1 && s.timelineNow?.cancelInDays <= SOON_DAYS).length;
  const filtering = q || centre !== 'all';

  const tabs = [
    { key: 'board',     label: 'Phases',            count: onBoard.length },
    { key: 'make',      label: 'Timeline to make',  count: waiting.length },
    ...(upcoming.length || tab === 'upcoming' ? [{ key: 'upcoming', label: 'Not started yet', count: upcoming.length }] : []),
    { key: 'over',      label: 'All phases over',   count: over.length },
    ...(isWork ? [] : [{ key: 'cancelled', label: 'Auto-cancelled', count: cancelled.length }]),
  ];
  const money = s => { const fees = s.fees || {}; return isWork ? <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{rupee(s.phdWork?.fee)}</td> : (
    <>
      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{rupee(fees.total)}</td>
      <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${fees.paid > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>{rupee(fees.paid)}</td>
      <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${fees.due > 0 ? 'text-slate-900' : 'text-slate-400'}`}>{rupee(fees.due)}</td>
    </>
  ); };
  const moneyHeads = isWork ? [{ label: 'Research Work charge', right: true }, { label: '' }]
    : [{ label: 'Admission fee', right: true }, { label: 'Paid', right: true }, { label: 'Balance', right: true }, { label: '' }];
  const arrow = <td className="px-2 py-3 text-slate-300"><ChevronRight className="h-4 w-4" /></td>;
  const rowClass = 'cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-teal-50/40';
  const nothing = (title, about) => <PhdEmpty icon={CalendarClock} title={filtering ? 'No results found' : title} about={filtering ? 'Change the search or the centre' : about} />;

  return (
    <div className="space-y-5">
      <PhdPageHead title="Timeline" embedded={embedded}
        about="Each scholar stands under the phase that is running today. The admission has 4 phases, the Research Work has its own 2 phases." />

      <div role="tablist" aria-label="Which timeline" className="inline-flex w-full gap-1 rounded-xl border border-slate-200 bg-white p-1 sm:w-auto">
        {KINDS.map(k => {
          const on = kind === k.key;
          const Icon = k.icon;
          return (
            <button key={k.key} type="button" role="tab" aria-selected={on} onClick={() => { setKind(k.key); setTab('board'); }}
              className={`inline-flex h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 ${k.focus} ${on ? k.on : 'text-slate-700 hover:bg-slate-100'}`}>
              <Icon className="h-4 w-4 shrink-0" />{k.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-3">
        <PhdTabs work={isWork} label="PhD timeline" tabs={tabs} value={tab} onChange={setTab} loading={!data} />
        <PhdFilters search={search} onSearch={setSearch} label="Search the PhD timeline" placeholder="Search by scholar, phone, subject or centre…"
          centres={centres} centre={centre} onCentre={setCentre} />
      </div>

      {!data ? <PhdLoading /> : tab === 'board' ? (
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-3">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${isWork ? 'bg-violet-50 text-violet-700' : 'bg-teal-50 text-teal-700'}`}>{isWork ? <ClipboardList className="h-4 w-4" /> : <GraduationCap className="h-4 w-4" />}</span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">{isWork ? 'Research Work timeline' : 'Admission timeline'}</h2>
                <p className="text-xs text-slate-500">{isWork ? '2 phases, apart from the admission' : '4 phases. 5 days after Phase 4 an unpaid admission is cancelled automatically.'}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium tabular-nums text-slate-700">{onBoard.length} scholar{onBoard.length === 1 ? '' : 's'} in a phase</span>
              {waiting.length > 0 && (
                <button type="button" onClick={() => setTab('make')} className="rounded-full bg-amber-100 px-2.5 py-1 font-semibold tabular-nums text-amber-800 hover:bg-amber-200">
                  {waiting.length} timeline{waiting.length === 1 ? '' : 's'} to make
                </button>
              )}
              {cancelSoon > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 font-semibold tabular-nums text-red-700">
                  <AlertTriangle className="h-3.5 w-3.5" />{cancelSoon} auto-cancel within {SOON_DAYS} days
                </span>
              )}
            </div>
          </header>

          <div className={`grid gap-3 p-4 sm:grid-cols-2 ${isWork ? '' : 'xl:grid-cols-4'}`}>
            {PHD_PHASE_STYLES.slice(0, phaseCount).map(stage => {
              const list = inPhase(stage.no);
              return (
                <div key={stage.no} className={`flex min-h-[26rem] min-w-0 flex-col rounded-lg border border-t-[3px] xl:h-[calc(100vh-17rem)] ${stage.col} ${stage.top}`}>
                  <div className="flex items-start justify-between gap-2 px-3 pb-2 pt-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-base font-semibold text-slate-900">
                        <span className={`h-2.5 w-2.5 rounded-full ${stage.dot}`} />Phase {stage.no}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-slate-500">{isWork && stage.no === phaseCount ? 'Last phase' : stage.hint}</div>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${stage.pill}`}>{list.length}</span>
                  </div>
                  <div className="flex-1 space-y-2 overflow-y-auto px-3 pb-3">
                    {list.length === 0 ? (
                      <div className={`flex h-full min-h-40 flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-xs ${stage.empty}`}>
                        <CheckCircle2 className="h-4 w-4" />{filtering ? 'No match here' : `No scholar in Phase ${stage.no}`}
                      </div>
                    ) : list.map(s => { const Item = isWork ? WorkCard : PhaseCard; return <Item key={s._id} s={s} stage={stage} onOpen={setOpenId} />; })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : tab === 'make' ? (
        waiting.length === 0 ? nothing('No timeline is waiting to be made', isWork ? 'A scholar shows here when the centre applies for Research Work, until its timeline is made' : 'A scholar shows here when the centre submits the admission, until its timeline is made') : (
          <PhdTable heads={[{ label: 'Scholar and centre' }, { label: 'Admission' }, { label: isWork ? 'Asked on' : 'Submitted on' }, ...moneyHeads]}>
            {waiting.map(s => {
              const st = phdStatus(s.status);
              const came = (isWork && s.phdWork?.appliedAt) || s.submittedAt;
              const waited = phdDaysSince(came);
              return (
                <tr key={s._id} onClick={() => setOpenId(s._id)} className={rowClass}>
                  <PhdNameCell scholar={s} onOpen={setOpenId} line={s.subject ? `PhD in ${s.subject}` : ''} />
                  <td className="px-4 py-3">
                    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="whitespace-nowrap text-slate-800">{phdDate(came)}</div>
                    {came && <div className={`text-xs font-medium ${waited >= 2 ? 'text-amber-700' : 'text-slate-500'}`}>{waited <= 0 ? 'Today' : `${days(waited)} ago`}</div>}
                  </td>
                  {money(s)}
                  <td className="px-4 py-3 text-right">
                    <button type="button" onClick={e => { e.stopPropagation(); setMaking(coordinator); setOpenId(s._id); }}
                      className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${coordinator ? (isWork ? 'bg-violet-700 text-white hover:bg-violet-800' : 'bg-teal-700 text-white hover:bg-teal-800') : 'border border-slate-300 text-slate-800 hover:bg-slate-50'}`}>
                      {coordinator ? 'Make timeline' : 'Open'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </PhdTable>
        )
      ) : tab === 'upcoming' ? (
        upcoming.length === 0 ? nothing('Every timeline has started', 'A timeline whose start date is later shows here until that day') : (
          <PhdTable heads={[{ label: 'Scholar and centre' }, { label: 'Phase 1 starts' }, ...moneyHeads]}>
            {upcoming.map(s => (
              <tr key={s._id} onClick={() => setOpenId(s._id)} className={rowClass}>
                <PhdNameCell scholar={s} onOpen={setOpenId} line={s.subject ? `PhD in ${s.subject}` : ''} />
                <td className="px-4 py-3">
                  <div className="whitespace-nowrap text-slate-800">{phdDate(timelineOf(s).startDate)}</div>
                  <div className="text-xs text-slate-500">in {days(nowOf(s).daysLeft)} · {phaseCount} phases of {timelineOf(s).phaseDays} days</div>
                </td>
                {money(s)}{arrow}
              </tr>
            ))}
          </PhdTable>
        )
      ) : tab === 'over' ? (
        over.length === 0 ? nothing(`No scholar is past Phase ${phaseCount}`, `A scholar shows here when all ${phaseCount} phases are over`) : (
          <PhdTable heads={[{ label: 'Scholar and centre' }, { label: 'Last phase ended' }, ...(isWork ? [] : [{ label: 'What happens' }]), ...moneyHeads]}>
            {over.map(s => (
              <tr key={s._id} onClick={() => setOpenId(s._id)} className={rowClass}>
                <PhdNameCell scholar={s} onOpen={setOpenId} line={s.subject ? `PhD in ${s.subject}` : ''} />
                <td className="whitespace-nowrap px-4 py-3 text-slate-800">{phdDate(timelineOf(s).phases.at(-1).endDate)}</td>
                {!isWork && <td className="px-4 py-3">
                  {notSent(s) ? <NotSent /> : s.fees?.due > 0
                    ? <span className="whitespace-nowrap rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-semibold text-white">{s.timelineNow.cancelInDays > 0 ? `Auto-cancel in ${days(s.timelineNow.cancelInDays)}` : 'Auto-cancel today'}</span>
                    : <span className="whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">Fee complete</span>}
                  {willCancel(s) && <div className="mt-1 text-xs text-slate-500">on {phdDate(s.timeline.cancelOn)}</div>}
                </td>}
                {money(s)}{arrow}
              </tr>
            ))}
          </PhdTable>
        )
      ) : (
        cancelled.length === 0 ? nothing('No admission was cancelled automatically', 'An admission whose fee is not complete 5 days after Phase 4 shows here') : (
          <PhdTable heads={[{ label: 'Scholar and centre' }, { label: 'Cancelled on' }, { label: 'Why' }, ...moneyHeads]}>
            {cancelled.map(s => (
              <tr key={s._id} onClick={() => setOpenId(s._id)} className={rowClass}>
                <PhdNameCell scholar={s} onOpen={setOpenId} line={s.subject ? `PhD in ${s.subject}` : ''} />
                <td className="whitespace-nowrap px-4 py-3 text-slate-800">{phdDate(s.cancelledAt)}</td>
                <td className="max-w-80 px-4 py-3"><div className="line-clamp-3 text-sm text-red-700" title={s.cancelReason}>{s.cancelReason || '—'}</div></td>
                {money(s)}{arrow}
              </tr>
            ))}
          </PhdTable>
        )
      )}
    </div>
  );
}
