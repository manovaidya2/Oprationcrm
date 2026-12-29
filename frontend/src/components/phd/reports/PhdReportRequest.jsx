import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Send, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { phdReportApi } from '@/lib/api';
import { PHD_REPORT_STAGE, phdDate, phdDateTime, phdPayLabel, phdReportNames, rupee } from '@/lib/phd';
import { PhdPaymentLook } from '@/components/phd/accountant/PhdPaymentCheck';
import { PhdCard } from '@/components/phd/team/PhdScholarParts';
import { PhdRequestHeader } from '@/components/phd/tf/PhdRequestParts';

// the PhD Accountant's decision on the waiting payment: approved = verified and on to the TF Panel; or rejected with a reason
function Decide({ request, payment, onDone }) {
  const { scholar } = request;
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');
  const toTf = request.stage !== 'tf' && scholar.status !== 'Cancelled';
  const wait = toTf && scholar.workStage !== 'tf';   // the TF Panel does not have the student yet
  async function decide(decision) {
    if (decision === 'rejected' && reason.trim().length < 3) return toast.error('Write why the payment is rejected');
    setBusy(decision);
    try {
      const fresh = await phdReportApi.check(scholar._id, request._id, { payId: payment._id, decision, ...(decision === 'rejected' ? { reason: reason.trim() } : {}) });
      toast.success(decision === 'rejected' ? 'Payment rejected. The PhD Coordinator is told why.' : toTf ? 'Approved and sent to the TF Panel' : 'Payment verified');
      onDone(fresh);
    } catch (e) { toast.error(e.message || 'Could not save it'); setBusy(''); }
  }
  if (rejecting) {
    return (
      <div className="mt-3">
        <Label htmlFor="phd-report-reject" className="text-xs font-semibold text-slate-600">Why is this payment rejected? *</Label>
        <Textarea id="phd-report-reject" autoFocus rows={3} value={reason} onChange={e => setReason(e.target.value)} maxLength={300} className="mt-1 border-slate-200" />
        <p className="mt-1 text-xs text-slate-600">The PhD Coordinator sees this reason, corrects it and sends it again.</p>
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setRejecting(false)} disabled={!!busy} className="border-slate-200">Go back</Button>
          <Button onClick={() => decide('rejected')} disabled={!!busy} className="bg-red-600 text-white hover:bg-red-700">
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <XCircle className="mr-1.5 h-4 w-4" />}Reject payment
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-3 space-y-2">
      {wait && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Send the Research Work of this student to the TF Panel first. Then this can be approved.</p>}
      <Button onClick={() => decide('approved')} disabled={!!busy || wait} className="h-11 w-full bg-emerald-700 text-white hover:bg-emerald-800">
        {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : toTf ? <Send className="mr-1.5 h-4 w-4" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />}{toTf ? 'Approve and send to TF Panel' : 'Verify payment'}
      </Button>
      <Button variant="outline" onClick={() => setRejecting(true)} disabled={!!busy} className="h-11 w-full border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800">
        <XCircle className="mr-1.5 h-4 w-4" />Reject payment
      </Button>
    </div>
  );
}

// where the request is, in one line on top
function Where({ request }) {
  const { mine, color } = PHD_REPORT_STAGE[request.stage];
  const text = request.stage === 'tf' ? `Approved${request.sentToTfBy ? ` by ${request.sentToTfBy}` : ''} on ${phdDateTime(request.sentToTfAt)}. The TF Panel has it in the list of this student.`
    : request.stage === 'check' ? 'Check the payment, then approve it.' : 'The PhD Coordinator corrects it and sends it again.';
  return <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${color}`}>{mine}</span>{text}</p>;
}

// The PhD Accountant's page of one request: what is asked for with each charge, and its payments with their screenshot. The waiting
// payment is approved or rejected here. (The PhD Coordinator has the request on the student's page: PhdReportCard.) onChange(request): the fresh one
export function PhdReportRequest({ request, onBack, onChange }) {
  const { scholar, items, payments } = request;
  const live = scholar.status !== 'Cancelled';
  const money = [['Charge', request.charge], ['Verified', request.verified], ['Waiting for check', request.pending], ['Not paid', request.due]];
  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"><ArrowLeft className="h-4 w-4" />Shodhganga and Periodic Report</button>
      <PhdRequestHeader scholar={scholar} tag={phdReportNames(items)}><Where request={request} /></PhdRequestHeader>
      {!live && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">The admission of this student is cancelled.</p>}
      <PhdCard flush title="What is requested" about={`Requested by ${request.askedBy || 'the PhD Coordinator'} on ${phdDateTime(request.askedAt)}`}>
        <ul className="divide-y divide-slate-100">
          {items.map(i => (
            <li key={i.item} className="flex items-center justify-between gap-4 px-5 py-3.5"><span className="text-sm font-semibold text-slate-900">{i.name}</span><span className="text-lg font-bold tabular-nums text-slate-900">{rupee(i.charge)}</span></li>
          ))}
        </ul>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-b-2xl border-t border-slate-200 bg-slate-200 sm:grid-cols-4">
          {money.map(([label, value]) => (
            <div key={label} className="bg-slate-50 px-5 py-3"><dt className="text-xs text-slate-600">{label}</dt><dd className={`text-base font-bold tabular-nums ${value > 0 && label === 'Waiting for check' ? 'text-amber-800' : value > 0 && label === 'Not paid' ? 'text-rose-700' : 'text-slate-900'}`}>{rupee(value)}</dd></div>
          ))}
        </dl>
      </PhdCard>

      {payments.map(p => {
        const ps = phdPayLabel(p, 'accountant');
        return (
          <PhdCard key={p._id} title={`Payment of ${rupee(p.amount)}`} aside={<span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ps.color}`}>{ps.label}</span>}>
            <PhdPaymentLook payment={p}>
              {p.status === 'pending' ? <Decide key={p._id} request={request} payment={p} onDone={onChange} />
                : <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${p.status === 'verified' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{ps.label}{p.verifiedBy?.name ? ` by ${p.verifiedBy.name}` : ''}{p.verifiedAt ? ` on ${phdDate(p.verifiedAt)}` : ''}.{p.status === 'rejected' && p.statusNote ? ` Reason: ${p.statusNote}` : ''}</p>}
            </PhdPaymentLook>
          </PhdCard>
        );
      })}
    </div>
  );
}
