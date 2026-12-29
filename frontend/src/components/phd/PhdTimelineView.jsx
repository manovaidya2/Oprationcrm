import { AlertTriangle, Check, CheckCircle2 } from 'lucide-react';
import { phdDate, rupee } from '@/lib/phd';

const TONE = {
  admission: { name: 'text-teal-800', running: 'border-teal-600 ring-1 ring-teal-600', now: 'bg-teal-700', dot: 'bg-teal-700 text-white', line: 'bg-teal-200' },
  work:      { name: 'text-violet-800', running: 'border-violet-600 ring-1 ring-violet-600', now: 'bg-violet-700', dot: 'bg-violet-700 text-white', line: 'bg-violet-200' },
};

// The phases of a timeline with their dates, and the phase that is running today. Documents and money are not tied to a phase.
//  - the admission's timeline: 4 phases, and the day the admission is cancelled when the fee is not complete
//  - the Research Work's timeline (work): 2 phases; it cancels nothing
// now: where it stands today ({ phase, over, daysLeft, cancelInDays }), from the server.
export function PhdTimelineView({ timeline, now, fees, work = false, cancelled = false }) {
  if (!timeline?.phases?.length) return null;
  const tone = work ? TONE.work : TONE.admission;
  const at = cancelled ? -1 : now?.phase ?? 0;
  const allOver = !cancelled && !!now?.over;
  const due = fees?.due || 0;
  const last = timeline.phases[timeline.phases.length - 1];
  const inDays = now?.cancelInDays ?? 0;
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-3 gap-x-6 gap-y-3 text-sm">
        <div><dt className="text-xs text-slate-500">Starts</dt><dd className="font-semibold text-slate-900">{phdDate(timeline.startDate)}</dd></div>
        <div><dt className="text-xs text-slate-500">Ends</dt><dd className="font-semibold text-slate-900">{phdDate(last.endDate)}</dd></div>
        <div><dt className="text-xs text-slate-500">Each phase</dt><dd className="font-semibold text-slate-900">{timeline.phaseDays} days</dd></div>
      </dl>
      <ol>
        {timeline.phases.map((p, i) => {
          const over = at > p.no;
          const running = at === p.no;
          const isLast = i === timeline.phases.length - 1;
          // the line runs beside the row, above and below its number: never over it, whatever the height of the row
          const line = done => `w-0.5 flex-1 ${done ? tone.line : 'bg-slate-200'}`;
          return (
            <li key={p.no} aria-current={running ? 'step' : undefined} className="flex gap-3">
              <div className="flex w-7 shrink-0 flex-col items-center">
                <span aria-hidden="true" className={i === 0 ? 'flex-1' : line(at > p.no - 1)} />
                <span className={`my-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${over || running ? tone.dot : 'bg-slate-100 text-slate-600'}`}>
                  {over ? <Check className="h-3.5 w-3.5" /> : p.no}
                </span>
                <span aria-hidden="true" className={isLast ? 'flex-1' : line(over)} />
                {!isLast && <span aria-hidden="true" className={`h-3 w-0.5 ${over ? tone.line : 'bg-slate-200'}`} />}
              </div>
              <div className={`${isLast ? '' : 'mb-3'} flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border px-4 py-3 text-sm ${running ? `bg-white ${tone.running}` : over ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white'}`}>
                <div>
                  <span className={`font-semibold ${tone.name}`}>Phase {p.no}</span>
                  <span className="text-slate-600"> · {phdDate(p.startDate)} to {phdDate(p.endDate)}</span>
                </div>
                {over && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700">Over</span>}
                {running && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold text-white ${tone.now}`}>Now · {now.daysLeft} day{now.daysLeft === 1 ? '' : 's'} left</span>}
                {!over && !running && !cancelled && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">Not started</span>}
              </div>
            </li>
          );
        })}
      </ol>
      {!work && !cancelled && (due > 0 ? (
        <p className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs font-medium ${allOver ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {allOver ? `All phases are over and ${rupee(due)} is still to come. ` : ''}
            If the fee is not complete, this admission is cancelled automatically on {phdDate(timeline.cancelOn)}
            {inDays > 0 ? ` (in ${inDays} day${inDays === 1 ? '' : 's'})` : ' (today)'}: 5 days after the last phase.
          </span>
        </p>
      ) : (
        <p className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />The fee is complete, so this admission is not cancelled automatically.
        </p>
      ))}
    </div>
  );
}
