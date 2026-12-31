import { BadgeCheck, ChevronRight, MessageCircle, Send } from 'lucide-react';
import { PHD_ASK_PLACE, PHD_CHECK_STATES, phdAskOf, phdAskPlace, phdDate, phdDateTime, phdShortTime } from '@/lib/phd';

// the way of a request for a deliverable, step after step: what is done with its time, what is still to come as a dashed tag
const WAY = [
  { key: 'requested', icon: Send,          done: 'Requested',      at: r => r.requestedAt, by: r => r.requestedBy, box: 'border-slate-200 bg-slate-50' },
  { key: 'verified',  icon: BadgeCheck,    done: 'Verified',       at: r => r.verifiedAt,  by: r => r.verifiedBy,  box: 'border-emerald-200 bg-emerald-50', todo: 'PhD Accountant verifies' },
  { key: 'sent',      icon: MessageCircle, done: 'Sent to centre', at: r => r.sentAt,      by: r => r.sentBy,      box: 'border-teal-300 bg-teal-50',       todo: 'Send to centre on WhatsApp' },
];
const tag = 'inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] leading-4';
const chip = 'whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4';

// doneOnly: without what is still to come (a narrow place, where a chip beside it says where the request is)
export function PhdAskWay({ request, doneOnly = false }) {
  const steps = doneOnly ? WAY.filter(step => step.at(request)) : WAY;
  return (
    <ol aria-label="The way of this soft copy request" className="flex flex-wrap items-center gap-x-1 gap-y-1.5">
      {steps.map((step, i) => {
        const { key, icon: Icon, done, todo, at, by, box } = step;
        const when = at(request);
        const typed = key === 'sent';   // with its time: it is typed by hand
        return (
          <li key={key} className="flex items-center gap-1">
            {when ? (
              <span title={`${done}${by(request) ? ` by ${by(request)}` : ''}, ${phdDateTime(when)}${typed && request.sentMarkedAt ? `. Marked here ${phdDateTime(request.sentMarkedAt)}` : ''}`} className={`${tag} text-slate-700 ${box}`}>
                <Icon aria-hidden="true" className="h-3 w-3 shrink-0" /><span className="font-semibold text-slate-900">{done}</span>{typed ? phdShortTime(when) : phdDate(when)}
              </span>
            ) : <span className={`${tag} border-dashed border-slate-300 bg-white text-slate-500`}><Icon aria-hidden="true" className="h-3 w-3 shrink-0" />{todo}</span>}
            {i < steps.length - 1 && <ChevronRight aria-hidden="true" className="h-3 w-3 shrink-0 text-slate-400" />}
          </li>
        );
      })}
    </ol>
  );
}

// The soft copy of a deliverable under its line, for the PhD Accountant, Admin and PhD Inventory: the PhD Coordinator asked for it
// (student.coordinatorRequests), the PhD Accountant verified it, the PhD Coordinator sent it to the centre on WhatsApp. It follows
// every change by itself. Nothing is shown for a deliverable that was not asked for
export function PhdSoftCopy({ student, item, className = '' }) {
  const request = phdAskOf(student, String(item._id));
  if (!request) return null;
  const place = PHD_ASK_PLACE[phdAskPlace(request)];
  return (
    <div className={`flex flex-wrap items-center gap-x-2 gap-y-1.5 ${className}`}>
      <span className="text-xs font-semibold text-slate-600">Soft copy</span>
      <span className={`${chip} ${place.color}`}>{place.label}</span>
      {request.changed && <span className={`${chip} ${PHD_CHECK_STATES.changed.color}`}>{PHD_CHECK_STATES.changed.label}</span>}
      <PhdAskWay request={request} doneOnly />
    </div>
  );
}
