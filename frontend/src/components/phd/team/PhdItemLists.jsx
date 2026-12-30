import { Check, Loader2, Trash2 } from 'lucide-react';
import { PHD_LISTS, PHD_REPORTS, PHD_REPORT_STAGE, phdDate, phdDemandFill, phdItemsCount } from '@/lib/phd';
import { PhdSoftCopy } from '../requests/PhdAskWay';
import { PhdDemandFiles } from '../PhdDemandFiles';
import { PhdCard } from './PhdScholarParts';

// how much of a list is ticked: "3 of 8 received" with a bar
export function PhdItemsProgress({ list, items, className = '' }) {
  const { done, total } = phdItemsCount(items);
  if (!total) return <span className="text-xs text-slate-500">Nothing in the list</span>;
  const all = done === total;
  return (
    <div className={className}>
      <div className="whitespace-nowrap text-sm text-slate-700"><span className={`font-semibold tabular-nums ${all ? 'text-emerald-700' : 'text-slate-900'}`}>{done} of {total}</span> {PHD_LISTS[list].done.toLowerCase()}</div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${all ? 'bg-emerald-600' : 'bg-teal-600'}`} style={{ width: `${(done / total) * 100}%` }} />
      </div>
    </div>
  );
}

// A list with its ticks. Items that belong to a phase stand under their heading ("In Phase 1"), the ones added for this
// student only come after them. canEdit: PhD Inventory ticks, and removes what was added; else only shown.
// busy: the _id being saved; extra(item): what stands beside an item, such as the button of its letter; fill(item): what is
// written under its name (the guide and the topics from the TF Panel). item.locked: the TF Panel's work, not ticked here; what
// it uploaded (item.file, item.link) stands beside the line; under(item): what stands under the whole line, such as where its soft copy is
export function PhdItemRows({ items = [], ...rest }) {
  const phases = [...new Set(items.map(i => i.phase).filter(Boolean))].sort((a, b) => a - b);
  if (!phases.length) return <Rows items={items} {...rest} />;
  const others = items.filter(i => !i.phase);
  const groups = [...phases.map(n => [`In Phase ${n}`, items.filter(i => i.phase === n)]), ...(others.length ? [['Added for this student', others]] : [])];
  return groups.map(([title, group]) => {
    const { done, total } = phdItemsCount(group);
    return (
      <section key={title} aria-label={title} className="border-b border-slate-200 last:border-0">
        <h3 className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-2 text-sm font-semibold text-teal-800">
          {title}<span className={`text-xs font-semibold tabular-nums ${done === total ? 'text-emerald-700' : 'text-slate-500'}`}>{done} of {total}</span>
        </h3>
        <Rows items={group} {...rest} />
      </section>
    );
  });
}

function Rows({ list, items, canEdit = false, busy = '', onTick, onRemove, extra, fill, under }) {
  const words = PHD_LISTS[list];
  return (
    <ul className="divide-y divide-slate-100">
      {items.map(item => {
        const filled = fill?.(item);
        const box = (
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${item.done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white'}`}>
            {busy === item._id ? <Loader2 className={`h-3.5 w-3.5 animate-spin ${item.done ? '' : 'text-slate-500'}`} /> : item.done && <Check className="h-4 w-4" strokeWidth={3} />}
          </span>
        );
        const text = (
          <span className="min-w-0 flex-1">
            <span className="block break-words text-sm font-medium text-slate-900">{item.name}</span>
            {filled?.lines.map(([label, text]) => (
              <span key={label} className="block break-words text-sm text-slate-700">{label && <span className="text-slate-500">{label}: </span>}{text}</span>
            ))}
            {item.scheduledDate && <span className="block text-xs text-slate-600">Scheduled for {phdDate(item.scheduledDate)}</span>}
            <span className={`block text-xs ${item.done ? 'text-emerald-700' : 'text-slate-500'}`}>
              {item.done ? `${words.done} on ${phdDate(item.doneAt)}${item.doneBy?.name ? ` · ${item.doneBy.name}` : ''}` : item.locked ? 'The TF Panel is getting it made' : filled?.left || words.notDone}
            </span>
            {item.hardCopy && <span className="block text-xs text-slate-600">{item.hardCopy.receivedAt ? `Hard copy received on ${phdDate(item.hardCopy.receivedAt)}` : `Hard copy sent for on ${phdDate(item.hardCopy.sentAt)}, not received yet`}</span>}
          </span>
        );
        return (
          <li key={item._id} className="flex flex-wrap items-center">
            {canEdit && !item.locked ? (
              <button type="button" role="checkbox" aria-checked={!!item.done} aria-label={`${item.name}: ${words.done.toLowerCase()}`} disabled={!!busy} onClick={() => onTick(item)}
                className="flex min-w-0 flex-1 items-center gap-3 px-5 py-3 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600">{box}{text}</button>
            ) : <div className="flex min-w-0 flex-1 items-center gap-3 px-5 py-3">{box}{text}</div>}
            <PhdDemandFiles item={item} className="w-full pb-3 pl-14 pr-4 sm:w-auto sm:py-2 sm:pl-0" />
            {extra?.(item)}
            {canEdit && !item.done && !item.fixed && !item.locked && (
              <button type="button" onClick={() => onRemove(item)} disabled={!!busy} aria-label={`Remove ${item.name}`} title="Remove"
                className="mr-3 rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"><Trash2 className="h-4 w-4" /></button>
            )}
            {under && <div className="w-full pb-3 pl-14 pr-5 empty:hidden">{under(item)}</div>}
          </li>
        );
      })}
    </ul>
  );
}

// Shodhganga and the periodic report are made only on a request with a payment: where that request is, under their line
function ReportNote({ scholar, item }) {
  if (!PHD_REPORTS.some(([key]) => key === item._id)) return null;
  const request = (scholar.reportRequests || []).find(r => r.items.some(i => i.item === item._id));
  if (!request && item.done) return null;
  const stage = request && PHD_REPORT_STAGE[request.stage];
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
      {request ? <><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4 ${stage.color}`}>{stage.label}</span>Requested by the PhD Coordinator on {phdDate(request.askedAt)}</>
        : 'Only on request, with its own charge. Not requested for this student.'}
    </div>
  );
}

// Both lists on the student's page, to look at; aside: the button that opens them in PhD Inventory. Under a deliverable: where its
// soft copy is (requested, verified, sent to the centre)
export function PhdItemsOverview({ scholar, aside }) {
  return (
    <div className="space-y-3">
      {aside && <div className="flex justify-end">{aside}</div>}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {Object.entries(PHD_LISTS).map(([list, words]) => {
          const items = scholar[list] || [];
          const { done, total } = phdItemsCount(items);
          return (
            <PhdCard key={list} title={words.label} about={words.about} flush
              aside={total > 0 && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${done === total ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>{done} of {total}</span>}>
              {total ? <PhdItemRows list={list} items={items} fill={list === 'demands' ? item => phdDemandFill(scholar, item) : undefined}
                under={item => (list === 'demands' ? <ReportNote scholar={scholar} item={item} /> : <PhdSoftCopy student={scholar} item={item} />)} /> : <p className="px-5 py-8 text-center text-sm text-slate-500">Nothing in the list yet</p>}
            </PhdCard>
          );
        })}
      </div>
    </div>
  );
}
