import { useState } from 'react';
import { Check, PackageCheck, Printer, Send, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { phdTfApi } from '@/lib/api';
import { PHD_RWC_DAYS, phdDate, phdDateTime, phdDayInput, phdTfReady, phdTfStep } from '@/lib/phd';
import { PHD_TF_SEND } from '@/lib/phdTfSend';
import { useNow } from '@/lib/useNow';
import { PhdCard } from '@/components/phd/team/PhdScholarParts';
import { PhdCountdown } from '@/components/phd/rwc/PhdCountdown';
import { PhdDemandFiles } from '../PhdDemandFiles';
import { PhdNoteDialog } from './PhdNoteDialog';
import { PhdTfSend } from './PhdTfSend';
import { PhdWorkTrail } from './PhdWorkHistory';
import { PhdTfFill } from './PhdTfFill';

const btn = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';
const outline = 'border border-violet-300 bg-white text-violet-800 hover:bg-violet-50';
const small = 'min-h-9 px-3 py-1.5 text-xs';
const undoLook = 'text-xs font-semibold text-slate-600 underline underline-offset-2 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600';
const by = name => (name ? ` · ${name}` : '');
const dayOver = (d, now) => !!d && phdDayInput(d) < phdDayInput(now);   // the publishers have whole days

// what stands under the name of a demand
function About({ w, scholar, now }) {
  const step = phdTfStep(w);
  if (w.state === 'empty') return <p className="text-sm text-slate-600">{w.askedAt ? `Requested for this student, sent to you on ${phdDate(w.askedAt)}` : !w.auto ? 'Empty' : w.item === 'topics' ? 'Filled by itself when all three topics are confirmed' : 'Filled by itself when the guide name is confirmed'}</p>;
  if (w.state === 'filled') return <p className="text-sm text-emerald-800">{(w.auto && { orcid_id: scholar.work.orcidId, guide: scholar.guideName, topics: phdTfReady(scholar).topics && 'All three topics are confirmed' }[w.item]) || `${w.filledAt && (w.file || w.link) ? 'Uploaded' : 'Marked'} on ${phdDate(w.filledAt || w.doneAt)}${by(w.doneBy)}`}</p>;
  const late = w.state === 'publisher' && dayOver(w.publisher.dueAt, now);
  return (
    <div className="space-y-1">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-700">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${step.color}`}>{step.label}</span>{phdDateTime(step.at)}
      </p>
      {w.state === 'publisher' && <p className={`text-xs ${late ? 'font-semibold text-red-700' : 'text-slate-600'}`}>{late ? 'Late. It was expected by' : 'Expected by'} {phdDate(w.publisher.dueAt)}</p>}
    </div>
  );
}

function Row({ w, scholar, now, onFill, onUndo }) {
  const live = !scholar.cancelled;
  const copyLate = w.printer && !w.printer.receivedAt && dayOver(w.printer.dueAt, now);
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-3 px-5 py-4">
      <span aria-hidden="true" className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${w.done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white'}`}>{w.done && <Check className="h-4 w-4" strokeWidth={3} />}</span>
      <div className="min-w-0 flex-1 basis-56 space-y-1.5">
        <h3 className="break-words text-sm font-semibold text-slate-900">{w.name}{w.done && <span className="sr-only"> (filled)</span>}</h3>
        <About w={w} scholar={scholar} now={now} />
        <PhdDemandFiles item={w} />
        {w.printer && (
          <p className={`flex items-start gap-1.5 text-xs ${copyLate ? 'font-semibold text-red-700' : 'text-slate-700'}`}>
            <Printer className="mt-px h-3.5 w-3.5 shrink-0" />
            <span>{w.printer.receivedAt ? `Hard copy received on ${phdDateTime(w.printer.receivedAt)}` : `Hard copy with Publisher 2 since ${phdDateTime(w.printer.sentAt)}. ${copyLate ? 'Late. It was expected by' : 'Expected by'} ${phdDate(w.printer.dueAt)}`}{live && <button type="button" onClick={() => onUndo(w, 'printer')} className={`ml-2 ${undoLook}`}>Undo</button>}</span>
          </p>
        )}
        {w.rwc?.steps.some(s => s.type === 'whatsapp') && <PhdWorkTrail rwc={w.rwc} />}
      </div>
      {live && !w.auto && w.state !== 'rwc' && (
        <div className="flex w-full flex-wrap items-center gap-3 pl-10 sm:w-auto sm:pl-0">
          {w.state === 'empty' && <button type="button" onClick={() => onFill(w)} className={`${btn} ${small} ${outline}`}><Upload className="h-3.5 w-3.5" />Upload or mark</button>}
          {w.state === 'approved' && <button type="button" onClick={() => onFill(w)} className={`${btn} ${small} bg-emerald-700 text-white hover:bg-emerald-800`}><Upload className="h-3.5 w-3.5" />Upload final PDF</button>}
          {w.state === 'publisher' && <><button type="button" onClick={() => onUndo(w, 'publisher')} className={undoLook}>Undo</button><button type="button" onClick={() => onFill(w)} className={`${btn} ${small} bg-emerald-700 text-white hover:bg-emerald-800`}><PackageCheck className="h-3.5 w-3.5" />Mark received</button></>}
          {w.state === 'filled' && <>{w.filledAt && !w.printer && <button type="button" onClick={() => onUndo(w, 'fill')} className={undoLook}>Undo</button>}<button type="button" onClick={() => onFill(w)} className={`${btn} ${small} ${outline}`}>{w.file || w.link ? 'Change' : 'Add file'}</button></>}
        </div>
      )}
    </li>
  );
}

const UNDO = {
  fill:      { title: 'Take the mark off', about: w => `${w.name}: the tick${w.file || w.link ? ' and what is uploaded go' : ' goes'}, here and in PhD Inventory.` },
  publisher: { title: 'Not sent to Publisher 1', about: w => `${w.name}: the mark "sent to Publisher 1" is taken off.` },
  printer:   { title: 'Undo the hard copy mark', about: w => `${w.name}: ${w.printer?.receivedAt ? 'it is marked as not received yet.' : 'it is marked as not sent for a hard copy.'}` },
};

// one part of the demands, with its buttons
function Group({ title, about, aside, children }) {
  return (
    <section className="overflow-hidden border-t border-slate-200 first:border-t-0 last:rounded-b-2xl">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 bg-slate-50 px-5 py-3.5">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="mt-0.5 text-xs text-slate-600">{about}</p>
        </div>
        {aside && <div className="flex flex-wrap items-center gap-2">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

// The student's demands at the TF Panel: the list of PhD Inventory (Shodhganga and the periodic report only when they are requested). What is ticked is filled. Four of them go to the Research
// Work Coordinator together, as one request; the rest is the TF Panel's own work (some of it is made by Publisher 1), and any
// empty one can be uploaded or marked here. The filled ones go to Publisher 2 for the hard copies. unsaved: topics or meeting are typed and not saved. onChange(request): the fresh request
export function PhdTfDemands({ scholar, unsaved, onChange }) {
  const [asking, setAsking] = useState('');      // the checklist that is open
  const [filling, setFilling] = useState('');    // the demand whose window is open
  const [undoing, setUndoing] = useState(null);  // { w, what }
  const now = useNow(60000);
  const { list } = scholar.work;
  const ready = phdTfReady(scholar);
  const filled = list.filter(w => w.done).length;
  const any = what => list.some(PHD_TF_SEND[what].can);
  const left = !any('rwc') ? '' : !ready.topics ? 'Fill all three topics and the guide name, and confirm them, before you send to the Research Work Coordinator.'
    : !ready.meeting ? 'Mark the meeting before you send to the Research Work Coordinator.'
      : unsaved ? 'Save the topics, guide and meeting before you send to the Research Work Coordinator.' : '';
  const live = !scholar.cancelled;
  // the request with the Research Work Coordinator: what is still to be done there, and until when
  const there = live ? list.filter(w => w.state === 'rwc' && !w.rwc.doneAt) : [];
  const dueAt = there.map(w => w.rwc.dueAt).filter(Boolean).sort()[0];
  const copies = list.filter(w => w.printer);
  const rows = works => <ul className="divide-y divide-slate-100 border-t border-slate-100">{works.map(w => <Row key={w.item} w={w} scholar={scholar} now={now} onFill={x => setFilling(x.item)} onUndo={(x, what) => setUndoing({ w: x, what })} />)}</ul>;
  const open = list.find(w => w.item === filling);
  return (
    <PhdCard flush title="Demands" about="What you upload shows in PhD Inventory by itself. Shodhganga and the periodic report are here only when they are requested for this student."
      aside={(
        <div className="w-40">
          <div className="text-right text-sm text-slate-700"><span className={`font-semibold tabular-nums ${filled === list.length ? 'text-emerald-700' : 'text-slate-900'}`}>{filled} of {list.length}</span> filled</div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${(filled / list.length) * 100}%` }} /></div>
        </div>
      )}>
      <Group title="Research Work Coordinator" about={`One request for these four, ${PHD_RWC_DAYS} days to complete them`}
        aside={live && (
          <>
            {dueAt ? <PhdCountdown dueAt={dueAt} /> : there.length > 0 && <span className="text-xs font-medium text-slate-700">Sent, OK is not pressed there yet</span>}
            {any('rwc') && <button type="button" disabled={!!left} onClick={() => setAsking('rwc')} className={`${btn} bg-violet-700 text-white hover:bg-violet-800`}><Send className="h-4 w-4 shrink-0" />Send to Research Work Coordinator</button>}
          </>
        )}>
        {live && left && <p className="bg-slate-50 px-5 pb-3.5 text-sm text-amber-900">{left}</p>}
        {rows(list.filter(w => w.byRwc))}
      </Group>
      <Group title="Your work" about="Upload or mark these yourself. The research papers and the seminar certificate also go to Publisher 1."
        aside={live && any('publisher') && <button type="button" onClick={() => setAsking('publisher')} className={`${btn} ${outline}`}><Send className="h-4 w-4 shrink-0" />Send to Publisher 1</button>}>
        {rows(list.filter(w => !w.byRwc))}
      </Group>
      <Group title="Hard copies" about={copies.length ? `${copies.length} sent to Publisher 2, ${copies.filter(w => w.printer.receivedAt).length} received` : 'What is filled goes to Publisher 2 for the hard copies'}
        aside={live && (
          <>
            <button type="button" disabled={!any('printer')} onClick={() => setAsking('printer')} className={`${btn} ${outline}`}><Printer className="h-4 w-4 shrink-0" />Send to Publisher 2</button>
            {any('received') && <button type="button" onClick={() => setAsking('received')} className={`${btn} bg-emerald-700 text-white hover:bg-emerald-800`}><PackageCheck className="h-4 w-4 shrink-0" />Hard copies received</button>}
          </>
        )} />
      {Object.keys(PHD_TF_SEND).map(what => <PhdTfSend key={what} what={what} open={asking === what} scholar={scholar} onClose={() => setAsking('')} onDone={onChange} />)}
      {open && <PhdTfFill key={open.item} scholar={scholar} w={open} onClose={() => setFilling('')} onDone={onChange} />}
      {undoing && (
        <PhdNoteDialog open onClose={() => setUndoing(null)} title={UNDO[undoing.what].title} about={UNDO[undoing.what].about(undoing.w)} action="Undo" tone="bg-orange-700 hover:bg-orange-800"
          onDone={async () => { onChange(await phdTfApi.undo(scholar._id, undoing.w.item, undoing.what)); toast.success('Taken off'); }} />
      )}
    </PhdCard>
  );
}
