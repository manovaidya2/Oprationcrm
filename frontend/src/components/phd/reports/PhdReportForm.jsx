import { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { phdReportApi } from '@/lib/api';
import { EMPTY_PHD_PAYMENT, PHD_REPORTS, digitsOnly, phdDayInput, phdPaymentData, phdPaymentProblem, phdReportNames, rupee } from '@/lib/phd';
import { PhdPaymentFields } from '../PhdPaymentFields';

function Body({ free, request, scholar, onClose, onDone }) {
  const again = !!request;                              // a payment for a request that is there
  const fixed = again && !!request.approvedAt;          // approved already: only the rest of its charge
  const [picked, setPicked] = useState(() => (again ? Object.fromEntries(request.items.map(i => [i.item, String(i.charge)])) : {}));   // item → its charge, for the ticked ones
  const [payment, setPayment] = useState(() => ({ ...EMPTY_PHD_PAYMENT, paidAt: phdDayInput(new Date()), amount: again ? String(request.due || '') : '' }));
  const [typed, setTyped] = useState(false);            // the amount was typed: it does not follow the charges any more
  const [banks, setBanks] = useState([]);
  const [busy, setBusy] = useState(false);
  const chosen = PHD_REPORTS.filter(([key]) => key in picked);
  const total = chosen.reduce((n, [key]) => n + (Number(picked[key]) || 0), 0);
  const paid = again ? request.verified : 0;
  const charges = next => {
    setPicked(next);
    const sum = Object.values(next).reduce((n, v) => n + (Number(v) || 0), 0) - paid;
    if (!typed) setPayment(p => ({ ...p, amount: sum > 0 ? String(sum) : '' }));
  };
  const tick = (key, on) => { const next = { ...picked }; if (on) next[key] = ''; else delete next[key]; charges(next); };

  async function save() {
    const problem = !chosen.length ? 'Tick Shodhganga, the periodic report, or both'
      : chosen.filter(([key]) => !(Number(picked[key]) > 0)).map(([, name]) => `${name}: enter its charge`)[0]
        || phdPaymentProblem(payment, banks.length > 0) || (Number(payment.amount) > total - paid ? `The payment is more than what is to be paid (${rupee(total - paid)})` : '');
    if (problem) return toast.error(problem);
    const data = { ...(fixed ? {} : { items: chosen.map(([item]) => ({ item, charge: Number(picked[item]) })) }), payment: phdPaymentData(payment) };
    setBusy(true);
    try {
      if (again) await phdReportApi.addPayment(scholar._id, request._id, data, payment.screenshot);
      else await phdReportApi.create(scholar._id, data, payment.screenshot);
      toast.success('Sent to the PhD Accountant');
      onDone();
      onClose();
    } catch (e) { toast.error(e.message || 'Could not send it'); }
    finally { setBusy(false); }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{!again ? 'Request Shodhganga or periodic report' : fixed ? 'Add payment' : 'Correct and send again'}</DialogTitle>
        <DialogDescription>{again ? `${phdReportNames(request.items)} of ${scholar.name}. The PhD Accountant checks the payment.` : `${scholar.name}. The PhD Accountant checks the payment and verifies the request.`}</DialogDescription>
      </DialogHeader>
      <div className="space-y-5">
          <fieldset>
            <legend className="text-xs font-semibold text-slate-600">{again ? 'Charge *' : 'What is requested *'}</legend>
            <div className="mt-1 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {(again ? PHD_REPORTS.filter(([key]) => key in picked) : free).map(([key, name]) => {
                const on = key in picked;
                return (
                  <div key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                    {again ? <span className="min-w-0 flex-1 basis-52 text-sm font-semibold text-slate-900">{name}</span> : (
                      <label className="flex min-w-0 flex-1 basis-52 cursor-pointer items-center gap-3 text-sm font-semibold text-slate-900">
                        <input type="checkbox" checked={on} onChange={e => tick(key, e.target.checked)} className="h-5 w-5 shrink-0 accent-violet-700" />
                        {name}
                      </label>
                    )}
                    {on && (fixed ? <span className="text-sm font-semibold tabular-nums text-slate-900">{rupee(picked[key])}</span> : (
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">Charge (₹) *
                        <Input type="text" inputMode="numeric" autoComplete="off" aria-label={`Charge of ${name}`} value={picked[key]} onChange={e => charges({ ...picked, [key]: digitsOnly(e.target.value) })} className="h-10 w-32 border-slate-300 text-right text-base font-semibold tabular-nums text-slate-900" />
                      </label>
                    ))}
                  </div>
                );
              })}
              {(chosen.length > 1 || paid > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-xl bg-slate-50 px-4 py-2.5 text-sm text-slate-700">
                  <span>{paid > 0 ? `Total ${rupee(total)}, ${rupee(paid)} paid already` : 'Total charge'}</span><span className="font-bold tabular-nums text-slate-900">{rupee(total - paid)}</span>
                </div>
              )}
            </div>
          </fieldset>
          <div className="border-t border-slate-200 pt-4">
            <h3 className="mb-3 text-sm font-semibold text-slate-800">Payment *</h3>
            <PhdPaymentFields idPrefix="phd-report-pay" value={payment} onAccounts={setBanks} onChange={v => { if (v.amount !== payment.amount) setTyped(true); setPayment(v); }} />
          </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy} className="border-slate-200">Cancel</Button>
        <Button onClick={save} disabled={busy} className="bg-violet-700 text-white hover:bg-violet-800">
          {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Send to PhD Accountant
        </Button>
      </DialogFooter>
    </>
  );
}

// The PhD Coordinator asks for Shodhganga, the periodic report or both, each with its own charge, with one payment.
// free: those not asked for yet, [key, name] each. request: the payment again after it was rejected (the charges can be corrected), or the
// rest of the charge. onDone(): it is sent to the PhD Accountant
export function PhdReportForm({ open, scholar, free = [], request = null, onClose, onDone }) {
  return (
    <Dialog open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        {open && <Body free={free} request={request} scholar={scholar} onClose={onClose} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}
