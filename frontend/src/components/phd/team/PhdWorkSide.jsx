import { MEDIA } from '@/lib/api';
import { PHD_WORK_STAGE, phdDate, phdStatus, rupee, phdPayTodo } from '@/lib/phd';
import { PhdCard, PhdTimelineCard } from './PhdScholarParts';
import { PhdTopicsCard } from './PhdTopicsCard';
import { PhdPaymentRows } from './PhdPaymentRows';
import { PhdWorkDecision } from './PhdWorkDecision';
import { PhdReportCard } from '../reports/PhdReportCard';

// The Research Work side of a scholar's page: the centre's request (its fee and, when the centre gave them, the ORCID iD
// and a document) and its own timeline.
// Nothing of the admission (its fee, payments, details, documents) is on it: payments holds only the payments entered
// for the Research Work charge. onOpenPayment(id) opens one with its proof; canCheck: the PhD Accountant checks the ones sent to him.
// canDecide: the PhD Coordinator, who sends the request on, sends it back or corrects it; onChanged(fresh scholar).
export function PhdWorkSide({ scholar, canMake, onMake, payments = [], onOpenPayment, canCheck = false, canDecide = false, onChanged }) {
  const stage = PHD_WORK_STAGE[scholar.workStage];
  const work = scholar.phdWork || {};
  const paid = scholar.fees?.work || {};
  const [todo, todoWord] = phdPayTodo(payments, canCheck ? 'accountant' : canDecide ? 'coordinator' : '');
  const st = phdStatus(scholar.status);
  const facts = [
    ['Asked', work.appliedWith === 'later' ? 'After the admission' : 'With the admission'],
    ['Asked on', phdDate(work.appliedAt || scholar.submittedAt)],
    ['Asked by', scholar.center?.name || 'Centre not found'],
  ];
  const file = work.document?.fileUrl ? work.document : null;
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        <PhdWorkDecision scholar={scholar} canDecide={canDecide} mine={canCheck} onMake={canMake ? onMake : undefined} onChanged={onChanged} />
        {canDecide && <PhdReportCard scholar={scholar} canAsk onChanged={onChanged} />}
        {!canDecide && <PhdTopicsCard scholar={scholar} />}
        <PhdCard title="Research Work payments" flush
          aside={<span className="text-xs text-slate-500">{payments.length} entered{todo ? ` · ${todo} ${todoWord}` : ''}</span>}>
          {payments.length === 0
            ? <p className="px-5 py-8 text-center text-sm text-slate-500">The centre has not entered any payment for the Research Work yet.</p>
            : <PhdPaymentRows payments={payments} onOpen={onOpenPayment} canCheck={canCheck} canSend={canDecide} />}
        </PhdCard>
        {!canDecide && <PhdReportCard scholar={scholar} canOpen={canCheck} />}
        <PhdTimelineCard kind="work" scholar={scholar} canMake={canMake} onMake={onMake} />
      </div>

      <PhdCard title="Research Work request"
        aside={stage && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${stage.color}`}>{stage.label}</span>}>
        <div className="text-xs text-slate-500">Research Work charge</div>
        <div className="text-3xl font-bold tabular-nums tracking-tight text-slate-900">{rupee(work.fee)}</div>
        <p className="mt-1 text-xs text-slate-500">It is not in the admission fee.</p>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[['Verified', paid.verified], ['Waiting', paid.pending], ['Not paid', paid.due]].map(([label, value]) => (
            <div key={label} className={`rounded-lg border px-2 py-2 ${label === 'Waiting' && value > 0 ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`}>
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="text-sm font-bold tabular-nums text-slate-900">{rupee(value)}</dd>
            </div>
          ))}
        </dl>
        <dl className="mt-4 divide-y divide-slate-100 border-t border-slate-100 text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-slate-500">{label}</dt><dd className="text-right font-medium text-slate-900">{value}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-slate-500">ORCID iD</dt>
            <dd className="text-right font-medium">
              {work.orcidId
                ? <a href={`https://orcid.org/${work.orcidId}`} target="_blank" rel="noreferrer" title="Open on orcid.org" className="tabular-nums text-violet-800 underline-offset-2 hover:underline">{work.orcidId}</a>
                : <span className="text-amber-700">Not filled</span>}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-slate-500">Document</dt>
            <dd className="min-w-0 text-right font-medium text-slate-900">
              {file ? <a href={`${MEDIA}${file.fileUrl}`} target="_blank" rel="noreferrer" title={file.fileName} className="break-all text-violet-800 underline-offset-2 hover:underline">Open {file.fileName || 'the file'}</a> : 'Not uploaded'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 pt-2.5">
            <dt className="text-slate-500">Admission</dt><dd><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span></dd>
          </div>
        </dl>
      </PhdCard>
    </div>
  );
}
