import { useState } from 'react';
import { CheckCircle2, ExternalLink, FileText, Loader2, RotateCcw, Send, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { MEDIA, phdAccountantApi, phdTeamApi } from '@/lib/api';
import { phdDate, phdIsImage, phdPayLabel, phdPaymentCheckable, phdPayToSend, rupee } from '@/lib/phd';

function Fact({ label, value, mono = false }) {
  if (!value) return null;
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="shrink-0 text-xs text-slate-500">{label}</dt>
      <dd className={`min-w-0 break-all text-right text-sm font-medium text-slate-900 ${mono ? 'font-mono' : ''}`}>{value}</dd>
    </div>
  );
}

// a payment to look at: the screenshot, and beside it what was entered. children: under the figures
export function PhdPaymentLook({ payment, children }) {
  const [broken, setBroken] = useState(false);   // the screenshot did not load
  const proof = payment.paymentScreenshot ? `${MEDIA}${payment.paymentScreenshot}` : '';
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="flex min-h-56 flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        {proof && phdIsImage(proof) && !broken ? (
          <a href={proof} target="_blank" rel="noreferrer" className="flex flex-1 items-center justify-center p-2" aria-label="Open the payment screenshot in a new tab">
            <img src={proof} onError={() => setBroken(true)} alt={`Payment screenshot of ${rupee(payment.amount)}`} className="max-h-[52vh] w-auto max-w-full rounded-lg object-contain" />
          </a>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-slate-500">
            <FileText className="h-8 w-8 text-slate-400" />
            {broken ? 'The screenshot could not be opened: the file is not on the server.' : proof ? 'The proof is a PDF. Open it to check.' : 'No screenshot was uploaded with this payment.'}
          </div>
        )}
        {proof && (
          <a href={proof} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 border-t border-slate-200 bg-white px-3 py-2 text-sm font-medium text-teal-700 hover:bg-teal-50">
            <ExternalLink className="h-4 w-4" />Open in a new tab
          </a>
        )}
      </div>

      <div className="flex flex-col">
        <div className="rounded-xl border border-slate-200 px-4 py-3">
          <div className="text-xs text-slate-500">Amount</div>
          <div className="text-3xl font-bold tabular-nums tracking-tight text-slate-900">{rupee(payment.amount)}</div>
          <dl className="mt-2 divide-y divide-slate-100">
            <Fact label="Paid on" value={phdDate(payment.paidAt)} />
            <Fact label="Mode" value={payment.mode} />
            <Fact label="UTR / reference" value={payment.utrRef} mono />
            <Fact label="Paid into (PhD bank)" value={payment.paidToAccountLabel} />
            <Fact label="Paid from bank" value={payment.bankName} />
            <Fact label="Account holder" value={payment.accountHolder} />
            <Fact label="Account number" value={payment.accountNumber} mono />
            <Fact label="IFSC" value={payment.ifscCode} mono />
            <Fact label="Entered by" value={payment.recordedBy?.name} />
            <Fact label="Note" value={payment.note} />
          </dl>
        </div>
        {children}
      </div>
    </div>
  );
}

