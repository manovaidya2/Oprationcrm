import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Loader2, Paperclip, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MEDIA, centersApi, phdApi, universitiesApi } from '@/lib/api';
import { activeUniversities } from '@/lib/universities';
import {
  EMPTY_PHD_PAYMENT, EMPTY_PHD_WORK, PHD_DOCUMENTS_NAME, PHD_QUAL_EXAMS,
  digitsOnly, phdDate, phdPaymentData, phdPaymentProblem, phdPdfProblem, phdWorkProblem, rupee,
} from '@/lib/phd';
import { PhdWorkPicker } from './PhdWorkPicker';
import { PhdPaymentFields } from './PhdPaymentFields';

const EMPTY = {
  name: '', fatherName: '', motherName: '', dob: '', gender: '', category: '', aadharNumber: '',
  phone: '', email: '', address: '', city: '', state: '', pinCode: '',
  universityId: '', subject: '', session: '', studyMode: '', admissionFee: '',
};
const CATEGORIES = ['General', 'OBC', 'SC', 'ST', 'EWS'];

const dateInput = d => { if (!d) return ''; const x = new Date(d); return Number.isNaN(x.getTime()) ? '' : x.toISOString().slice(0, 10); };
function formOf(s) {
  if (!s) return { ...EMPTY };
  const form = { ...EMPTY };
  Object.keys(EMPTY).forEach(k => { if (s[k] !== undefined && s[k] !== null) form[k] = s[k]; });
  form.dob = dateInput(s.dob);
  form.universityId = String(s.university?._id || s.university || '');
  form.admissionFee = s.admissionFee ? String(s.admissionFee) : '';
  return form;
}
const qualsOf = s => PHD_QUAL_EXAMS.map(exam => ({ exam, course: '', board: '', year: '', percent: '', ...((s?.qualifications || []).find(q => q.exam === exam) || {}) }));
const workOf = s => (s?.phdWork?.selected
  ? { selected: true, items: [...(s.phdWork.items || [])], otherName: s.phdWork.otherName || '', fee: s.phdWork.fee ? String(s.phdWork.fee) : '' }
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

// The PhD admission form of a centre: a new scholar, or a draft / a form sent back for correction (`scholar`).
// It goes to the PhD Coordinator, not to the regular counselor.
export default function PhdScholarForm({ centerId, scholar, onBack, onSaved }) {
  const editing = !!scholar;
  const sentBack = scholar?.status === 'Changes_Requested';
  const [form, setForm] = useState(() => formOf(scholar));
  const [quals, setQuals] = useState(() => qualsOf(scholar));
  // the documents: one PDF. pdf = a file chosen now; removePdf = take off the one saved earlier
  const [pdf, setPdf] = useState(null);
  const [removePdf, setRemovePdf] = useState(false);
  const savedPdf = removePdf ? null : (scholar?.documents || [])[0] || null;
  const hasPdf = !!(pdf || savedPdf);
  const [work, setWork] = useState(() => workOf(scholar));
  const [payments, setPayments] = useState(() => scholar?.payments || []);   // already saved (a draft being edited)
  const [payOn, setPayOn] = useState(false);
  const [payment, setPayment] = useState({ ...EMPTY_PHD_PAYMENT });
  const [accounts, setAccounts] = useState([]);
  const [universities, setUniversities] = useState([]);
  const [saving, setSaving] = useState('');   // '' | 'draft' | 'submit'
  const dirty = useRef(false);

  const touch = () => { dirty.current = true; };
  const set = (key, v) => { touch(); setForm(p => ({ ...p, [key]: v })); };
  const setQual = (exam, key, v) => { touch(); setQuals(rows => rows.map(r => (r.exam === exam ? { ...r, [key]: v } : r))); };

  // the universities this centre may apply to (all active ones when no list was set for it)
  useEffect(() => {
    let alive = true;
    const keep = scholar?.university?._id || scholar?.university;
    const all = () => universitiesApi.getAll().then(list => { if (alive) setUniversities(activeUniversities(list, keep)); }).catch(() => {});
    if (!centerId) { all(); return () => { alive = false; }; }
    centersApi.getOne(centerId)
      .then(center => {
        const allowed = center?.allowedUniversities || [];
        if (!allowed.length) return all();
        if (alive) setUniversities(activeUniversities(allowed, keep));
      })
      .catch(all);
    return () => { alive = false; };
  }, [centerId, scholar]);

  const admissionFee = Number(form.admissionFee) || 0;
  const workFee = work.selected ? Number(work.fee) || 0 : 0;
  const total = admissionFee + workFee;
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
      const fresh = await phdApi.removePayment(scholar._id, p._id);
      setPayments(fresh.payments || []);
      toast.success('Payment removed');
    } catch (e) { toast.error(e.message || 'Could not remove the payment'); }
  }

  async function save(submit) {
    if (!form.name.trim()) return toast.error('Scholar name required');
    if (submit) {
      if (!form.phone.trim()) return toast.error('Phone number required');
      if (!form.universityId) return toast.error('Please select a university');
      if (!form.subject.trim()) return toast.error('PhD subject required');
      if (!(admissionFee > 0)) return toast.error('Enter the admission fee');
      const workErr = phdWorkProblem(work);
      if (workErr) return toast.error(workErr);
    }
    if (payOn) {
      const payErr = phdPaymentProblem(payment, accounts.length > 0);
      if (payErr) return toast.error(payErr);
    }

    const files = {};
    if (pdf) files.documentsPdf = pdf;
    const data = {
      ...form,
      admissionFee,
      qualifications: quals,
      phdWork: { ...work, fee: Number(work.fee) || 0 },
      removeDocuments: removePdf && !pdf,
      submit,
      ...(editing ? {} : { centerId }),
    };
    if (payOn) { data.payment = phdPaymentData(payment); files.paymentScreenshot = payment.screenshot; }

    setSaving(submit ? 'submit' : 'draft');
    try {
      const saved = editing ? await phdApi.update(scholar._id, data, files) : await phdApi.create(data, files);
      dirty.current = false;
      toast.success(submit ? 'Sent to the PhD Coordinator' : 'Draft saved');
      onSaved(saved);
    } catch (e) {
      toast.error(e.message || 'Could not save');
    } finally { setSaving(''); }
  }

  function back() {
    if (dirty.current && !confirm('Leave this form? What you typed is not saved.')) return;
    onBack();
  }

  return (
    <div className="space-y-4 pb-2">
      <div>
        <button type="button" onClick={back} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900">
          <ArrowLeft className="h-4 w-4" />PhD Admissions
        </button>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-slate-800">{editing ? (form.name || 'PhD admission') : 'New PhD admission'}</h1>
          <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">PhD</span>
        </div>
        <p className="mt-1 text-sm text-slate-500">This form goes to the PhD Coordinator, not to your regular counselor.</p>
      </div>

      {sentBack && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Sent back for correction</p>
            <p className="mt-0.5 whitespace-pre-wrap">{scholar.changesRequested || 'Please check the details and send it again.'}</p>
          </div>
        </div>
      )}

      <Section title="Scholar details">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field id="phd-name" label="Full name *" className="sm:col-span-2 lg:col-span-1" value={form.name} onChange={e => set('name', e.target.value.toUpperCase())} placeholder="As on the certificates" />
          <Field id="phd-father" label="Father's name" value={form.fatherName} onChange={e => set('fatherName', e.target.value.toUpperCase())} />
          <Field id="phd-mother" label="Mother's name" value={form.motherName} onChange={e => set('motherName', e.target.value.toUpperCase())} />
          <Field id="phd-dob" label="Date of birth" type="date" value={form.dob} onChange={e => set('dob', e.target.value)} />
          <Field label="Gender">
            <Select value={form.gender} onValueChange={v => set('gender', v)}>
              <SelectTrigger className="mt-1 h-10 border-slate-200" aria-label="Gender"><SelectValue placeholder="Select…" /></SelectTrigger>
              <SelectContent>{['Male', 'Female', 'Other'].map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Category">
            <Select value={form.category} onValueChange={v => set('category', v)}>
              <SelectTrigger className="mt-1 h-10 border-slate-200" aria-label="Category"><SelectValue placeholder="Select…" /></SelectTrigger>
              <SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field id="phd-aadhaar" label="Aadhaar number" value={form.aadharNumber} onChange={e => set('aadharNumber', e.target.value)} placeholder="XXXX XXXX XXXX" inputMode="numeric" />
        </div>
      </Section>

      <Section title="Contact and address">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field id="phd-phone" label="Phone *" value={form.phone} onChange={e => set('phone', e.target.value)} inputMode="tel" placeholder="10-digit mobile number" />
          <Field id="phd-email" label="Email" type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="scholar@example.com" />
          <Field id="phd-pin" label="PIN code" value={form.pinCode} onChange={e => set('pinCode', e.target.value)} inputMode="numeric" />
          <Field id="phd-address" label="Address" className="sm:col-span-2 lg:col-span-3" value={form.address} onChange={e => set('address', e.target.value)} />
          <Field id="phd-city" label="City" value={form.city} onChange={e => set('city', e.target.value)} />
          <Field id="phd-state" label="State" value={form.state} onChange={e => set('state', e.target.value)} />
        </div>
      </Section>

      <Section title="Qualifications" hint="Fill what the scholar has. The university checks these with the marksheets.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-separate border-spacing-y-1.5 text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold text-slate-500">
                <th scope="col" className="w-[19%] pb-1 pr-2 font-semibold">Exam</th>
                <th scope="col" className="w-[21%] pb-1 pr-2 font-semibold">Course / degree</th>
                <th scope="col" className="w-[32%] pb-1 pr-2 font-semibold">Board / University</th>
                <th scope="col" className="w-[13%] pb-1 pr-2 font-semibold">Year</th>
                <th scope="col" className="w-[15%] pb-1 font-semibold">Marks %</th>
              </tr>
            </thead>
            <tbody>
              {quals.map(q => {
                const school = ['10th', '12th'].includes(q.exam);
                return (
                  <tr key={q.exam}>
                    <th scope="row" className="pr-2 text-left text-sm font-medium text-slate-700">{q.exam}</th>
                    <td className="pr-2">
                      {school ? <span className="text-slate-300">—</span>
                        : <Input aria-label={`${q.exam}: course or degree`} value={q.course} onChange={e => setQual(q.exam, 'course', e.target.value)} placeholder={q.exam === 'Entrance / NET' ? 'e.g. NET, SET' : 'e.g. MBA'} className="h-9 border-slate-200" />}
                    </td>
                    <td className="pr-2"><Input aria-label={`${q.exam}: board or university`} value={q.board} onChange={e => setQual(q.exam, 'board', e.target.value)} className="h-9 border-slate-200" /></td>
                    <td className="pr-2"><Input aria-label={`${q.exam}: year`} value={q.year} onChange={e => setQual(q.exam, 'year', e.target.value)} inputMode="numeric" placeholder="2016" className="h-9 border-slate-200" /></td>
                    <td><Input aria-label={`${q.exam}: marks percent`} value={q.percent} onChange={e => setQual(q.exam, 'percent', e.target.value)} inputMode="decimal" placeholder="66.2" className="h-9 border-slate-200" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="PhD details">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="University *" className="sm:col-span-2">
            <Select value={form.universityId} onValueChange={v => set('universityId', v)}>
              <SelectTrigger className="mt-1 h-10 border-slate-200" aria-label="University"><SelectValue placeholder="Select university…" /></SelectTrigger>
              <SelectContent>
                {universities.map(u => <SelectItem key={u._id} value={String(u._id)}>{u.name}{u.shortName ? ` (${u.shortName})` : ''}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field id="phd-subject" label="PhD subject *" value={form.subject} onChange={e => set('subject', e.target.value)} placeholder="e.g. Management" />
          <Field id="phd-session" label="Session" value={form.session} onChange={e => set('session', e.target.value)} placeholder="e.g. January 2027" />
          <Field label="Mode">
            <Select value={form.studyMode} onValueChange={v => set('studyMode', v)}>
              <SelectTrigger className="mt-1 h-10 border-slate-200" aria-label="Mode"><SelectValue placeholder="Select…" /></SelectTrigger>
              <SelectContent>{['Full-time', 'Part-time'].map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
        </div>
      </Section>

      <Section title="Documents" hint="Upload all the scholar's documents in one PDF file. Maximum file size: 10 MB.">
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

      <Section title="Admission fee">
        <div className="sm:max-w-xs">
          <Field id="phd-fee" label="Total admission fee (₹) *" type="text" inputMode="numeric" autoComplete="off" value={form.admissionFee}
            onChange={e => set('admissionFee', digitsOnly(e.target.value))} />
        </div>
      </Section>

      <Section title="PhD Work (optional)">
        <PhdWorkPicker value={work} onChange={v => { touch(); setWork(v); }} />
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

      {/* totals + actions: stays on screen while the form scrolls */}
      <div className="sticky bottom-0 z-10 -mx-1 rounded-t-xl border border-slate-200 bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:flex sm:flex-wrap sm:items-baseline">
            <div><dt className="inline text-slate-500">Admission fee </dt><dd className="inline font-semibold tabular-nums text-slate-800">{rupee(admissionFee)}</dd></div>
            <div><dt className="inline text-slate-500">PhD Work </dt><dd className="inline font-semibold tabular-nums text-slate-800">{work.selected ? rupee(workFee) : 'Not added'}</dd></div>
            <div><dt className="inline text-slate-500">Total </dt><dd className="inline text-base font-bold tabular-nums text-teal-800">{rupee(total)}</dd></div>
            <div><dt className="inline text-slate-500">{alreadyPaid ? 'Paid + now ' : 'Paying now '}</dt><dd className="inline font-semibold tabular-nums text-slate-800">{rupee(alreadyPaid + payingNow)}</dd></div>
          </dl>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={back} disabled={!!saving} className="border-slate-200 text-slate-600">Cancel</Button>
            <Button type="button" variant="outline" onClick={() => save(false)} disabled={!!saving} className="border-teal-300 text-teal-800 hover:bg-teal-50">
              {saving === 'draft' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{sentBack ? 'Save changes' : 'Save draft'}
            </Button>
            <Button type="button" onClick={() => save(true)} disabled={!!saving} className="bg-teal-700 text-white hover:bg-teal-800">
              {saving === 'submit' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
              {sentBack ? 'Send again to PhD Coordinator' : 'Submit to PhD Coordinator'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
