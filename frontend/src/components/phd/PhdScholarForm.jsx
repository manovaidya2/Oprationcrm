import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Loader2, Paperclip, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MEDIA, centersApi, phdApi, universitiesApi } from '@/lib/api';
import { activeUniversities } from '@/lib/universities';
import {
  EMPTY_PHD_PAYMENT, EMPTY_PHD_WORK, PHD_DOCUMENTS_NAME,
  digitsOnly, phdDate, phdPaymentData, phdPaymentProblem, phdPdfProblem, phdWorkData, phdWorkProblem, rupee,
} from '@/lib/phd';
import { PaperContext, paperId, todayInput } from '@/lib/phdForms';
import { usePhdPaper } from '@/lib/usePhdPaper';
import { PhdWorkPicker } from './PhdWorkPicker';
import { PhdPaymentFields } from './PhdPaymentFields';
import PhdApplicationPaper from './forms/PhdApplicationPaper';
import PhdEntrancePaper from './forms/PhdEntrancePaper';

const STEPS = [
  { no: 1, key: 'application', label: 'Application Form' },
  { no: 2, key: 'entrance', label: 'Entrance Exam Form' },
  { no: 3, key: 'rest', label: 'Fee, documents and payment' },
];
const SESSIONS = ['2025-2028', '2024-2027', '2023-2026', '2022-2025', '2021-2024', '2020-2023', '2019-2022',
  '2018-2021', '2017-2020', '2016-2019', '2015-2018', '2014-2017', '2013-2016'];
const isNecu = u => /north\s*east\s*christian/i.test(u.name || '') || /^necu$/i.test(u.shortName || '');
// the first step that is not complete (3 when both forms are)
const openStep = s => (!s?.forms?.application?.complete ? 1 : !s.forms.entrance.complete ? 2 : 3);
// the second form starts with what is most likely: today's date, and the subject as the major area
const withDefaults = d => ({ ...d, entranceForm: { ...d.entranceForm, date: d.entranceForm.date || todayInput(), majorArea: d.entranceForm.majorArea || d.subject } });
const workOf = s => (s?.phdWork?.selected
  ? { ...EMPTY_PHD_WORK, selected: true, fee: s.phdWork.fee ? String(s.phdWork.fee) : '', orcidId: s.phdWork.orcidId || '', savedDocument: s.phdWork.document?.fileUrl ? s.phdWork.document : null }
  : { ...EMPTY_PHD_WORK });

function Section({ title, hint, children }) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Field({ id, label, className = '', children, ...props }) {
  return (
    <div className={className}>
      <Label htmlFor={id} className="text-xs font-semibold text-slate-600">{label}</Label>
      {children || <Input id={id} className="mt-1 h-10 border-slate-200" {...props} />}
    </div>
  );
}

