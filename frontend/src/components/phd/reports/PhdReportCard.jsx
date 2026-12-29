import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CircleAlert, Plus, Receipt, Send, Trash2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { phdApi, phdReportApi } from '@/lib/api';
import { refreshNavCounts } from '@/lib/navCounts';
import { PHD_REPORTS, PHD_REPORT_STAGE, phdDate, phdPayLabel, phdReportNames, phdWorkPastCoordinator, rupee } from '@/lib/phd';
import { PhdPaymentLook } from '@/components/phd/accountant/PhdPaymentCheck';
import { PhdCard } from '@/components/phd/team/PhdScholarParts';
import { PhdNoteDialog } from '@/components/phd/tf/PhdNoteDialog';
import { PhdReportForm } from './PhdReportForm';

// one request: what is asked for with each charge, where it is, its money, and what the PhD Coordinator (canAsk) can do with it
function Asked({ scholar, request: r, canAsk, onOpen, onFresh }) {
  const [open, setOpen] = useState('');   // '' | 'pay' | 'proof' | 'cancel'
  const stage = PHD_REPORT_STAGE[r.stage];
  const live = scholar.status !== 'Cancelled';
  const canPay = canAsk && live && !r.toCheck && r.due > 0;
  const last = r.payments?.[0];
  const names = phdReportNames(r.items);
  const approvedAt = r.approvedAt || r.sentToTfAt, approvedBy = r.approvedBy || r.sentToTfBy;
  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          {r.items.map(i => <p key={i.item} className="text-sm font-semibold text-slate-900">{i.name} <span className="font-normal tabular-nums text-slate-600">{rupee(i.charge)}</span></p>)}
          <p className="mt-0.5 text-xs text-slate-600">Requested on {phdDate(r.askedAt)}{approvedAt ? ` · Verified on ${phdDate(approvedAt)}${approvedBy ? ` by ${approvedBy}` : ''}` : ''}</p>
          <p className="mt-0.5 text-xs tabular-nums text-slate-600">{rupee(r.verified)} verified{r.pending > 0 ? ` · ${rupee(r.pending)} being checked` : ''}{r.due > 0 ? ` · ${rupee(r.due)} not paid` : ''}</p>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${stage.color}`}>{stage.label}</span>
        {onOpen && <Button size="sm" variant="outline" aria-label={`Open the request of ${names}`} onClick={() => onOpen(r._id)} className="border-slate-300 text-slate-800">Open</Button>}
      </div>
      {canAsk && r.toFix && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <Undo2 className="h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1 basis-52"><p className="font-semibold">Payment of {rupee(last.amount)} is rejected</p><p className="whitespace-pre-wrap break-words">{last.statusNote}</p></div>
          {canPay && <Button size="sm" onClick={() => setOpen('pay')} className="h-9 bg-rose-700 text-white hover:bg-rose-800"><Send className="mr-1.5 h-4 w-4" />Correct and send again</Button>}
        </div>
      )}
      {canPay && !r.toFix && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <CircleAlert className="h-4 w-4 shrink-0" /><p className="min-w-0 flex-1 basis-52 font-semibold">{rupee(r.due)} of the charge is not paid yet</p>
          <Button size="sm" onClick={() => setOpen('pay')} className="h-9 bg-teal-700 text-white hover:bg-teal-800"><Plus className="mr-1.5 h-4 w-4" />Add payment</Button>
        </div>
      )}
      {canAsk && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setOpen('proof')} className="border-slate-300 text-slate-800"><Receipt className="mr-1.5 h-4 w-4" />{r.payments.length === 1 ? 'Open payment' : `Open ${r.payments.length} payments`}</Button>
          {!approvedAt && live && <Button size="sm" variant="outline" onClick={() => setOpen('cancel')} className="border-slate-300 text-slate-800"><Trash2 className="mr-1.5 h-4 w-4" />Cancel request</Button>}
        </div>
      )}
      <PhdReportForm open={open === 'pay'} request={r} scholar={scholar} onClose={() => setOpen('')} onDone={onFresh} />
      {open === 'proof' && (
        <Dialog open onOpenChange={o => { if (!o) setOpen(''); }}>
          <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
            <DialogHeader><DialogTitle>{names}</DialogTitle><DialogDescription>{scholar.name}. What was sent to the PhD Accountant.</DialogDescription></DialogHeader>
            <div className="space-y-5">
              {r.payments.map(p => {
                const ps = phdPayLabel(p, 'coordinator');
                return (
                  <PhdPaymentLook key={p._id} payment={p}>
                    <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${ps.color}`}>{p.status === 'pending' ? 'The PhD Accountant is checking it' : `${ps.label}${p.verifiedAt ? ` on ${phdDate(p.verifiedAt)}` : ''}${p.status === 'rejected' && p.statusNote ? `: ${p.statusNote}` : ''}`}</p>
                  </PhdPaymentLook>
                );
              })}
            </div>
          </DialogContent>
        </Dialog>
      )}
      {open === 'cancel' && (
        <PhdNoteDialog open onClose={() => setOpen('')} title="Cancel this request" about={`${names} of ${scholar.name}. The request and its payment are taken off.`} action="Cancel request" tone="bg-red-700 hover:bg-red-800"
          onDone={async () => { await phdReportApi.remove(scholar._id, r._id); toast.success('Request cancelled'); onFresh(); }} />
      )}
    </li>
  );
}

// Shodhganga and the periodic report on the Research Work side of a student. canAsk: the PhD Coordinator, who asks for them here, right
// under the place where the Research Work is sent on, and sees here where each request is. canOpen: the PhD Accountant, whose page of the
// requests opens from here. onChanged(fresh scholar)
export function PhdReportCard({ scholar, canAsk = false, canOpen = false, onChanged }) {
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const requests = scholar.reportRequests || [];
  const asked = requests.flatMap(r => r.items.map(i => i.item));
  // charge: the server's mark on a demand that has to be asked for with a payment
  const free = canAsk ? PHD_REPORTS.filter(([key]) => !asked.includes(key) && (scholar.demands || []).some(d => d._id === key && d.charge)) : [];
  const may = free.length > 0 && scholar.status !== 'Cancelled';
  const ready = phdWorkPastCoordinator(scholar);
  if (!requests.length && !may) return null;
  const fresh = () => { refreshNavCounts(); return phdApi.get(scholar._id).then(onChanged).catch(() => {}); };
  return (
    <PhdCard flush title="Shodhganga and periodic report" about="Only for a student they are requested for. Each has its own charge."
      aside={may && <Button size="sm" disabled={!ready} onClick={() => setAsking(true)} className="bg-violet-700 text-white hover:bg-violet-800"><Plus className="mr-1.5 h-4 w-4" />Request</Button>}>
      <ul className="divide-y divide-slate-100">
        {requests.map(r => <Asked key={r._id} scholar={scholar} request={r} canAsk={canAsk} onFresh={fresh} onOpen={canOpen ? id => navigate(`/phd-report-requests?request=${id}`) : undefined} />)}
        {may && free.map(([key, name]) => (
          <li key={key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3.5">
            <span className="text-sm font-medium text-slate-700">{name}</span><span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">Not requested</span>
          </li>
        ))}
      </ul>
      {may && !ready && <p className="border-t border-slate-100 bg-amber-50 px-5 py-3 text-sm text-amber-900">Send the Research Work to the PhD Accountant first. Then these can be requested here.</p>}
      <PhdReportForm open={asking} free={free} scholar={scholar} onClose={() => setAsking(false)} onDone={fresh} />
    </PhdCard>
  );
}