function CheckBody({ payment, scholar, canCheck, canSend, onClose, onChecked }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');   // '' | 'verified' | 'rejected' | 'pending' | 'send'

  const ps = phdPayLabel(payment, canSend ? 'coordinator' : canCheck ? 'accountant' : '');
  const sentOn = phdPaymentCheckable(payment);   // the PhD Coordinator sent it to the PhD Accountant
  const checker = payment.verifiedBy?.name;

  async function decide(decision) {
    if (decision === 'rejected' && reason.trim().length < 3) return toast.error('Write why the payment is rejected');
    setBusy(decision);
    try {
      const fresh = await phdAccountantApi.checkPayment(scholar._id, payment._id, decision, reason.trim());
      toast.success(decision === 'verified' ? `Payment of ${rupee(payment.amount)} verified` : decision === 'rejected' ? 'Payment rejected. The centre is told why.' : 'Check taken back. The payment waits again.');
      onChecked?.(fresh);
      onClose();
    } catch (e) { toast.error(e.message || 'Could not save the check'); }
    finally { setBusy(''); }
  }

  async function send() {
    setBusy('send');
    try {
      const fresh = await phdTeamApi.sendPayment(scholar._id, payment._id);
      toast.success(`Payment of ${rupee(payment.amount)} sent to the PhD Accountant for verification`);
      onChecked?.(fresh);
      onClose();
    } catch (e) { toast.error(e.message || 'Could not send the payment'); }
    finally { setBusy(''); }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          Payment of {rupee(payment.amount)}
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ps.color}`}>{ps.label}</span>
        </DialogTitle>
        <DialogDescription>{scholar.name}. Match the screenshot with the amount, the UTR and the PhD bank.</DialogDescription>
      </DialogHeader>

      <PhdPaymentLook payment={payment}>
        {payment.status !== 'pending' && (
          <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${payment.status === 'verified' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>
            {payment.status === 'verified' ? 'Verified' : 'Rejected'}{checker ? ` by ${checker}` : ''}{payment.verifiedAt ? ` on ${phdDate(payment.verifiedAt)}` : ''}.
            {payment.status === 'rejected' && payment.statusNote ? ` Reason: ${payment.statusNote}` : ''}
          </p>
        )}

        {canCheck && !sentOn && (
          <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">This payment is not with you yet. You can check it after the PhD Coordinator sends it.</p>
        )}

        {canSend && phdPayToSend(payment) && (
          <Button onClick={send} disabled={!!busy} className="mt-3 h-11 w-full bg-teal-700 text-white hover:bg-teal-800">
            {busy === 'send' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Send to accountant for verification
          </Button>
        )}

        {canCheck && sentOn && payment.status === 'pending' && (
          rejecting ? (
            <div className="mt-3">
              <Label htmlFor="phd-pay-reject" className="text-xs font-semibold text-slate-600">Why is this payment rejected? *</Label>
              <Textarea id="phd-pay-reject" rows={3} value={reason} onChange={e => setReason(e.target.value)} maxLength={300} className="mt-1 border-slate-200" />
              <p className="mt-1 text-xs text-slate-500">The centre sees this reason and can add the correct payment again.</p>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => setRejecting(false)} disabled={!!busy} className="border-slate-200">Go back</Button>
                <Button onClick={() => decide('rejected')} disabled={!!busy} className="bg-red-600 text-white hover:bg-red-700">
                  {busy === 'rejected' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <XCircle className="mr-1.5 h-4 w-4" />}Reject payment
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => setRejecting(true)} disabled={!!busy} className="h-11 border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800">
                <XCircle className="mr-1.5 h-4 w-4" />Reject
              </Button>
              <Button onClick={() => decide('verified')} disabled={!!busy} className="h-11 bg-emerald-600 text-white hover:bg-emerald-700">
                {busy === 'verified' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />}Verify payment
              </Button>
            </div>
          )
        )}

        {canCheck && sentOn && payment.status !== 'pending' && (
          <div className="mt-3 flex justify-end">
            <Button variant="outline" onClick={() => decide('pending')} disabled={!!busy} className="border-slate-200 text-slate-700">
              {busy === 'pending' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-1.5 h-4 w-4" />}Take this check back
            </Button>
          </div>
        )}
      </PhdPaymentLook>
    </>
  );
}

// One PhD payment opened to be checked: the screenshot beside what the centre entered, then Verify or Reject (with a
// reason). A checked payment can be taken back to "waiting" when the click was wrong.
// payment null: closed. scholar: { _id, name }. canCheck: the PhD Accountant. canSend: the PhD Coordinator, who sends it to
// the accountant (others only look).
export function PhdPaymentCheckDialog({ payment, scholar, canCheck = false, canSend = false, onClose, onChecked }) {
  return (
    <Dialog open={!!payment} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-3xl">
        {payment && <CheckBody key={payment._id} payment={payment} scholar={scholar} canCheck={canCheck} canSend={canSend} onClose={onClose} onChecked={onChecked} />}
      </DialogContent>
    </Dialog>
  );
}