// The PhD admission of a centre, in three steps: the Application Form, the Entrance Exam Form (it opens when the first is
// complete and takes the matching details from it), then the fee, payment and documents PDF. It can be sent to the PhD
// Coordinator only when all three are complete. What is still missing is told by the server on every save.
// scholar: a draft / a form sent back for correction; startStep: the step to open it at.
export default function PhdScholarForm({ centerId, scholar, startStep, onBack, onSaved }) {
  const [saved, setSaved] = useState(scholar || null);      // as it is on the server
  const [step, setStep] = useState(() => Math.min(startStep || openStep(scholar), openStep(scholar)));
  // marks: the fields still to fill, red after "Save and continue"
  const { data, setData, set, marks, setMarks, touch, dirty, files: images, restart, paper } = usePhdPaper(saved, d => (openStep(scholar) > 1 ? withDefaults(d) : d));
  const sentBack = saved?.status === 'Changes_Requested';
  // the documents: one PDF. pdf = a file chosen now; removePdf = take off the one saved earlier
  const [pdf, setPdf] = useState(null);
  const [removePdf, setRemovePdf] = useState(false);
  const savedPdf = removePdf ? null : (saved?.documents || [])[0] || null;
  const hasPdf = !!(pdf || savedPdf);
  const [work, setWork] = useState(() => workOf(scholar));
  const [allPayments, setPayments] = useState(() => scholar?.payments || []);   // already saved
  // the two are kept apart: the Payment section is about the admission fee, the Research Work has its own payment
  const payments = allPayments.filter(p => p.purpose !== 'work');
  const workPays = allPayments.filter(p => p.purpose === 'work');
  const [workPayment, setWorkPayment] = useState({ ...EMPTY_PHD_PAYMENT });   // typed now, for the Research Work charge
  const [payOn, setPayOn] = useState(false);
  const [payment, setPayment] = useState({ ...EMPTY_PHD_PAYMENT });
  const [accounts, setAccounts] = useState([]);
  const [universities, setUniversities] = useState([]);
  const [saving, setSaving] = useState('');   // '' | 'draft' | 'next' | 'submit'
  const top = useRef(null);

  const form = data;
  const current = form.session?.trim().replace(/\s*[-\u2013\u2014/]\s*/g, '-').replace(/-(\d{2})$/, '-20$1').replace(/^2020-2024$/, '2020-2023');
  const session = SESSIONS.find(range => range === current || range.slice(0, 4) === current) || '';

  // the universities this centre may apply to (all active ones when no list was set for it); NECU is chosen by itself
  useEffect(() => {
    let alive = true;
    const keep = scholar?.university?._id || scholar?.university;
    const use = list => {
      if (!alive) return;
      setUniversities(list);
      const necu = list.find(isNecu) || (list.length === 1 ? list[0] : null);
      if (necu) setData(d => (d.universityId ? d : { ...d, universityId: String(necu._id) }));
    };
    const all = () => universitiesApi.getAll().then(list => use(activeUniversities(list, keep))).catch(() => {});
    if (!centerId) { all(); return () => { alive = false; }; }
    centersApi.getOne(centerId)
      .then(center => {
        const allowed = center?.allowedUniversities || [];
        if (!allowed.length) return all();
        use(activeUniversities(allowed, keep));
      })
      .catch(all);
    return () => { alive = false; };
  }, [centerId, scholar, setData]);

  const admissionFee = Number(form.admissionFee) || 0;
  const workFee = work.selected ? Number(work.fee) || 0 : 0;
  const alreadyPaid = payments.filter(p => p.status !== 'rejected').reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const payingNow = payOn ? Number(payment.amount) || 0 : 0;

  function pickPdf(file) {
    const problem = phdPdfProblem(file);
    if (problem) { toast.error(problem); return; }
    touch();
    setPdf(file);
    setRemovePdf(false);
  }
  // the chosen file is dropped; a PDF saved earlier is taken off when the form is saved
  function clearPdf() {
    touch();
    if (pdf) setPdf(null);
    else setRemovePdf(true);
  }

  async function removePayment(p) {
    if (!confirm(`Remove this payment of ${rupee(p.amount)}?`)) return;
    try {
      const fresh = await phdApi.removePayment(saved._id, p._id);
      setPayments(fresh.payments || []);
      toast.success('Payment removed');
    } catch (e) { toast.error(e.message || 'Could not remove the payment'); }
  }

  function show(no) {
    setStep(no);
    setMarks(new Set());
    if (no === 2) setData(withDefaults);
    setTimeout(() => top.current?.scrollIntoView({ block: 'start' }), 0);
  }
  // red marks on what is missing, and the first of it on the screen
  function showMissing(missing) {
    setMarks(new Set(missing.map(m => m.key)));
    setTimeout(() => { const el = document.getElementById(paperId(missing[0].key)); el?.focus({ preventScroll: true }); el?.parentElement?.scrollIntoView({ block: 'center' }); }, 0);
  }

  // everything typed so far goes to the server together, whichever step is open. how: draft | next | submit; goTo: the step wanted
  async function save(how, goTo = step + 1) {
    if (!form.name.trim()) {
      if (step !== 1) show(1);
      showMissing([{ key: 'name' }]);
      return toast.error("Fill the student's name first");
    }
    const withPayment = payOn && step === 3;
    if (withPayment) {
      const payErr = phdPaymentProblem(payment, accounts.length > 0);
      if (payErr) return toast.error(payErr);
    }
    // Research Work goes with a payment of its charge: one saved earlier, or the one typed now
    const workPaid = workPays.some(p => p.status !== 'rejected');
    const workPayTyped = !!(workPayment.amount || workPayment.utrRef || workPayment.screenshot);
    const withWorkPayment = !!work.selected && step === 3 && (workPayTyped || (how === 'submit' && !workPaid));
    if (withWorkPayment) {
      const payErr = phdWorkProblem(work) || phdPaymentProblem(workPayment, accounts.length > 0);
      if (payErr) return toast.error(payErr.replace(/^Payment:/, 'Research Work payment:'));
    }
    if (how === 'submit') {
      if (!session) return toast.error('Please select a PhD session');
      if (!form.universityId) return toast.error('Please select a university');
      if (!(admissionFee > 0)) return toast.error('Enter the admission fee');
      const workErr = phdWorkProblem(work);
      if (workErr) return toast.error(workErr);
      if (!hasPdf) return toast.error('Upload the documents PDF');
      if (!withPayment && !payments.some(p => p.status !== 'rejected') && !confirm('No payment is added. Send the admission without a payment?')) return;
    }

    const files = images();
    if (pdf) files.documentsPdf = pdf;
    if (work.selected && work.document) files.workDocument = work.document;
    const body = {
      ...data,
      session: session || data.session,
      admissionFee,
      phdWork: phdWorkData(work),
      removeDocuments: removePdf && !pdf,
      submit: how === 'submit',
      ...(saved ? {} : { centerId }),
    };
    if (withPayment) { body.payment = phdPaymentData(payment); files.paymentScreenshot = payment.screenshot; }
    if (withWorkPayment) { body.workPayment = phdPaymentData(workPayment); files.workPaymentScreenshot = workPayment.screenshot; }

    setSaving(how);
    try {
      const fresh = saved ? await phdApi.update(saved._id, body, files) : await phdApi.create(body, files);
      if (how !== 'next') {
        toast.success(how === 'submit' ? 'Sent to the PhD Coordinator' : sentBack ? 'Changes saved' : 'Draft saved');
        onSaved(fresh);
        return;
      }
      // stay in the form: from now on it works on what is saved
      setSaved(fresh); restart(fresh); setPdf(null); setRemovePdf(false); setWork(workOf(fresh));
      setPayments(fresh.payments || []);
      if (withPayment) { setPayOn(false); setPayment({ ...EMPTY_PHD_PAYMENT }); }
      if (withWorkPayment) setWorkPayment({ ...EMPTY_PHD_PAYMENT });
      const stop = STEPS.slice(0, goTo - 1).find(s => !fresh.forms[s.key].complete);
      if (stop) {
        const { missing } = fresh.forms[stop.key];
        if (stop.no !== step) show(stop.no);
        showMissing(missing);
        toast.error(`${stop.label}: ${missing.length} ${missing.length === 1 ? 'field is' : 'fields are'} still to fill. What you typed is saved.`);
      } else {
        show(goTo);
        toast.success(`${STEPS[goTo - 2].label} is complete and saved`);
      }
    } catch (e) {
      toast.error(e.message || 'Could not save');
    } finally { setSaving(''); }
  }

  function back() {
    if (dirty && !confirm('Leave this form? What you typed is not saved.')) return;
    onBack(saved);
  }
  const goTo = no => { if (saving || no === step) return; if (no < step) show(no); else save('next', no); };

  const missingNow = marks.size && step < 3 ? (saved?.forms?.[STEPS[step - 1].key]?.missing || []).filter(m => marks.has(m.key)) : [];

  return (
    <div ref={top} className="scroll-mt-20 space-y-4 pb-2">
      <div>
        <button type="button" onClick={back} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900">
          <ArrowLeft className="h-4 w-4" />PhD Admissions
        </button>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-slate-800">{form.name || 'New PhD admission'}</h1>
          <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">PhD</span>
        </div>
      </div>

      {sentBack && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Sent back for correction</p>
            <p className="mt-0.5 whitespace-pre-wrap">{saved.changesRequested || 'Please check the details and send it again.'}</p>
          </div>
        </div>
      )}

      {/* the three steps: a done one can be opened again; going ahead saves first */}
      <ol className="grid grid-cols-3 gap-2">
        {STEPS.map(s => {
          const now = s.no === step;
          const done = !now && !!saved?.forms?.[s.key]?.complete;
          return (
            <li key={s.key}>
              <button type="button" onClick={() => goTo(s.no)} disabled={!!saving} aria-current={now ? 'step' : undefined}
                className={`flex h-full w-full flex-col items-start gap-1.5 rounded-xl border px-3 py-2.5 text-left sm:flex-row sm:items-center sm:gap-2.5 ${now ? 'border-teal-700 bg-white ring-1 ring-teal-700' : done ? 'border-teal-200 bg-teal-50 hover:border-teal-400' : 'border-slate-200 bg-slate-50 hover:border-slate-300'}`}>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${now ? 'bg-teal-700 text-white' : done ? 'bg-teal-600 text-white' : 'bg-slate-200 text-slate-600'}`}>{done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : s.no}</span>
                <span className={`text-xs font-semibold leading-tight sm:text-sm ${now || done ? 'text-slate-900' : 'text-slate-500'}`}>{s.label}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {missingNow.length > 0 && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <p className="font-semibold">Still to fill ({missingNow.length})</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {missingNow.map(m => (
              <li key={m.key + m.label}>
                <button type="button" onClick={() => { const el = document.getElementById(paperId(m.key)); el?.focus({ preventScroll: true }); el?.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }}
                  className="rounded-full border border-red-200 bg-white px-2.5 py-1 text-xs font-medium hover:border-red-400">{m.label}</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <fieldset disabled={!!saving} className="min-w-0">
        {step < 3 && (
          <PaperContext.Provider value={paper}>
            {step === 1 ? <PhdApplicationPaper /> : <PhdEntrancePaper />}
          </PaperContext.Provider>
        )}
        {step === 3 && (
          <div className="space-y-4">
            <Section title="University and session">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="University *">
                  <Select value={form.universityId} onValueChange={v => set('universityId', v)}>
                    <SelectTrigger className="mt-1 h-10 border-slate-200" aria-label="University"><SelectValue placeholder="Select university…" /></SelectTrigger>
                    <SelectContent>
                      {universities.map(u => <SelectItem key={u._id} value={String(u._id)}>{u.name}{u.shortName ? ` (${u.shortName})` : ''}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Session">
                  <Select value={session} onValueChange={v => set('session', v)}>
                    <SelectTrigger className="mt-1 h-10 border-slate-200" aria-label="Session"><SelectValue placeholder="Select session…" /></SelectTrigger>
                    <SelectContent className="max-h-72">
                      {SESSIONS.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </Section>

          <Section title="Admission fee">
            <div className="sm:max-w-xs">
              <Field id="phd-fee" label="Total admission fee (₹) *" type="text" inputMode="numeric" autoComplete="off" value={form.admissionFee}
                onChange={e => set('admissionFee', digitsOnly(e.target.value))} />
            </div>
          </Section>

          <Section title="Documents *" hint="All the student's documents (marksheets, ID proof …) in one PDF file. Maximum file size: 10 MB.">
            <div className={`flex flex-col gap-3 rounded-lg border px-3 py-3 sm:flex-row sm:items-center sm:justify-between ${hasPdf ? 'border-teal-200 bg-teal-50/60' : 'border-slate-200 bg-slate-50'}`}>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-700">{PHD_DOCUMENTS_NAME}</p>
                {pdf && <p className="mt-0.5 truncate text-xs font-medium text-teal-800">New file: {pdf.name}</p>}
                {!pdf && savedPdf && (
                  <a href={`${MEDIA}${savedPdf.fileUrl}`} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex max-w-full items-center gap-1 text-xs text-teal-700 hover:underline">
                    <Paperclip className="h-3 w-3 shrink-0" /><span className="truncate">{savedPdf.fileName || 'View the PDF'}</span>
                  </a>
                )}
                {!hasPdf && <p className="text-xs text-slate-400">Accepted format: PDF only.</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-teal-600">
                  {hasPdf ? 'Change PDF' : 'Choose PDF'}
                  <input type="file" accept="application/pdf,.pdf" className="sr-only" aria-label={hasPdf ? 'Change the documents PDF' : 'Choose the documents PDF'}
                    onChange={e => { pickPdf(e.target.files?.[0] || null); e.target.value = ''; }} />
                </label>
                {hasPdf && (
                  <button type="button" onClick={clearPdf} aria-label="Remove the documents PDF" className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </Section>

          <Section title="Research Work (optional)">
            <PhdWorkPicker value={work} onChange={v => { touch(); setWork(v); }} />
            {work.selected && (
              <div className="mt-4 border-t border-slate-200 pt-4">
                <h3 className="mb-3 text-sm font-semibold text-slate-800">Research Work payment *</h3>
                {workPays.length > 0 ? (
                  <ul className="space-y-2">
                    {workPays.map(p => (
                      <li key={p._id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800">{rupee(p.amount)}</span>
                          <span className="text-slate-500"> · {p.mode} · {p.utrRef} · {phdDate(p.paidAt)}{p.status === 'rejected' ? ' · rejected' : ''}</span>
                        </div>
                        {p.status === 'pending' && (
                          <button type="button" onClick={() => removePayment(p)} aria-label={`Remove Research Work payment of ${rupee(p.amount)}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {!workPays.some(p => p.status !== 'rejected') && (
                  <div className={workPays.length ? 'mt-3' : ''}>
                    <PhdPaymentFields idPrefix="phd-work-pay" value={workPayment} onChange={v => { touch(); setWorkPayment(v); }} onAccounts={setAccounts} />
                  </div>
                )}
              </div>
            )}
          </Section>

          <Section title="Payment" hint="A payment waits for the PhD team's check. More payments can be added later from the scholar's page.">
            {payments.length > 0 && (
              <ul className="mb-3 space-y-2">
                {payments.map(p => (
                  <li key={p._id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-800">{rupee(p.amount)}</span>
                      <span className="text-slate-500"> · {p.mode} · {p.utrRef} · {phdDate(p.paidAt)}</span>
                    </div>
                    {p.status === 'pending' && (
                      <button type="button" onClick={() => removePayment(p)} aria-label={`Remove payment of ${rupee(p.amount)}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <input type="checkbox" checked={payOn} onChange={e => { touch(); setPayOn(e.target.checked); }} className="h-4 w-4 shrink-0 accent-teal-700" />
              <span className="text-sm font-semibold text-slate-800">{payments.length ? 'Add another payment now' : 'Add a payment now'}</span>
            </label>
            {payOn && <div className="mt-3"><PhdPaymentFields value={payment} onChange={v => { touch(); setPayment(v); }} onAccounts={setAccounts} /></div>}
          </Section>

          </div>
        )}
      </fieldset>

      {/* actions (and the totals in the last step): stays on screen while the form scrolls */}
      <div className="sticky bottom-0 z-10 -mx-1 rounded-t-xl border border-slate-200 bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {step === 3 ? (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:flex sm:flex-wrap sm:items-baseline">
              <div><dt className="inline text-slate-500">Admission fee </dt><dd className="inline font-semibold tabular-nums text-slate-800">{rupee(admissionFee)}</dd></div>
              <div><dt className="inline text-slate-500">Research Work (apart) </dt><dd className="inline font-semibold tabular-nums text-slate-800">{work.selected ? rupee(workFee) : 'Not added'}</dd></div>
              <div><dt className="inline text-slate-500">{alreadyPaid ? 'Paid + now ' : 'Paying now '}</dt><dd className="inline font-semibold tabular-nums text-slate-800">{rupee(alreadyPaid + payingNow)}</dd></div>
            </dl>
          ) : <p className="hidden text-sm text-slate-500 sm:block"><span className="text-red-600">*</span> must be filled. Next: {STEPS[step].label}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {step > 1 && <Button type="button" variant="outline" onClick={() => show(step - 1)} disabled={!!saving} className="border-slate-200 text-slate-600"><ArrowLeft className="mr-1.5 h-4 w-4" />Back</Button>}
            <Button type="button" variant="outline" onClick={() => save('draft')} disabled={!!saving} className="border-teal-300 text-teal-800 hover:bg-teal-50">
              {saving === 'draft' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{sentBack ? 'Save changes' : 'Save draft'}
            </Button>
            {step < 3 ? (
              <Button type="button" onClick={() => save('next')} disabled={!!saving} className="bg-teal-700 text-white hover:bg-teal-800">
                {saving === 'next' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}Save and continue<ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>
            ) : (
              <Button type="button" onClick={() => save('submit')} disabled={!!saving} className="bg-teal-700 text-white hover:bg-teal-800">
                {saving === 'submit' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
                {sentBack ? 'Send again to PhD Coordinator' : 'Submit to PhD Coordinator'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
