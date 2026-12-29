import { Check } from 'lucide-react';
import { phdTfReady } from '@/lib/phd';
import { PhdCard } from '@/components/phd/team/PhdScholarParts';
import { PhdTfMeeting } from './PhdTfMeeting';
import { PhdTfTopics } from './PhdTfTopics';

function Step({ no, title, done, last = false, children }) {
  return (
    <li className="flex gap-4">
      <div className="flex w-8 shrink-0 flex-col items-center">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-emerald-600 text-white' : 'bg-violet-100 text-violet-800'}`}>{done ? <Check className="h-4 w-4" aria-label="Done" /> : no}</span>
        {!last && <span aria-hidden="true" className="mt-1 w-0.5 flex-1 bg-slate-200" />}
      </div>
      <div className={`min-w-0 flex-1 ${last ? '' : 'pb-7'}`}>
        <h3 className="flex min-h-8 items-center text-base font-semibold text-slate-900">{title}</h3>
        {children}
      </div>
    </li>
  );
}

// What the TF Panel does first on a request: the topics and the guide, then the meeting. After both, the request can go to the
// Research Work Coordinator (PhdTfDemands). onChange(request): the fresh request; onDirty(what)(bool): typed and not saved
export function PhdTfSteps({ scholar, onChange, topicsDirty, meetingDirty }) {
  return (
    <PhdCard title="Topics, guide and meeting" about="Fill them before the request goes to the Research Work Coordinator. Only the topics go with it.">
      <ol>
        <Step no={1} title="Topics and guide" done={phdTfReady(scholar).topics}><PhdTfTopics scholar={scholar} onSaved={onChange} onDirty={topicsDirty} /></Step>
        <Step no={2} title="Meeting" done={phdTfReady(scholar).meeting} last><PhdTfMeeting scholar={scholar} onSaved={onChange} onDirty={meetingDirty} /></Step>
      </ol>
    </PhdCard>
  );
}
