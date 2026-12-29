import { CalendarClock, ClipboardList, GraduationCap } from 'lucide-react';
import { PHD_WORK_STAGE, phdPhaseText, phdStatus, phdWorkPastCoordinator, rupee } from '@/lib/phd';

const LOOK = {
  admission: { on: 'border-teal-700 ring-1 ring-teal-700', icon: 'bg-teal-700 text-white', idle: 'bg-teal-50 text-teal-700', make: 'bg-teal-700 text-white hover:bg-teal-800', foot: 'bg-teal-50/70', focus: 'focus-visible:ring-teal-600', mark: 'text-teal-800' },
  work:      { on: 'border-violet-700 ring-1 ring-violet-700', icon: 'bg-violet-700 text-white', idle: 'bg-violet-50 text-violet-700', make: 'bg-violet-700 text-white hover:bg-violet-800', foot: 'bg-violet-50/70', focus: 'focus-visible:ring-violet-600', mark: 'text-violet-800' },
};

function AreaCard(props) {
  const { kind, icon: Icon, title, line, chip, on, onOpen, timeline, now, canMake, onMake, off = false } = props;
  const look = LOOK[kind];
  const made = !!timeline?.startDate;
  return (
    <div className={`flex flex-col overflow-hidden rounded-2xl border bg-white ${on ? look.on : 'border-slate-200'}`}>
      <button type="button" role="tab" aria-selected={on} disabled={off} onClick={onOpen}
        className={`flex flex-1 items-start gap-3 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset ${look.focus} ${off ? 'cursor-default' : on ? '' : 'hover:bg-slate-50'}`}>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${off ? 'bg-slate-100 text-slate-400' : on ? look.icon : look.idle}`}><Icon className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`text-base font-semibold ${off ? 'text-slate-500' : 'text-slate-900'}`}>{title}</span>{chip}
          </span>
          <span className="mt-0.5 block text-sm text-slate-600">{line}</span>
        </span>
        {!off && <span className={`shrink-0 text-xs font-semibold ${on ? look.mark : 'text-slate-500'}`}>{on ? 'Open now' : 'Open'}</span>}
      </button>
      {!off && (
        <div className={`flex min-h-12 items-center justify-between gap-3 border-t border-slate-100 px-4 py-2 ${on ? look.foot : 'bg-slate-50/70'}`}>
          <span className="flex items-center gap-1.5 text-xs text-slate-700"><CalendarClock className="h-3.5 w-3.5 shrink-0 text-slate-500" />Timeline: <span className="font-semibold">{made ? phdPhaseText(timeline, now) : 'not made'}</span></span>
          {canMake && !made && (
            <button type="button" onClick={onMake} className={`h-8 shrink-0 rounded-lg px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${look.focus} ${look.make}`}>Make timeline</button>
          )}
        </div>
      )}
    </div>
  );
}

// The two sides of a scholar, kept apart: the admission and the Research Work. Each has its own fee and its own timeline.
export function PhdAreaSwitch({ scholar, area, onArea, canMake, onMake }) {
  const fees = scholar.fees || {};
  const work = scholar.phdWork || {};
  const st = phdStatus(scholar.status);
  // a Research Work payment is checked once its request is sent on to the PhD Accountant; before that the card says where the request is
  const workWaiting = phdWorkPastCoordinator(scholar) ? (scholar.payments || []).filter(p => p.purpose === 'work' && p.status === 'pending').length : 0;
  const workStage = scholar.workStage !== 'forwarded' && scholar.status !== 'Cancelled' ? PHD_WORK_STAGE[scholar.workStage] : null;
  return (
    <div role="tablist" aria-label="Admission or Research Work" className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <AreaCard kind="admission" icon={GraduationCap} title="Admission" on={area === 'admission'} onOpen={() => onArea('admission')}
        chip={<span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>}
        line={<><span className="font-semibold tabular-nums text-slate-900">{rupee(fees.paid)}</span> paid of {rupee(fees.total)} admission fee</>}
        timeline={scholar.timeline} now={scholar.timelineNow} canMake={canMake} onMake={() => onMake('admission')} />
      <AreaCard kind="work" icon={ClipboardList} title="Research Work" on={area === 'work'} onOpen={() => onArea('work')} off={!work.selected}
        chip={workWaiting > 0 ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{workWaiting} payment{workWaiting === 1 ? '' : 's'} to check</span>
          : workStage && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${workStage.color}`}>{workStage.label}</span>}
        line={work.selected ? <><span className="font-semibold tabular-nums text-slate-900">{rupee(fees.work?.paid)}</span> paid of {rupee(work.fee)} Research Work charge</> : 'The centre has not asked for Research Work'}
        timeline={scholar.workTimeline} now={scholar.workTimelineNow} canMake={canMake} onMake={() => onMake('work')} />
    </div>
  );
}
