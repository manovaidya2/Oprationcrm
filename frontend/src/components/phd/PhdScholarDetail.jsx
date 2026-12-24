import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Check, Loader2, Paperclip, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MEDIA, phdApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import {
  EMPTY_PHD_PAYMENT, PHD_CENTRE_EDITABLE, PHD_PAY_STATUS, PHD_STEPS,
  phdDate, phdPaymentData, phdPaymentProblem, phdStatus, phdStepAt, phdWorkNames, phdWorkProblem, rupee,
} from '@/lib/phd';
import { PhdWorkPicker } from './PhdWorkPicker';
import { PhdPaymentFields } from './PhdPaymentFields';
import { PhdTimelineView } from './PhdTimelineView';


function Card({ title, action, children }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

// where the admission is on its road: done steps ticked, the current one marked "Now"
function Steps({ status }) {
  const at = phdStepAt(status);
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {PHD_STEPS.map((label, i) => {
        const done = at > i;
        const now = at === i;
        return (
          <li key={label} aria-current={now ? 'step' : undefined}
            className={`rounded-xl border px-3 py-2.5 ${done ? 'border-teal-200 bg-teal-50' : now ? 'border-teal-600 bg-white ring-1 ring-teal-600' : 'border-slate-200 bg-slate-50'}`}>
            <div className={`flex items-center gap-1.5 text-xs font-semibold ${done ? 'text-teal-700' : now ? 'text-teal-800' : 'text-slate-400'}`}>
              {done ? <Check className="h-3.5 w-3.5" /> : <span>{i + 1}.</span>}
              <span>{done ? 'Done' : now ? 'Now' : 'Next'}</span>
            </div>
            <div className={`mt-0.5 text-sm font-semibold ${done || now ? 'text-slate-800' : 'text-slate-400'}`}>{i === 0 && now ? 'Fill and submit' : label}</div>
          </li>
        );
      })}
    </ol>
  );
}

function Detail({ label, value }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="break-words text-sm font-medium text-slate-800">{value || <span className="font-normal text-slate-400">Not given</span>}</dd>
    </div>
  );
}

