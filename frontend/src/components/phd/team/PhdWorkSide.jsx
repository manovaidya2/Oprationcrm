import { Check } from 'lucide-react';
import { phdDate, phdStatus, phdWorkNames, rupee } from '@/lib/phd';
import { PhdCard, PhdTimelineCard } from './PhdScholarParts';

// The PhD Work side of a scholar's page: the works the centre asked for, their fee and their own timeline.
// Nothing of the admission (its fee, payments, details, documents) is on it.
export function PhdWorkSide({ scholar, canMake, onMake }) {
  const work = scholar.phdWork || {};
  const names = phdWorkNames(work);
  const st = phdStatus(scholar.status);
  const facts = [
    ['Asked', work.appliedWith === 'later' ? 'After the admission' : 'With the admission'],
    ['Asked on', phdDate(work.appliedAt || scholar.submittedAt)],
    ['Works', String(names.length)],
    ['Asked by', scholar.center?.name || 'Centre not found'],
  ];
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        <PhdTimelineCard kind="work" scholar={scholar} canMake={canMake} onMake={onMake} />
        <PhdCard title="Works asked for" aside={<span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-800">{names.length} work{names.length === 1 ? '' : 's'}</span>}>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">
            {names.map(name => (
              <li key={name} className="flex items-start gap-2.5 text-sm text-slate-900">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-800"><Check className="h-3 w-3" /></span>{name}
              </li>
            ))}
          </ul>
        </PhdCard>
      </div>

      <PhdCard title="PhD Work request">
        <div className="text-xs text-slate-500">PhD Work fee</div>
        <div className="text-3xl font-bold tabular-nums tracking-tight text-slate-900">{rupee(work.fee)}</div>
        <p className="mt-1 text-xs text-slate-500">One fee for all the works. It is not in the admission fee.</p>
        <dl className="mt-4 divide-y divide-slate-100 border-t border-slate-100 text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-slate-500">{label}</dt><dd className="text-right font-medium text-slate-900">{value}</dd>
            </div>
          ))}
          <div className="flex items-center justify-between gap-4 pt-2.5">
            <dt className="text-slate-500">Admission</dt><dd><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span></dd>
          </div>
        </dl>
      </PhdCard>
    </div>
  );
}
