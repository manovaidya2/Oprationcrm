import { useCallback, useState } from 'react';
import { phdTfApi } from '@/lib/api';
import { refreshNavCounts } from '@/lib/navCounts';
import { PHD_TF_STATUS, phdDate, phdTfConfirmed, phdTfReady } from '@/lib/phd';
import { PhdCard } from '@/components/phd/team/PhdScholarParts';
import { FileLink, PhdRequestHeader, PhdRequestLoader, PhdRequestStudent, PhdRequestWork } from './PhdRequestParts';
import { PhdTfDecision } from './PhdTfDecision';
import { PhdTfDemands } from './PhdTfDemands';
import { PhdTfSteps } from './PhdTfSteps';
import { PhdWorkHistoryButton } from './PhdWorkHistory';

const isReady = s => { const { topics, meeting } = phdTfReady(s); return topics && meeting; };

// where the request is, and what is next
function Status({ scholar }) {
  const { work, cancelled } = scholar;
  const { label, color } = PHD_TF_STATUS[work.status === 'new' ? 'opened' : work.status];   // it is open now, not new
  const filled = work.list.filter(w => w.done).length;
  const text = cancelled ? '' : work.status === 'completed' ? 'Every demand is filled and the hard copies are received.'
    : isReady(scholar) ? `${filled} of ${work.list.length} demands are filled.` : 'Fill the topics and guide and mark the meeting. Then send the request to the Research Work Coordinator.';
  return <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${color}`}>{label}</span>{text}</p>;
}

// The page of one request. What the TF Panel works on now stands first: the topics and the meeting until both are done, after
// that the demands (decided when the page opens, so that nothing jumps while it is worked on). The history of the works is behind
// the History button on top.
function Page({ scholar, onChange }) {
  const { work } = scholar;
  const [demandsFirst] = useState(() => isReady(scholar));
  const [unsaved, setUnsaved] = useState({ topics: false, meeting: false });   // typed, not saved
  const topicsDirty = useCallback(on => setUnsaved(u => (u.topics === on ? u : { ...u, topics: on })), []);
  const meetingDirty = useCallback(on => setUnsaved(u => (u.meeting === on ? u : { ...u, meeting: on })), []);
  const toApprove = scholar.cancelled ? [] : work.list.filter(w => w.rwc?.status === 'confirm');
  const steps = <PhdTfSteps key="steps" scholar={scholar} onChange={onChange} topicsDirty={topicsDirty} meetingDirty={meetingDirty} />;
  const demands = <PhdTfDemands key="demands" scholar={scholar} unsaved={unsaved.topics || unsaved.meeting} onChange={onChange} />;
  const withRwc = work.list.filter(w => w.rwc);
  const about = (
    <PhdRequestWork key="about" scholar={scholar} about={`Sent to you on ${phdDate(work.sentAt)}${work.askedAt ? ` · Asked by the centre on ${phdDate(work.askedAt)}` : ''}`}>
      {scholar.researchTopic && !phdTfConfirmed(scholar, 'synopsis') && (   // written by PhD Inventory: on the letter until the TF Panel confirms its own topic
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Topic on the synopsis letter</div>
          <p className="mt-0.5 break-words text-base font-semibold text-slate-900">{scholar.researchTopic}</p>
        </div>
      )}
    </PhdRequestWork>
  );
  return (
    <>
      <PhdRequestHeader scholar={scholar}><Status scholar={scholar} />{withRwc.length > 0 && <PhdWorkHistoryButton works={withRwc} />}</PhdRequestHeader>
      {toApprove.length > 0 && <PhdTfDecision scholar={scholar} works={toApprove} onDone={onChange} />}
      {demandsFirst ? [demands, steps, about] : [about, steps, demands]}
      <PhdCard title="Student documents" about="Marksheets, ID proof and the other documents the centre uploaded with the admission.">
        {(scholar.documents || []).length === 0 ? <p className="text-sm text-slate-500">No document is uploaded.</p>
          : <div className="space-y-2">{scholar.documents.map(d => <FileLink key={d._id} file={d} />)}</div>}
      </PhdCard>
      <PhdRequestStudent scholar={scholar} />
    </>
  );
}

// One Research Work request as the TF Panel sees it: what came for the final approval, the student's demands with where each of
// them is, the topics, guide and meeting, and the scholar's documents and details. Opening it the first time moves it from New to
// Opened; what was requested for the student since is seen then too. No money is on it. onMoved(request): something is changed
export function PhdTfRequest({ id, backLabel = 'Research Work Request', onBack, onMoved }) {
  const opened = useCallback(fresh => {
    if (!fresh.work.openedAt || fresh.work.newReports.length) phdTfApi.opened(fresh._id).then(refreshNavCounts).catch(() => {});   // it stays New and is moved the next time
  }, []);
  return (
    <PhdRequestLoader id={id} get={phdTfApi.get} onLoaded={opened} onBack={onBack} backLabel={backLabel}>
      {(scholar, setScholar) => <Page scholar={scholar} onChange={fresh => { setScholar(fresh); onMoved(fresh); refreshNavCounts(); }} />}
    </PhdRequestLoader>
  );
}
