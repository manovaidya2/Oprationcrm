import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Check, Loader2, Paperclip, Pencil, Plus, Send, Trash2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MEDIA, phdApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import {
  EMPTY_PHD_PAYMENT, EMPTY_PHD_WORK, PHD_CENTRE_EDITABLE, PHD_PAY_STATUS, PHD_STEPS, PHD_WORK_STAGE,
  phdDate, phdPaymentData, phdPaymentProblem, phdCentreStatus, phdStepAt, phdWorkData, phdWorkProblem, rupee,
} from '@/lib/phd';
import { PhdWorkPicker } from './PhdWorkPicker';
import { PhdPaymentFields } from './PhdPaymentFields';
import { PhdTimelineView } from './PhdTimelineView';
import PhdFormsView from './forms/PhdFormsView';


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

// The payments of one side (the admission fee, or the Research Work charge). editable: a waiting one can still be removed.
function PaymentsTable({ rows, editable, onRemove }) {
  return (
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
          {rows.map(p => {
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
                      <button type="button" onClick={() => onRemove(p)} aria-label={`Remove payment of ${rupee(p.amount)}`} className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600">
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
  );
}

// One PhD scholar, as the centre sees it: where the admission is, the fee and payments, the Research Work, the details sent.
// readOnly: the PhD team's view of it (every centre): the same page with the centre's name and without the centre's buttons.
// teamPanel(scholar, apply): the PhD team's own part (check, timeline), drawn under the steps. backLabel: where Back goes.
export default function PhdScholarDetail({ scholarId, onBack, onEdit, onChanged, onDeleted, readOnly = false, teamPanel, backLabel = 'PhD Admissions' }) {
  const [scholar, setScholar] = useState(null);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState('');             // '' | 'submit' | 'delete' | 'pay' | 'work'
  const [payOpen, setPayOpen] = useState(false);
  const [payFor, setPayFor] = useState('admission');   // 'admission' (the admission fee) | 'work' (the Research Work charge)
  const [payment, setPayment] = useState({ ...EMPTY_PHD_PAYMENT });
  const [accounts, setAccounts] = useState([]);
  const [workOpen, setWorkOpen] = useState(false);
  const [work, setWork] = useState({ ...EMPTY_PHD_WORK, selected: true });
  const [fixOpen, setFixOpen] = useState(false);    // the Research Work request was sent back: correct it and send again
  const [fix, setFix] = useState({ ...EMPTY_PHD_WORK, selected: true });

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
      apply(await phdApi.addPayment(scholar._id, { ...phdPaymentData(payment), ...(payFor === 'work' ? { purpose: 'work' } : {}) }, payment.screenshot));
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
    // the request goes with a payment of its charge
    const problem = phdWorkProblem(work) || phdPaymentProblem(payment, accounts.length > 0);
    if (problem) return toast.error(problem);
    setBusy('work');
    try {
      apply(await phdApi.applyPhdWork(scholar._id, { ...phdWorkData(work), payment: phdPaymentData(payment) },
        { workDocument: work.document, paymentScreenshot: payment.screenshot }));
      toast.success('Research Work and its payment sent to the PhD team');
      setWorkOpen(false);
      setPayment({ ...EMPTY_PHD_PAYMENT });
    } catch (e) { toast.error(e.message || 'Could not apply for Research Work'); }
    finally { setBusy(''); }
  }

  function openFix() {
    const w = scholar.phdWork || {};
    setFix({ ...EMPTY_PHD_WORK, selected: true, fee: String(w.fee || ''), orcidId: w.orcidId || '', savedDocument: w.document?.fileUrl ? w.document : null });
    setFixOpen(true);
  }
  async function sendFix() {
    const problem = phdWorkProblem(fix);
    if (problem) return toast.error(problem);
    setBusy('fix');
    try {
      apply(await phdApi.resendPhdWork(scholar._id, phdWorkData(fix), { workDocument: fix.document }));
      toast.success('Research Work sent again to the PhD Coordinator');
      setFixOpen(false);
    } catch (e) { toast.error(e.message || 'Could not send the Research Work again'); }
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

  const st = phdCentreStatus(scholar.status);
  const ready = ['application', 'entrance', 'rest'].every(k => scholar.forms?.[k]?.complete);   // everything needed to submit
  const editable = !readOnly && PHD_CENTRE_EDITABLE.includes(scholar.status);
  const workStage = PHD_WORK_STAGE[scholar.workStage];
  const sentBack = scholar.workStage === 'back' && scholar.status !== 'Cancelled';
  const cancelled = scholar.status === 'Cancelled';
  const fees = scholar.fees || {};
  const pw = scholar.phdWork || {};
  const payments = [...(scholar.payments || [])].sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));
  // the two are kept apart: a Research Work payment is never counted in the admission fee
  const admissionPays = payments.filter(x => x.purpose !== 'work');
  const workPays = payments.filter(x => x.purpose === 'work');
  const workFees = fees.work || {};
  const openPay = side => { setPayFor(side); setPayment({ ...EMPTY_PHD_PAYMENT }); setPayOpen(true); };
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
              <Button variant={ready ? 'outline' : 'default'} onClick={() => onEdit(scholar)} disabled={!!busy} className={ready ? 'border-teal-300 text-teal-800 hover:bg-teal-50' : 'bg-teal-700 text-white hover:bg-teal-800'}>
                <Pencil className="mr-1.5 h-4 w-4" />{ready ? 'Edit form' : 'Continue filling'}
              </Button>
              {ready && <Button onClick={submit} disabled={!!busy} className="bg-teal-700 text-white hover:bg-teal-800">
                {busy === 'submit' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
                {scholar.status === 'Changes_Requested' ? 'Send again to PhD Coordinator' : 'Submit to PhD Coordinator'}
              </Button>}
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
            <p className="font-semibold">Put on hold by the PhD team</p>
            <p className="mt-0.5 whitespace-pre-wrap">{scholar.holdReason || 'The hold will be taken off after checking.'}</p>
          </div>
        </div>
      )}
      {scholar.status === 'Draft' && (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">This is a draft. The PhD team sees it only after you submit it.{!ready && ' You can submit it when both forms are complete and the fee and documents PDF are added.'}</p>
      )}
      {cancelled && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">This admission is cancelled.{scholar.cancelReason ? ` ${scholar.cancelReason}` : ''}</p>}

      {!cancelled && <Steps status={scholar.status} />}

      {teamPanel?.(scholar, apply)}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title="Fee and payments"
            action={!cancelled && !readOnly && (
              <Button size="sm" onClick={() => openPay('admission')} className="bg-teal-700 text-white hover:bg-teal-800"><Plus className="mr-1 h-4 w-4" />Add payment</Button>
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

            {admissionPays.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">No payment added yet.</p>
            ) : (
              <PaymentsTable rows={admissionPays} editable={editable} onRemove={removePayment} />
            )}
          </Card>

          <Card title="Research Work"
            action={pw.selected && (
              <span className="flex flex-wrap items-center justify-end gap-2">
                {!cancelled && workStage && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${workStage.color}`}>{workStage.centre}</span>}
                {!cancelled && !readOnly && <Button size="sm" onClick={() => openPay('work')} className="bg-teal-700 text-white hover:bg-teal-800"><Plus className="mr-1 h-4 w-4" />Add payment</Button>}
              </span>
            )}>
            {pw.selected ? (
              <>
                {sentBack && (
                  <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
                    <p className="flex items-center gap-2 font-semibold"><Undo2 className="h-4 w-4 shrink-0" />Sent back by the PhD Coordinator</p>
                    <p className="mt-1 whitespace-pre-wrap break-words">{pw.sentBackReason || 'No reason was written.'}</p>
                    {!readOnly && (
                      <>
                        <p className="mt-2 text-xs text-rose-800">Correct the charge here. To pay more, press Add payment first. Then send it again.</p>
                        <Button size="sm" onClick={openFix} className="mt-2 bg-rose-700 text-white hover:bg-rose-800"><Send className="mr-1.5 h-4 w-4" />Correct and send again</Button>
                      </>
                    )}
                  </div>
                )}
                <dl className="grid grid-cols-3 gap-3">
                  {[
                    ['Research Work charge', rupee(pw.fee), 'text-slate-800'],
                    ['Paid', rupee(workFees.paid), 'text-emerald-700'],
                    ['Balance', rupee(workFees.due), workFees.due > 0 ? 'text-amber-700' : 'text-slate-800'],
                  ].map(([label, value, tone]) => (
                    <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                      <dt className="text-xs text-slate-500">{label}</dt>
                      <dd className={`text-base font-bold tabular-nums ${tone}`}>{value}</dd>
                    </div>
                  ))}
                </dl>
                {workFees.pending > 0 && <p className="mt-2 text-xs text-slate-500">{rupee(workFees.pending)} of the paid amount is waiting for the PhD team's check.</p>}
                <p className="mt-2 flex items-start gap-2 text-sm text-slate-600">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                  <span>{pw.appliedWith === 'later' ? 'Applied' : 'Added with the admission'} on {phdDate(pw.appliedAt)}. The charge is apart from the admission fee.</span>
                </p>
                {workPays.length > 0 && <PaymentsTable rows={workPays} editable={editable} onRemove={removePayment} />}
                {(pw.orcidId || pw.document?.fileUrl) && (
                  <dl className="mt-2 space-y-1 text-sm text-slate-600">
                    {pw.orcidId && <div><dt className="inline">ORCID iD: </dt><dd className="inline font-semibold tabular-nums text-slate-800">{pw.orcidId}</dd></div>}
                    {pw.document?.fileUrl && (
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <dt>Document:</dt>
                        <dd className="min-w-0 break-all font-medium text-slate-800">{pw.document.fileName || 'Uploaded file'}</dd>
                        <dd><a href={`${MEDIA}${pw.document.fileUrl}`} target="_blank" rel="noreferrer" className="font-medium text-teal-700 hover:underline">View</a></dd>
                      </div>
                    )}
                  </dl>
                )}
                {scholar.workTimeline?.startDate && (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <h3 className="mb-3 text-sm font-semibold text-slate-800">Research Work timeline</h3>
                    <PhdTimelineView timeline={scholar.workTimeline} now={scholar.workTimelineNow} work cancelled={cancelled} />
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-slate-500">
                  {readOnly ? 'Research Work is not added.' : editable ? 'Research Work is not added. You can add it in the form before you submit.' : 'Research Work is not added. You can apply for it now.'}
                </p>
                {!editable && !cancelled && !readOnly && (
                  <Button variant="outline" onClick={() => { setWork({ ...EMPTY_PHD_WORK, selected: true }); setPayment({ ...EMPTY_PHD_PAYMENT }); setWorkOpen(true); }} className="shrink-0 border-teal-300 text-teal-800 hover:bg-teal-50">
                    <Plus className="mr-1.5 h-4 w-4" />Apply for Research Work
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
          <Card title="Forms"><PhdFormsView scholar={scholar} onFill={editable ? step => onEdit(scholar, step) : undefined} /></Card>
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
            </dl>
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
                  <div className="font-medium text-slate-800">{h.note || phdCentreStatus(h.status).label}</div>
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
            <DialogTitle>{payFor === 'work' ? 'Add Research Work payment' : 'Add payment'}</DialogTitle>
            <DialogDescription>{scholar.name} · {payFor === 'work' ? `Research Work balance ${rupee(workFees.due)}` : `balance ${rupee(fees.due)}`}. The payment waits for the PhD team's check.</DialogDescription>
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

      <Dialog open={fixOpen} onOpenChange={open => { if (!busy) setFixOpen(open); }}>
        <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Correct Research Work</DialogTitle>
            <DialogDescription>{scholar.name}. Correct what the PhD Coordinator asked for and send it again.</DialogDescription>
          </DialogHeader>
          {scholar.phdWork?.sentBackReason && <p className="whitespace-pre-wrap break-words rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">{scholar.phdWork.sentBackReason}</p>}
          <PhdWorkPicker value={fix} onChange={setFix} optional={false} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setFixOpen(false)} disabled={busy === 'fix'} className="border-slate-200">Cancel</Button>
            <Button onClick={sendFix} disabled={busy === 'fix'} className="bg-teal-700 text-white hover:bg-teal-800">
              {busy === 'fix' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Send again to PhD Coordinator
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={workOpen} onOpenChange={open => { if (!busy) setWorkOpen(open); }}>
        <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Apply for Research Work</DialogTitle>
            <DialogDescription>{scholar.name}. Research Work can be applied for once, with a payment. Its charge is apart from the admission fee.</DialogDescription>
          </DialogHeader>
          <PhdWorkPicker value={work} onChange={setWork} optional={false} />
          <div className="border-t border-slate-200 pt-4">
            <h3 className="mb-3 text-sm font-semibold text-slate-800">Payment *</h3>
            <PhdPaymentFields value={payment} onChange={setPayment} onAccounts={setAccounts} />
          </div>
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
