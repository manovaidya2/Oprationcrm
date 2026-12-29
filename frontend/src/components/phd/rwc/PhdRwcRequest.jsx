import { useState } from 'react';
import { BadgeCheck, Loader2, MessageCircle, PencilLine, Play } from 'lucide-react';
import { toast } from 'sonner';
import { phdRwcApi } from '@/lib/api';
import { refreshNavCounts } from '@/lib/navCounts';
import { PHD_RWC_STATUS, phdDateTime, phdRwcStep, phdRwcTab } from '@/lib/phd';
import { PhdCard } from '@/components/phd/team/PhdScholarParts';
import { PhdNoteDialog } from '@/components/phd/tf/PhdNoteDialog';
import { PhdDeskNote, PhdRequestFilled, PhdRequestHeader, PhdRequestLoader, PhdRequestStudent, PhdRequestWork } from '@/components/phd/tf/PhdRequestParts';
import { PhdWorkHistory, PhdWorkTrail } from '@/components/phd/tf/PhdWorkHistory';
import { PhdWhenField } from '@/components/phd/PhdWhenField';
import { PhdCountdown } from './PhdCountdown';

const btn = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-60';
const green = 'bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:ring-emerald-600';
const greenLine = 'border border-emerald-600 bg-white text-emerald-800 hover:bg-emerald-50 focus-visible:ring-emerald-600';
const amberLine = 'border border-amber-400 bg-white text-amber-900 hover:bg-amber-50 focus-visible:ring-amber-500';

// Work starts on all of the request with one press
function StartButton({ id, onDone }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { onDone(await phdRwcApi.start(id)); toast.success('Work started. The TF Panel sees the time.'); }
    catch (e) { toast.error(e.message || 'Could not save. Try again.'); }
    finally { setBusy(false); }
  };
  return <button type="button" disabled={busy} onClick={run} className={`${btn} bg-violet-700 text-white hover:bg-violet-800 focus-visible:ring-violet-600`}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}Start work</button>;
}

// What happened outside is marked with the time it happened, typed by hand; the time it is marked is saved by itself.
// w.steps: the time cannot be before the last of them (OK and Start work are only pressed here, they do not count)
const MARK = {
  whatsapp: { title: 'Sent on WhatsApp', about: 'Write when you sent it to the TF Panel on WhatsApp. The time you mark it here is saved too.', when: 'Date and time you sent it', action: 'Mark as sent', tone: 'bg-emerald-700 hover:bg-emerald-800', done: 'marked as sent on WhatsApp. The TF Panel is told.' },
  changes:  { title: 'Making changes', about: 'Write when you started to change it. The time you mark it here is saved too.', when: 'Date and time you started', noteLabel: 'What is being changed', action: 'Mark making changes', tone: 'bg-amber-700 hover:bg-amber-800', done: 'marked as making changes' },
};
function MarkDialog({ state, scholar, w, onClose, onDone }) {
  const [at, setAt] = useState('');
  const { title, about, when, noteLabel, action, tone, done } = MARK[state];
  const last = w.steps.filter(s => !['seen', 'started'].includes(s.type)).at(-1);
  return (
    <PhdNoteDialog open onClose={onClose} title={`${w.name}: ${title}`} about={`${scholar.name}. ${about}`} noteLabel={noteLabel} noteOptional ready={!!at} action={action} tone={tone}
      onDone={async note => { onDone(await phdRwcApi.mark(scholar._id, w.item, { state, at: new Date(at).toISOString(), ...(note ? { note } : {}) })); toast.success(`${w.name} ${done}`); }}>
      <PhdWhenField id="phd-rwc-when" label={when} value={at} onChange={setAt} from={last.at} />
    </PhdNoteDialog>
  );
}