// One PhD scholar, as the centre sees it: where the admission is, the fee and payments, the PhD Work, the details sent.
// readOnly: the PhD team's view of it (every centre): the same page with the centre's name and without the centre's buttons.
// teamPanel(scholar, apply): the PhD team's own part (check, timeline), drawn under the steps. backLabel: where Back goes.
export default function PhdScholarDetail({ scholarId, onBack, onEdit, onChanged, onDeleted, readOnly = false, teamPanel, backLabel = 'PhD Admissions' }) {
  const [scholar, setScholar] = useState(null);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState('');             // '' | 'submit' | 'delete' | 'pay' | 'work'
  const [payOpen, setPayOpen] = useState(false);
  const [payment, setPayment] = useState({ ...EMPTY_PHD_PAYMENT });
  const [accounts, setAccounts] = useState([]);
  const [workOpen, setWorkOpen] = useState(false);
  const [work, setWork] = useState({ selected: true, items: [], otherName: '', fee: '' });

  // asked for on opening, on Try again, and when a PhD admission changes anywhere (the PhD team acted on it)
  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdApi.get(scholarId)
      .then(fresh => { if (alive) { setScholar(fresh); setFailed(''); } })
      .catch(e => { if (alive) setFailed(e.message || 'Could not load the scholar'); });
    return () => { alive = false; };
  }, [scholarId, tick]);
  useLiveRefresh(['phd'], load);

  const apply = fresh => { setScholar(fresh); onChanged?.(fresh); };

  async function submit() {
    setBusy('submit');
    try { apply(await phdApi.submit(scholar._id)); toast.success('Sent to the PhD Coordinator'); }
    catch (e) { toast.error(e.message || 'Could not submit'); }
    finally { setBusy(''); }
  }
  async function removeDraft() {
    if (!confirm(`Delete the draft of "${scholar.name}"? This cannot be undone.`)) return;
    setBusy('delete');
    try { await phdApi.remove(scholar._id); toast.success('Draft deleted'); onDeleted?.(scholar); }
    catch (e) { toast.error(e.message || 'Could not delete'); setBusy(''); }
  }
  async function savePayment() {
    const problem = phdPaymentProblem(payment, accounts.length > 0);
    if (problem) return toast.error(problem);
    setBusy('pay');
    try {
      apply(await phdApi.addPayment(scholar._id, phdPaymentData(payment), payment.screenshot));
      toast.success('Payment added. It waits for the PhD team\'s check.');
      setPayOpen(false);
      setPayment({ ...EMPTY_PHD_PAYMENT });
    } catch (e) { toast.error(e.message || 'Could not add the payment'); }
    finally { setBusy(''); }
  }
  async function removePayment(p) {
    if (!confirm(`Remove this payment of ${rupee(p.amount)}?`)) return;
    try { apply(await phdApi.removePayment(scholar._id, p._id)); toast.success('Payment removed'); }
    catch (e) { toast.error(e.message || 'Could not remove the payment'); }
  }
  async function saveWork() {
    const problem = phdWorkProblem(work);
    if (problem) return toast.error(problem);
    setBusy('work');
    try {
      apply(await phdApi.applyPhdWork(scholar._id, { items: work.items, otherName: work.otherName, fee: Number(work.fee) || 0 }));
      toast.success('PhD Work sent to the PhD Coordinator');
      setWorkOpen(false);
    } catch (e) { toast.error(e.message || 'Could not apply for PhD Work'); }
    finally { setBusy(''); }
  }

  const backLink = (
    <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900">
      <ArrowLeft className="h-4 w-4" />{backLabel}
    </button>
  );
  if (!scholar) {
    return (
      <div className="space-y-4">
        {backLink}
        {failed
          ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{failed} <button type="button" onClick={load} className="ml-2 font-semibold underline">Try again</button></div>
          : <div className="flex h-48 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>}
      </div>
    );
  }

  const st = phdStatus(scholar.status);
  const editable = !readOnly && PHD_CENTRE_EDITABLE.includes(scholar.status);
  const cancelled = scholar.status === 'Cancelled';
  const fees = scholar.fees || {};
  const pw = scholar.phdWork || {};
  const payments = [...(scholar.payments || [])].sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));
  const history = [...(scholar.statusHistory || [])].reverse();
  const universityName = scholar.university?.name || scholar.universityName;

  return (
    <div className="space-y-4">
      <div>
        {backLink}
        <div className="mt-2 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-800">{scholar.name}</h1>
              <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">PhD</span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>
              {scholar.enrollmentNumber && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-700">{scholar.enrollmentNumber}</span>}
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {[readOnly && scholar.center?.name, scholar.subject && `PhD in ${scholar.subject}`, universityName, scholar.session].filter(Boolean).join(' · ') || 'PhD details not filled yet'}
            </p>
          </div>
          {editable && (
            <div className="flex flex-wrap items-center gap-2">
              {scholar.status === 'Draft' && (
                <Button variant="outline" onClick={removeDraft} disabled={!!busy} className="border-slate-200 text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600">
                  <Trash2 className="mr-1.5 h-4 w-4" />Delete draft
                </Button>
              )}
              <Button variant="outline" onClick={() => onEdit(scholar)} disabled={!!busy} className="border-teal-300 text-teal-800 hover:bg-teal-50">
                <Pencil className="mr-1.5 h-4 w-4" />Edit form
              </Button>
              <Button onClick={submit} disabled={!!busy} className="bg-teal-700 text-white hover:bg-teal-800">
                {busy === 'submit' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
                {scholar.status === 'Changes_Requested' ? 'Send again to PhD Coordinator' : 'Submit to PhD Coordinator'}
              </Button>
            </div>
          )}
        </div>
      </div>

      {scholar.status === 'Changes_Requested' && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Sent back for correction</p>
            <p className="mt-0.5 whitespace-pre-wrap">{scholar.changesRequested || 'Please check the details and send it again.'}</p>
          </div>
        </div>
      )}
      {scholar.status === 'On_Hold' && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-orange-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Put on hold by the PhD Accountant</p>
            <p className="mt-0.5 whitespace-pre-wrap">{scholar.holdReason || 'The PhD Accountant will take the hold off after checking.'}</p>
          </div>
        </div>
      )}
      {scholar.status === 'Draft' && (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">This is a draft. The PhD team sees it only after you submit it.</p>
      )}
      {cancelled && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">This admission is cancelled.{scholar.cancelReason ? ` ${scholar.cancelReason}` : ''}</p>}

      {!cancelled && <Steps status={scholar.status} />}

      {teamPanel?.(scholar, apply)}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title="Fee and payments"
            action={!cancelled && !readOnly && (
              <Button size="sm" onClick={() => setPayOpen(true)} className="bg-teal-700 text-white hover:bg-teal-800"><Plus className="mr-1 h-4 w-4" />Add payment</Button>
            )}>
            <dl className="grid grid-cols-3 gap-3">
              {[
                ['Admission fee', rupee(fees.admissionFee), 'text-slate-800'],
                ['Paid', rupee(fees.paid), 'text-emerald-700'],
                ['Balance', rupee(fees.due), fees.due > 0 ? 'text-amber-700' : 'text-slate-800'],
              ].map(([label, value, tone]) => (
                <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className={`text-base font-bold tabular-nums ${tone}`}>{value}</dd>
                </div>
              ))}
            </dl>
            {fees.pending > 0 && <p className="mt-2 text-xs text-slate-500">{rupee(fees.pending)} of the paid amount is waiting for the PhD team's check.</p>}

            {payments.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">No payment added yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[620px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                      <th scope="col" className="w-[17%] py-2 pr-3 font-semibold">Date</th>
                      <th scope="col" className="w-[16%] py-2 pr-3 font-semibold">Amount</th>
                      <th scope="col" className="w-[30%] py-2 pr-3 font-semibold">Mode and UTR</th>
                      <th scope="col" className="w-[22%] py-2 pr-3 font-semibold">Status</th>
                      <th scope="col" className="w-[15%] py-2 font-semibold">Proof</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map(p => {
                      const ps = PHD_PAY_STATUS[p.status] || PHD_PAY_STATUS.pending;
                      return (
                        <tr key={p._id} className="border-b border-slate-100 last:border-0">
                          <td className="py-2.5 pr-3 text-slate-700">{phdDate(p.paidAt)}</td>
                          <td className="py-2.5 pr-3 font-semibold tabular-nums text-slate-800">{rupee(p.amount)}</td>
                          <td className="py-2.5 pr-3 text-slate-700">
                            <div>{p.mode}{p.paidToAccountLabel ? ` · ${p.paidToAccountLabel}` : ''}</div>
                            <div className="break-all font-mono text-xs text-slate-500">{p.utrRef}</div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ps.color}`}>{ps.label}</span>
                            {p.status === 'rejected' && p.statusNote && <div className="mt-1 text-xs text-red-600">{p.statusNote}</div>}
                          </td>
                          <td className="py-2.5">
                            <div className="flex items-center gap-2">
                              {p.paymentScreenshot ? <a href={`${MEDIA}${p.paymentScreenshot}`} target="_blank" rel="noreferrer" className="text-sm font-medium text-teal-700 hover:underline">View</a> : <br />}
                              {editable && p.status === 'pending' && (
                                <button type="button" onClick={() => removePayment(p)} aria-label={`Remove payment of ${rupee(p.amount)}`} className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600">
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="PhD Work"
            action={pw.selected && pw.appliedWith === 'later' && pw.status === 'Requested' && (
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-700">Sent to PhD Coordinator</span>
            )}>
            {pw.selected ? (
              <>
                <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {phdWorkNames(pw).map(name => (
                    <li key={name} className="flex items-start gap-2 text-sm text-slate-800"><Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" /><span>{name}</span></li>
                  ))}
                </ul>
                {!phdWorkNames(pw).length && <p className="text-sm text-amber-700">No work is ticked yet. Open the form and tick what is needed.</p>}
                <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-600">
                  PhD Work fee: <span className="font-bold tabular-nums text-slate-800">{rupee(pw.fee)}</span> <span className="text-slate-500">(apart from the admission fee)</span>
                  <span className="text-slate-400"> · {pw.appliedWith === 'later' ? 'applied' : 'added with the admission'} on {phdDate(pw.appliedAt)}</span>
                </p>
                {scholar.workTimeline?.startDate && (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <h3 className="mb-3 text-sm font-semibold text-slate-800">PhD Work timeline</h3>
                    <PhdTimelineView timeline={scholar.workTimeline} now={scholar.workTimelineNow} work cancelled={cancelled} />
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-slate-500">
                  {readOnly ? 'PhD Work is not added.' : editable ? 'PhD Work is not added. You can add it in the form before you submit.' : 'PhD Work is not added. You can apply for it now: guide, topic, synopsis, thesis and more, with one fee.'}
                </p>
                {!editable && !cancelled && !readOnly && (
                  <Button variant="outline" onClick={() => { setWork({ selected: true, items: [], otherName: '', fee: '' }); setWorkOpen(true); }} className="shrink-0 border-teal-300 text-teal-800 hover:bg-teal-50">
                    <Plus className="mr-1.5 h-4 w-4" />Apply for PhD Work
                  </Button>
                )}
              </div>
            )}
          </Card>

          {!readOnly && (
            <Card title={scholar.timeline?.startDate ? 'Admission timeline' : 'From the PhD team'}>
              {scholar.timeline?.startDate ? (
                <PhdTimelineView timeline={scholar.timeline} now={scholar.timelineNow} fees={fees} cancelled={cancelled} />
              ) : (
                <p className="text-sm text-slate-500">
                  After the PhD Coordinator checks this admission, the admission timeline (4 phases with their dates) will show here.
                </p>
              )}
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card title="Scholar details">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              {readOnly && <div className="col-span-2"><Detail label="Centre" value={[scholar.center?.name, scholar.center?.city].filter(Boolean).join(', ')} /></div>}
              <Detail label="Father's name" value={scholar.fatherName} />
              <Detail label="Mother's name" value={scholar.motherName} />
              <Detail label="Date of birth" value={scholar.dob ? phdDate(scholar.dob) : ''} />
              <Detail label="Gender" value={scholar.gender} />
              <Detail label="Category" value={scholar.category} />
              <Detail label="Aadhaar number" value={scholar.aadharNumber} />
              <Detail label="Phone" value={scholar.phone} />
              <Detail label="Email" value={scholar.email} />
              <div className="col-span-2"><Detail label="Address" value={[scholar.address, scholar.city, scholar.state, scholar.pinCode].filter(Boolean).join(', ')} /></div>
              <Detail label="University" value={universityName} />
              <Detail label="PhD subject" value={scholar.subject} />
              <Detail label="Session" value={scholar.session} />
              <Detail label="Mode" value={scholar.studyMode} />
            </dl>
          </Card>

          <Card title="Qualifications">
            {(scholar.qualifications || []).length === 0 ? <p className="text-sm text-slate-500">Not filled yet.</p> : (
              <ul className="space-y-2.5">
                {scholar.qualifications.map(q => (
                  <li key={q.exam} className="text-sm">
                    <div className="font-semibold text-slate-800">{q.exam}{q.course ? ` (${q.course})` : ''}</div>
                    <div className="text-slate-500">{[q.board, q.year, q.percent && `${q.percent}%`].filter(Boolean).join(' · ') || 'No details'}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={readOnly ? 'Documents from the centre' : 'Documents you uploaded'}>
            {(scholar.documents || []).length === 0 ? <p className="text-sm text-slate-500">No document uploaded yet.</p> : (
              <ul className="space-y-2">
                {scholar.documents.map(d => (
                  <li key={d._id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2 text-slate-800"><Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" /><span className="truncate">{d.name}</span></span>
                    <a href={`${MEDIA}${d.fileUrl}`} target="_blank" rel="noreferrer" className="shrink-0 font-medium text-teal-700 hover:underline">View</a>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="History">
            <ol className="space-y-3">
              {history.map((h, i) => (
                <li key={i} className="text-sm">
                  <div className="font-medium text-slate-800">{h.note || phdStatus(h.status).label}</div>
                  <div className="text-xs text-slate-500">{phdDate(h.at)}{h.changedBy?.name ? ` · ${h.changedBy.name}` : ''}</div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      <Dialog open={payOpen} onOpenChange={open => { if (!busy) setPayOpen(open); }}>
        <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add payment</DialogTitle>
            <DialogDescription>{scholar.name} · balance {rupee(fees.due)}. The payment waits for the PhD team's check.</DialogDescription>
          </DialogHeader>
          <PhdPaymentFields value={payment} onChange={setPayment} onAccounts={setAccounts} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayOpen(false)} disabled={busy === 'pay'} className="border-slate-200">Cancel</Button>
            <Button onClick={savePayment} disabled={busy === 'pay'} className="bg-teal-700 text-white hover:bg-teal-800">
              {busy === 'pay' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Add payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={workOpen} onOpenChange={open => { if (!busy) setWorkOpen(open); }}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Apply for PhD Work</DialogTitle>
            <DialogDescription>{scholar.name}. Tick everything that is needed now: PhD Work can be applied for once, with one fee for all of it.</DialogDescription>
          </DialogHeader>
          <PhdWorkPicker value={work} onChange={setWork} optional={false} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setWorkOpen(false)} disabled={busy === 'work'} className="border-slate-200">Cancel</Button>
            <Button onClick={saveWork} disabled={busy === 'work'} className="bg-teal-700 text-white hover:bg-teal-800">
              {busy === 'work' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Send to PhD Coordinator
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
