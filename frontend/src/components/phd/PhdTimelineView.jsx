import { AlertTriangle, Check, CheckCircle2 } from 'lucide-react';
import { phdDate, rupee } from '@/lib/phd';

// A scholar's work and payment timeline: the 4 phases with their dates, the documents and the money to take in each,
// and the day the admission is cancelled automatically when the fee is not complete.
// now: where it stands today ({ phase: 0 not started | 1–4 | 5 all over, daysLeft, cancelInDays }), from the server.
export function PhdTimelineView({ timeline, now, fees, cancelled = false }) {
  if (!timeline?.phases?.length) return null;
  const at = cancelled ? -1 : now?.phase ?? 0;
  const total = timeline.phases.reduce((n, p) => n + (p.amount || 0), 0);
  const due = fees?.due || 0;
  const last = timeline.phases[timeline.phases.length - 1];
  const inDays = now?.cancelInDays ?? 0;
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        {timeline.phases.length} phases of {timeline.phaseDays} days · {phdDate(timeline.startDate)} to {phdDate(last.endDate)} · {rupee(total)} to take in all
      </p>
      <ol className="space-y-2">
        {timeline.phases.map(p => {
          const over = at > p.no;
          const running = at === p.no;
          return (
            <li key={p.no} aria-current={running ? 'step' : undefined}
              className={`rounded-lg border px-3 py-2.5 ${running ? 'border-teal-600 bg-white ring-1 ring-teal-600' : over ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white'}`}>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <div className="text-sm">
                  <span className="font-semibold text-teal-800">Phase {p.no}</span>
                  <span className="text-slate-500"> · {phdDate(p.startDate)} to {phdDate(p.endDate)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums text-slate-800">{rupee(p.amount)}</span>
                  {over && <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700"><Check className="h-3 w-3" />Over</span>}
                  {running && <span className="rounded-full bg-teal-700 px-2 py-0.5 text-xs font-semibold text-white">Now · {now.daysLeft} day{now.daysLeft === 1 ? '' : 's'} left</span>}
                  {!over && !running && !cancelled && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">Not started</span>}
                </div>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {p.documents?.length ? <>Documents to take: <span className="font-medium text-slate-800">{p.documents.join(', ')}</span></> : 'No document to take in this phase'}
              </p>
            </li>
          );
        })}
      </ol>
      {!cancelled && (due > 0 ? (
        <p className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs font-medium ${at === 5 ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {at === 5 ? `All phases are over and ${rupee(due)} is still to come. ` : ''}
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
