import { phdTfApi } from '@/lib/api';
import { phdRwcStep } from '@/lib/phd';
import { usePhdRequests } from '@/lib/usePhdRequests';
import { StepsCell, SubjectCell, TimeCell } from '@/components/phd/tf/PhdRequestCells';
import { PhdRequestList } from '@/components/phd/tf/PhdRequestList';
import { PhdTfRequest } from '@/components/phd/tf/PhdTfRequest';

// the works of a request that are with the Research Work Coordinator, by what the TF Panel has to do with them
const worksOf = s => s.work.list.filter(w => w.rwc);
const waiting = s => worksOf(s).filter(w => w.rwc.status === 'confirm');
const sentBack = s => worksOf(s).filter(w => w.rwc.back && !w.rwc.doneAt);
const confirmed = s => worksOf(s).filter(w => w.rwc.confirmedAt);
const last = (works, at) => works.map(w => at(w.rwc)).sort().at(-1);
const doneAt = s => last(waiting(s), r => r.doneAt);
const backAt = s => last(sentBack(s), r => r.back.at);
const confirmedAt = s => last(confirmed(s), r => r.confirmedAt);
// one line for each student. '' = nothing of it was sent for the final approval yet, so it is not on this page
const statusOf = s => (waiting(s).length ? 'confirm' : sentBack(s).length ? 'back' : confirmed(s).length ? 'completed' : '');
const TABS = [
  { key: 'confirm',   label: 'To confirm', dateOf: doneAt,      empty: { title: 'Nothing to confirm',      about: 'A student comes here when the Research Work Coordinator sends a work for the final approval' } },
  { key: 'back',      label: 'Sent back',  dateOf: backAt,      empty: { title: 'Nothing is sent back',    about: 'A work you send back with a note is here until it comes to you again' } },
  { key: 'completed', label: 'Confirmed',  dateOf: confirmedAt, empty: { title: 'Nothing is confirmed yet', about: 'A student comes here after you press Verify and confirm' } },
];
const KEYS = TABS.map(t => t.key);
const columns = tab => [
  { label: 'Works', cell: s => <StepsCell works={worksOf(s).map(w => ({ ...w, step: phdRwcStep(w.rwc) }))} /> },
  { label: 'PhD subject', cell: s => <SubjectCell s={s} /> },
  ...(tab === 'confirm' ? [{ label: 'Sent for approval', cell: s => <TimeCell at={doneAt(s)} /> }] : []),
  ...(tab === 'back' ? [
    { label: 'Sent back on', cell: s => <TimeCell at={backAt(s)} /> },
    { label: 'Your note', cell: s => sentBack(s).map(w => <p key={w.item} className="line-clamp-3 min-w-48 max-w-xs whitespace-pre-line break-words"><span className="font-medium">{w.name}:</span> {w.rwc.back.note}</p>) },
  ] : []),
  ...(tab === 'completed' ? [{ label: 'Confirmed on', cell: s => <TimeCell at={confirmedAt(s)} /> }] : []),
];

// The TF Panel's second page: the students of whom the Research Work Coordinator sent a work for the final approval (the report
// itself is on WhatsApp). Opened, the TF Panel verifies and confirms each work, or sends it back with a note.
export default function PhdTfConfirmPage() {
  const requests = usePhdRequests({ list: phdTfApi.list, tabs: KEYS, statusOf, first: 'confirm' });
  if (requests.openId) return <PhdTfRequest key={requests.openId} id={requests.openId} backLabel="Confirm Work" onMoved={requests.moved} onBack={requests.close} />;
  return <PhdRequestList title="Confirm Work" about="Works the Research Work Coordinator sent for your final approval. Check the report on WhatsApp, then open the student to confirm the work or send it back."
    requests={requests} tabs={TABS} statusOf={statusOf} columns={columns} />;
}
