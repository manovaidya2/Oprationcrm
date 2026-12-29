import { PHD_TOPICS, phdDate, phdTopic, phdTopicsFilled } from '@/lib/phd';
import { PhdCard } from './PhdScholarParts';

// The topics and the guide's name the TF Panel filled for this student, to look at. Nothing is shown for a student that is
// not with the TF Panel and has none of them.
export function PhdTopicsCard({ scholar }) {
  const any = phdTopicsFilled(scholar) > 0 || scholar.guideName;
  if (!any && scholar.workStage !== 'tf') return null;
  const saved = scholar.topicsSaved;
  const by = saved?.byName ? ` (${saved.byName})` : '';
  const rows = [...PHD_TOPICS.map(([key, label]) => [label, phdTopic(scholar, key)]), ['Guide name', scholar.guideName]];
  return (
    <PhdCard title="Topics and guide" about={!saved?.at ? 'The TF Panel fills these. Nothing is filled yet.'
      : saved.confirmedAt ? `Confirmed by the TF Panel${by} on ${phdDate(saved.confirmedAt)}. The letters take them from here.`
        : `Filled by the TF Panel${by} on ${phdDate(saved.at)}, not confirmed yet. The letters take them after that.`}>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className={`break-words text-sm font-medium ${value ? 'text-slate-900' : 'text-slate-400'}`}>{value || 'Not filled'}</dd>
          </div>
        ))}
      </dl>
    </PhdCard>
  );
}