// where the request is: how much of it is sent for the final approval, the countdown of all of it, and Start work
function Bar({ scholar, onDone }) {
  const { works, dueAt } = scholar.work;
  const tab = phdRwcTab(scholar);
  const { label, color } = PHD_RWC_STATUS[tab];
  const sent = works.filter(w => w.doneAt).length;
  const text = { new: 'The work is not started yet.', confirm: 'All works are sent. The TF Panel is checking them.', completed: 'The TF Panel approved all works.' }[tab] || `${sent} of ${works.length} sent for the final approval`;
  const canStart = !scholar.cancelled && works.some(w => w.status === 'new' && w.dueAt);
  return (
    <>
      <div className="space-y-2.5">
        <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${color}`}>{label}</span>{text}</p>
        {dueAt && !scholar.cancelled && <PhdCountdown big dueAt={dueAt} />}
      </div>
      {canStart && <StartButton id={scholar._id} onDone={onDone} />}
    </>
  );
}

// One work of the request: what can be done with it now, and its way so far. The report is sent to the TF Panel on WhatsApp, changed and
// sent again, as often as needed; then the work goes for the final approval, whatever the others are doing.
function Work({ scholar, w, onDone }) {
  const [asking, setAsking] = useState('');   // '' | 'whatsapp' | 'changes' | 'approval'
  const close = () => setAsking('');
  const step = phdRwcStep(w);
  const open = w.status === 'working' && w.dueAt && !scholar.cancelled;   // (without dueAt: OK is not pressed on its popup yet)
  const sentBefore = w.steps.some(s => s.type === 'whatsapp');
  const onWhatsapp = w.review === 'whatsapp';
  return (
    <li className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold text-slate-900">{w.name}</h3>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${step.color}`}>{w.status === 'new' ? 'Not started' : step.label}</span>
        </div>
        {open && (
          <div className="flex flex-wrap gap-2">
            {sentBefore && w.review !== 'changes' && <button type="button" onClick={() => setAsking('changes')} className={`${btn} ${amberLine}`}><PencilLine className="h-4 w-4" />Making changes</button>}
            <button type="button" onClick={() => setAsking('whatsapp')} className={`${btn} ${onWhatsapp ? greenLine : green}`}><MessageCircle className="h-4 w-4" />{sentBefore ? 'Mark sent again on WhatsApp' : 'Mark sent on WhatsApp'}</button>
            {onWhatsapp && <button type="button" onClick={() => setAsking('approval')} className={`${btn} ${green}`}><BadgeCheck className="h-4 w-4" />Send for final approval</button>}
          </div>
        )}
      </div>
      {w.back && !w.doneAt && <PhdDeskNote tone="orange" title={`Sent back by the TF Panel${w.back.byName ? ` (${w.back.byName})` : ''} on ${phdDateTime(w.back.at)}. To be changed:`} note={w.back.note} />}
      <PhdWorkTrail rwc={w} />
      {MARK[asking] && <MarkDialog key={asking} state={asking} scholar={scholar} w={w} onClose={close} onDone={onDone} />}
      <PhdNoteDialog open={asking === 'approval'} onClose={close} title="Send for final approval" about={`${w.name} of ${scholar.name}. The final report is on WhatsApp with the TF Panel and no change is left.`}
        action="Send for final approval" tone="bg-emerald-700 hover:bg-emerald-800"
        onDone={async () => { onDone(await phdRwcApi.send(scholar._id, w.item)); toast.success(`${w.name} sent to the TF Panel for the final approval`); }} />
    </li>
  );
}

// One request of a student as the Research Work Coordinator sees it: the countdown on top, its works with the next step of each, their
// history, then what the TF Panel sent (note, topics, guide, meeting), the Research Work and the scholar's details. No money is on it.
export function PhdRwcRequest({ id, onBack, onMoved }) {
  return (
    <PhdRequestLoader id={id} get={phdRwcApi.get} onBack={onBack} backLabel="Research Work">
      {(scholar, setScholar) => {
        const { works, sentAt } = scholar.work;
        const onDone = fresh => { setScholar(fresh); onMoved(fresh); refreshNavCounts(); };
        const notes = [...new Set(works.map(w => w.note))].map(note => ({ note, of: works.filter(w => w.note === note) }));   // one, or more when a work was sent later
        return (
          <>
            <PhdRequestHeader scholar={scholar}><Bar scholar={scholar} onDone={onDone} /></PhdRequestHeader>
            <PhdCard flush title="Works" about="Send each one to the TF Panel as soon as it is done">
              <ul className="divide-y divide-slate-200">{works.map(w => <Work key={w.item} scholar={scholar} w={w} onDone={onDone} />)}</ul>
            </PhdCard>
            <PhdWorkHistory works={works.map(w => ({ item: w.item, name: w.name, rwc: w }))} />
            <PhdCard title="From the TF Panel" about={`Sent to you${works[0].sentBy ? ` by ${works[0].sentBy}` : ''} on ${phdDateTime(sentAt)}`}>
              <div className="space-y-4">
                {notes.map(({ note, of }) => <PhdDeskNote key={note} title={notes.length > 1 ? `Note with ${of.map(w => w.name).join(', ')}` : 'Note'} note={note} />)}
                <PhdRequestFilled scholar={scholar} />
              </div>
            </PhdCard>
            <PhdRequestWork scholar={scholar} about="ORCID iD and the document of this scholar" />
            <PhdRequestStudent scholar={scholar} />
          </>
        );
      }}
    </PhdRequestLoader>
  );
}
