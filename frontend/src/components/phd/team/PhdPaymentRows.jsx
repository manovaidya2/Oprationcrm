import { Button } from '@/components/ui/button';
import { MEDIA } from '@/lib/api';
import { phdDate, phdPayLabel, phdPaymentCheckable, phdPayToSend, rupee } from '@/lib/phd';
import { PhdProofThumb } from './PhdScholarParts';

// The payments of one side of a scholar (the admission fee, or the Research Work charge), as the PhD team sees them.
// onOpen(id) opens a payment with its proof; canCheck: the PhD Accountant, who verifies or rejects a
// payment that was sent to him; canSend: the PhD Coordinator, who sends a new one to the accountant.
export function PhdPaymentRows({ payments, onOpen, canCheck, canSend }) {
  return (
    <ul className="divide-y divide-slate-100">
      {payments.map(p => {
        const ps = phdPayLabel(p, canSend ? 'coordinator' : canCheck ? 'accountant' : '');
        const todo = canCheck && p.status === 'pending' && phdPaymentCheckable(p) ? 'Check payment' : canSend && phdPayToSend(p) ? 'Open and send' : '';
        const proof = p.paymentScreenshot ? `${MEDIA}${p.paymentScreenshot}` : '';
        const from = [p.bankName, p.accountHolder, p.accountNumber && `a/c ${p.accountNumber}`, p.ifscCode].filter(Boolean).join(' · ');
        return (
          <li key={p._id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
            <button type="button" onClick={() => onOpen(p._id)} aria-label={`Open the payment of ${rupee(p.amount)}`}
              className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 hover:border-teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
              <PhdProofThumb src={proof} />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-bold tabular-nums text-slate-900">{rupee(p.amount)}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ps.color}`}>{ps.label}</span>
              </div>
              <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-slate-700">
                <span>{phdDate(p.paidAt)}</span>
                <span>{p.mode}</span>
                <span>into <span className="font-medium text-slate-900">{p.paidToAccountLabel || 'PhD bank not named'}</span></span>
              </div>
              <div className="mt-0.5 break-all font-mono text-xs text-slate-600">UTR {p.utrRef || 'not given'}</div>
              {from && <div className="mt-0.5 text-xs text-slate-500">From {from}</div>}
              {p.note && <div className="mt-0.5 text-xs text-slate-500">Note: {p.note}</div>}
              {p.status === 'verified' && <div className="mt-1 text-xs text-emerald-700">Verified{p.verifiedBy?.name ? ` by ${p.verifiedBy.name}` : ''}{p.verifiedAt ? ` on ${phdDate(p.verifiedAt)}` : ''}</div>}
              {p.status === 'rejected' && <div className="mt-1 text-xs text-red-700">Rejected{p.verifiedAt ? ` on ${phdDate(p.verifiedAt)}` : ''}{p.statusNote ? `: ${p.statusNote}` : ''}</div>}
            </div>
            <Button onClick={() => onOpen(p._id)} variant={todo ? 'default' : 'outline'}
              className={`h-10 shrink-0 ${todo ? 'bg-teal-700 text-white hover:bg-teal-800' : 'border-slate-300 text-slate-800'}`}>
              {todo || 'Open proof'}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
