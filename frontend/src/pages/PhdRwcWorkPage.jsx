import { phdRwcApi } from '@/lib/api';
import { PHD_RWC_DAYS, PHD_RWC_STATUS, phdRwcStep, phdRwcTab } from '@/lib/phd';
import { useNow } from '@/lib/useNow';
import { usePhdRequests } from '@/lib/usePhdRequests';
import { StepsCell, TimeCell } from '@/components/phd/tf/PhdRequestCells';
import { PhdRequestList } from '@/components/phd/tf/PhdRequestList';
import { PhdCountdown } from '@/components/phd/rwc/PhdCountdown';
import { PhdRwcRequest } from '@/components/phd/rwc/PhdRwcRequest';

const statusOf = s => phdRwcTab(s);
const TABS = [
  { key: 'new',       dateOf: s => s.work.sentAt,      empty: { title: 'No new request',              about: 'A student\'s request comes here when the TF Panel sends it to you' } },
  { key: 'working',   dateOf: s => s.work.startedAt,   empty: { title: 'No work is going on',         about: 'Open a new request and press Start work. It comes here.' } },
  { key: 'overdue',   dateOf: s => s.work.dueAt,       empty: { title: 'Nothing is overdue',          about: `A request comes here when its ${PHD_RWC_DAYS} days are over` } },
  { key: 'confirm',   dateOf: s => s.work.doneAt,      empty: { title: 'Nothing is with the TF Panel', about: 'A request comes here when all of its works are sent for the final approval' } },
  { key: 'completed', dateOf: s => s.work.confirmedAt, empty: { title: 'No request is completed yet', about: 'A request comes here when the TF Panel approved all of its works' } },
].map(t => ({ ...t, label: PHD_RWC_STATUS[t.key].label }));
const KEYS = TABS.map(t => t.key);
const columns = tab => [
  { label: 'Works', cell: s => (['new', 'completed'].includes(tab)
    ? <ul className="space-y-1">{s.work.works.map(w => <li key={w.item} className="text-sm font-medium text-slate-900">{w.name}</li>)}</ul>
    : <StepsCell works={s.work.works.map(w => ({ ...w, step: phdRwcStep(w) }))} />) },
  { label: 'PhD subject', cell: s => s.subject || '—' },
  { label: 'Synopsis and thesis topic', cell: s => <div className="min-w-[14rem] max-w-md break-words">{s.topics.thesis || '—'}</div> },
  ...(['new', 'working', 'overdue'].includes(tab) ? [{ label: 'Time left', cell: s => (s.cancelled ? '—' : s.work.dueAt ? <PhdCountdown dueAt={s.work.dueAt} /> : <span className="text-xs text-slate-600">Press OK in the popup</span>) }] : []),
  ...(tab === 'confirm' ? [{ label: 'Sent for approval', cell: s => <TimeCell at={s.work.doneAt} /> }] : []),
  ...(tab === 'completed' ? [{ label: 'Approved on', cell: s => <TimeCell at={s.work.confirmedAt} /> }] : []),
];

// The Research Work Coordinator's page: one request for each student the TF Panel sent, with the works in it and its days from OK on
// its popup (components/phd/rwc/PhdRwcAlerts.jsx). Of a student only the name, the subject and the topics are here: nothing else
// comes from the server (no details, no contact, no money).
export default function PhdRwcWorkPage() {
  useNow(15000);   // a request goes to Overdue while the page is open
  const requests = usePhdRequests({ list: phdRwcApi.list, tabs: KEYS, statusOf });
  if (requests.openId) return <PhdRwcRequest key={requests.openId} id={requests.openId} onMoved={requests.moved} onBack={requests.close} />;
  return <PhdRequestList title="Research Work" about={`Requests of students sent to you by the TF Panel. Each has ${PHD_RWC_DAYS} days for all of its works, from OK on its popup.`}
    requests={requests} tabs={TABS} statusOf={statusOf} columns={columns} plain />;
}
