import { PHD_TOPICS, phdDate, phdTopicsFilled } from '@/lib/phd';
import { PhdCard } from './PhdScholarParts';

// The topics and the guide's name the TF Panel filled for this student, to look at. Nothing is shown for a student that is
// not with the TF Panel and has none of them.
export function PhdTopicsCard({ scholar }) {
  const any = phdTopicsFilled(scholar) > 0 || scholar.guideName;
  if (!any && scholar.workStage !== 'tf') return null;
  const saved = scholar.topicsSaved;
  const rows = [...PHD_TOPICS.map(([key, label]) => [label, scholar.topics?.[key]]), ['Guide name', scholar.guideName]];
  return (
    <PhdCard title="Topics and guide" about={saved?.at ? `Filled by the TF Panel${saved.byName ? ` (${saved.byName})` : ''} on ${phdDate(saved.at)}` : 'The TF Panel fills these. Nothing is filled yet.'}>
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
