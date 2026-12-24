import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, Ban, Building2, Check, CheckCircle2, CircleAlert, FileText, Loader2, PauseCircle, Phone,
  PlayCircle, Send, Undo2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { MEDIA, phdAccountantApi, phdApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import {
  PHD_PAY_STATUS, phdDate, phdDetailGroups, phdEmptyDetails, phdIsImage, phdMoney, phdStatus, phdWorkNames, rupee,
} from '@/lib/phd';
import { PhdTimelineView } from '../PhdTimelineView';
import { PhdMoneyBar } from './PhdMoneyBar';
import { PhdPaymentCheckDialog } from './PhdPaymentCheck';

// the decisions that ask something before they are saved
const DECISIONS = {
  approve: {
    title: 'Approve and send to university', button: 'Approve and send', tone: 'bg-teal-700 text-white hover:bg-teal-800', icon: Send,
    about: 'The details and the payments are right. The admission goes to the university, and the centre and the PhD Coordinator are told.',
    done: 'Approved and sent to the university',
  },
  hold: {
    title: 'Put on hold', button: 'Put on hold', tone: 'bg-orange-600 text-white hover:bg-orange-700', icon: PauseCircle,
    label: 'Why is it put on hold? *',
    about: 'It stays with you until you take the hold off. The centre and the PhD Coordinator see this reason.',
    done: 'Put on hold',
  },
  sendBack: {
    title: 'Send back to centre', button: 'Send back to centre', tone: 'bg-amber-600 text-white hover:bg-amber-700', icon: Undo2,
    label: 'What has to be corrected? *',
    about: 'The centre corrects the form and sends it again. It comes to you again after the PhD Coordinator checks it.',
    done: 'Sent back to the centre',
  },
  cancel: {
    title: 'Cancel admission', button: 'Cancel admission', tone: 'bg-red-600 text-white hover:bg-red-700', icon: Ban,
    label: 'Why is the admission cancelled? *',
    about: 'A cancelled admission cannot be brought back from this page. The centre and the PhD Coordinator see this reason.',
    done: 'Admission cancelled',
  },
};

function Card({ id, title, aside, children, flush = false }) {
  return (
    <section id={id} className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-slate-200 px-5 py-3.5">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {aside}
      </div>
      <div className={flush ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

// one line of "is it ready to approve": a tick, or a mark with what is left
function Ready({ ok, children, action }) {
  return (
    <li className="flex items-start gap-2.5 py-2">
      {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />}
      <div className="min-w-0 flex-1 text-sm text-slate-800">{children}</div>
      {action}
    </li>
  );
}

const jump = id => document.getElementById(id)?.scrollIntoView({ block: 'start' });
const linkBtn = 'shrink-0 text-sm font-medium text-teal-700 hover:text-teal-900 hover:underline';

// One PhD scholar as the PhD Accountant works on it: the fee and how much of it has come, every payment with its proof
// (checked one by one), the details that go to the university, and the decision: approve, hold, send back or cancel.
// canAct false: the same page for looking only.
export default function PhdAccountantScholar({ scholarId, onBack, backLabel = 'PhD Accounts', canAct = true }) {
  const [scholar, setScholar] = useState(null);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState('');            // '' | a decision | 'resume'
  const [decision, setDecision] = useState('');    // '' | a key of DECISIONS
  const [reason, setReason] = useState('');
  const [payId, setPayId] = useState(null);        // the payment opened in the check dialog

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
  const fees = scholar.fees || {};
  const money = phdMoney(fees);
  const pw = scholar.phdWork || {};
  const payments = [...(scholar.payments || [])].sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));
  const waiting = payments.filter(p => p.status === 'pending');
  const verifiedCount = payments.filter(p => p.status === 'verified').length;
  const rejected = payments.filter(p => p.status === 'rejected');
  const rejectedSum = rejected.reduce((n, p) => n + (Number(p.amount) || 0), 0);
  const groups = phdDetailGroups(scholar);
  const empty = phdEmptyDetails(scholar);
  const documents = scholar.documents || [];
  const history = [...(scholar.statusHistory || [])].reverse();
  const universityName = scholar.university?.name || scholar.universityName;
  const withMe = ['With_Accountant', 'On_Hold'].includes(scholar.status);
  const onHold = scholar.status === 'On_Hold';
  const opened = payments.find(p => p._id === payId) || null;
  const asking = DECISIONS[decision];

  function ask(kind) { setReason(''); setDecision(kind); }
  async function confirm() {
    if (asking.label && reason.trim().length < 3) return toast.error(asking.label.replace(' *', ''));
    setBusy(decision);
    try {
      setScholar(await phdAccountantApi[decision](scholar._id, reason.trim()));
      toast.success(asking.done);
      setDecision('');
    } catch (e) { toast.error(e.message || 'Could not save'); }
    finally { setBusy(''); }
  }
  async function resume() {
    setBusy('resume');
    try { setScholar(await phdAccountantApi.resume(scholar._id)); toast.success('Hold taken off'); }
    catch (e) { toast.error(e.message || 'Could not take the hold off'); }
    finally { setBusy(''); }
  }

  // ── the decision: what is ready, then the buttons ──
  const decisionCard = (
    <Card title={withMe ? 'Your decision' : 'Where it is now'}
      aside={<span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>}>
      <ul className="-mt-2 divide-y divide-slate-100">
        <Ready ok={waiting.length === 0}
          action={waiting.length > 0 && <button type="button" onClick={() => setPayId(waiting[waiting.length - 1]._id)} className={linkBtn}>Check now</button>}>
          {payments.length === 0 ? 'No payment is entered yet'
            : waiting.length === 0 ? `All ${payments.length} payment${payments.length === 1 ? ' is' : 's are'} checked`
            : `${waiting.length} payment${waiting.length === 1 ? ' waits' : 's wait'} for your check (${rupee(money.waiting)})`}
        </Ready>
        <Ready ok={empty === 0} action={empty > 0 && <button type="button" onClick={() => jump('phd-acc-details')} className={linkBtn}>See</button>}>
          {empty === 0 ? 'All details for the university are filled' : `${empty} detail${empty === 1 ? ' is' : 's are'} empty`}
        </Ready>
        <Ready ok={documents.length > 0}
          action={documents[0] && <a href={`${MEDIA}${documents[0].fileUrl}`} target="_blank" rel="noreferrer" className={linkBtn}>Open PDF</a>}>
          {documents.length > 0 ? 'Documents PDF is uploaded' : 'No documents PDF is uploaded'}
        </Ready>
        <Ready ok={!!scholar.coordinatorCheck?.at}>
          {scholar.coordinatorCheck?.at
            ? <>Checked by the PhD Coordinator{scholar.coordinatorCheck.by?.name ? ` (${scholar.coordinatorCheck.by.name})` : ''} on {phdDate(scholar.coordinatorCheck.at)}</>
            : 'Not checked by the PhD Coordinator yet'}
        </Ready>
      </ul>

      {withMe && canAct && (
        <div className="mt-3 space-y-2 border-t border-slate-100 pt-4">
          <Button onClick={() => ask('approve')} disabled={!!busy || waiting.length > 0} className="h-11 w-full bg-teal-700 text-white hover:bg-teal-800">
            <Send className="mr-1.5 h-4 w-4" />Approve and send to university
          </Button>
          {waiting.length > 0 && <p className="text-xs text-slate-500">Check the waiting payment{waiting.length === 1 ? '' : 's'} first, then you can approve.</p>}
          <div className="grid grid-cols-2 gap-2">
            {onHold ? (
              <Button variant="outline" onClick={resume} disabled={!!busy} className="h-10 border-slate-300 text-slate-800">
                {busy === 'resume' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <PlayCircle className="mr-1.5 h-4 w-4" />}Take hold off
              </Button>
            ) : (
              <Button variant="outline" onClick={() => ask('hold')} disabled={!!busy} className="h-10 border-slate-300 text-slate-800">
                <PauseCircle className="mr-1.5 h-4 w-4" />Put on hold
              </Button>
            )}
            <Button variant="outline" onClick={() => ask('sendBack')} disabled={!!busy} className="h-10 border-slate-300 text-slate-800">
              <Undo2 className="mr-1.5 h-4 w-4" />Send back
            </Button>
          </div>
          <Button variant="ghost" onClick={() => ask('cancel')} disabled={!!busy} className="h-9 w-full text-red-600 hover:bg-red-50 hover:text-red-700">
            <Ban className="mr-1.5 h-4 w-4" />Cancel admission
          </Button>
        </div>
      )}
      {!withMe && (
        <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-600">
          {scholar.status === 'Submitted' && 'It is with the PhD Coordinator. Your decision opens when it is sent to you.'}
          {scholar.status === 'Changes_Requested' && 'It is with the centre for correction. It comes to you again through the PhD Coordinator.'}
          {['Sent_To_University', 'Enrolled'].includes(scholar.status) && (scholar.accountantCheck?.at
            ? `Approved${scholar.accountantCheck.by?.name ? ` by ${scholar.accountantCheck.by.name}` : ''} on ${phdDate(scholar.accountantCheck.at)}. New payments of this scholar still come to you to check.`
            : 'It is past your check. New payments of this scholar still come to you to check.')}
          {scholar.status === 'Cancelled' && 'This admission is cancelled. Money that came for it can still be checked.'}
        </p>
      )}
    </Card>
  );

  return (
    <div className="space-y-4">
      {backLink}

      {/* who it is */}
      <header className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-start gap-4">
          <div className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-teal-700 text-xl font-bold text-white sm:flex">
            {scholar.name?.charAt(0)?.toUpperCase() || '?'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{scholar.name}</h1>
              <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">PhD</span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>
              {scholar.enrollmentNumber && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-700">{scholar.enrollmentNumber}</span>}
            </div>
            <p className="mt-1 text-sm text-slate-700">
              {[scholar.subject && `PhD in ${scholar.subject}`, universityName, scholar.session && `Session ${scholar.session}`, scholar.studyMode].filter(Boolean).join(' · ') || 'PhD details not filled'}
            </p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
              <span className="flex items-center gap-1.5 font-semibold text-slate-700"><Building2 className="h-3.5 w-3.5" />{[scholar.center?.name, scholar.center?.city].filter(Boolean).join(', ') || 'Centre not found'}</span>
              {scholar.phone && <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{scholar.phone}</span>}
              {scholar.submittedAt && <span>Submitted on {phdDate(scholar.submittedAt)}</span>}
              {scholar.coordinatorCheck?.at && <span>Sent to you on {phdDate(scholar.coordinatorCheck.at)}</span>}
            </div>
          </div>
        </div>
      </header>

      {onHold && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-orange-900">
          <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div><p className="font-semibold">On hold</p><p className="mt-0.5 whitespace-pre-wrap">{scholar.holdReason || 'No reason was written.'}</p></div>
        </div>
      )}
      {scholar.status === 'Changes_Requested' && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div><p className="font-semibold">Sent back to the centre for correction</p><p className="mt-0.5 whitespace-pre-wrap">{scholar.changesRequested}</p></div>
        </div>
      )}
      {scholar.status === 'Cancelled' && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <Ban className="mt-0.5 h-4 w-4 shrink-0" />
          <div><p className="font-semibold">This admission is cancelled{scholar.cancelledAt ? ` (${phdDate(scholar.cancelledAt)})` : ''}</p>{scholar.cancelReason && <p className="mt-0.5 whitespace-pre-wrap">{scholar.cancelReason}</p>}</div>
        </div>
      )}

      {/* the money: the fee, and how much of it has come */}
      <section aria-labelledby="phd-acc-money" className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 id="phd-acc-money" className="text-sm font-semibold text-slate-900">Fee and payment</h2>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-4xl font-bold tabular-nums tracking-tight text-slate-900">{rupee(money.verified)}</span>
              <span className="text-sm text-slate-600">verified of {rupee(money.total)} total fee</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">{money.percent}%</span>
            </p>
          </div>
          <dl className="flex flex-wrap items-end gap-x-3 gap-y-2 text-sm">
            <div><dt className="text-xs text-slate-500">Admission fee</dt><dd className="font-semibold tabular-nums text-slate-900">{rupee(fees.admissionFee)}</dd></div>
            <span aria-hidden="true" className="pb-0.5 text-slate-400">+</span>
            <div><dt className="text-xs text-slate-500">PhD Work fee</dt><dd className="font-semibold tabular-nums text-slate-900">{pw.selected ? rupee(fees.phdWorkFee) : 'Not taken'}</dd></div>
            <span aria-hidden="true" className="pb-0.5 text-slate-400">=</span>
            <div><dt className="text-xs text-slate-500">Total fee</dt><dd className="font-bold tabular-nums text-teal-800">{rupee(money.total)}</dd></div>
          </dl>
        </div>

        <PhdMoneyBar fees={fees} legend={false} className="mt-4" />

        <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 px-4 py-3">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-600"><span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />Verified</dt>
            <dd className="mt-1 text-xl font-bold tabular-nums text-slate-900">{rupee(money.verified)}</dd>
            <dd className="text-xs text-slate-500">{verifiedCount} payment{verifiedCount === 1 ? '' : 's'}</dd>
          </div>
          <div className={`rounded-xl border px-4 py-3 ${waiting.length ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`}>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-600"><span className="h-2.5 w-2.5 rounded-full bg-amber-400" />Waiting for check</dt>
            <dd className="mt-1 text-xl font-bold tabular-nums text-slate-900">{rupee(money.waiting)}</dd>
            <dd className="text-xs text-slate-500">{waiting.length} payment{waiting.length === 1 ? '' : 's'}</dd>
          </div>
          <div className="rounded-xl border border-slate-200 px-4 py-3">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-600"><span className="h-2.5 w-2.5 rounded-full bg-slate-300" />Not paid yet</dt>
            <dd className="mt-1 text-xl font-bold tabular-nums text-slate-900">{rupee(money.notPaid)}</dd>
            <dd className="text-xs text-slate-500">{money.extra > 0 ? `${rupee(money.extra)} more than the fee is entered` : money.notPaid > 0 ? 'Still to come from the centre' : 'Nothing more to come'}</dd>
          </div>
          <div className="rounded-xl border border-slate-200 px-4 py-3">
            <dt className="text-xs font-medium text-slate-600">Rejected</dt>
            <dd className="mt-1 text-xl font-bold tabular-nums text-slate-900">{rupee(rejectedSum)}</dd>
            <dd className="text-xs text-slate-500">{rejected.length ? `${rejected.length} payment${rejected.length === 1 ? '' : 's'}, not counted` : 'None'}</dd>
          </div>
        </dl>
      </section>

      {/* on a small screen the decision comes before the long parts */}
      <div className="xl:hidden">{decisionCard}</div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card id="phd-acc-payments" title="Payments" flush
            aside={<span className="text-xs text-slate-500">{payments.length} entered{waiting.length ? ` · ${waiting.length} to check` : ''}</span>}>
            {payments.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">The centre has not entered any payment yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {payments.map(p => {
                  const ps = PHD_PAY_STATUS[p.status] || PHD_PAY_STATUS.pending;
                  const proof = p.paymentScreenshot ? `${MEDIA}${p.paymentScreenshot}` : '';
                  const from = [p.bankName, p.accountHolder, p.accountNumber && `a/c ${p.accountNumber}`, p.ifscCode].filter(Boolean).join(' · ');
                  return (
                    <li key={p._id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                      <button type="button" onClick={() => setPayId(p._id)} aria-label={`Open the payment of ${rupee(p.amount)}`}
                        className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 hover:border-teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
                        {proof && phdIsImage(proof) ? <img src={proof} alt="" loading="lazy" className="h-full w-full object-cover" /> : <FileText className="h-6 w-6 text-slate-400" />}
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
                      <Button onClick={() => setPayId(p._id)} variant={p.status === 'pending' && canAct ? 'default' : 'outline'}
                        className={`h-10 shrink-0 ${p.status === 'pending' && canAct ? 'bg-teal-700 text-white hover:bg-teal-800' : 'border-slate-300 text-slate-800'}`}>
                        {p.status === 'pending' && canAct ? 'Check payment' : 'Open'}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card id="phd-acc-details" title="Details going to the university"
            aside={empty === 0
              ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700"><Check className="h-3 w-3" />All filled</span>
              : <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{empty} empty</span>}>
            <div className="space-y-5">
              {groups.map(group => (
                <div key={group.title}>
                  <h3 className="text-xs font-semibold text-slate-500">{group.title}</h3>
                  <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-3">
                    {group.rows.map(([label, value]) => (
                      <div key={label} className={`min-w-0 ${label === 'Address' ? 'col-span-2 md:col-span-3' : ''}`}>
                        <dt className="text-xs text-slate-500">{label}</dt>
                        <dd className={`break-words text-sm font-medium ${value ? 'text-slate-900' : 'text-amber-700'}`}>{value || 'Empty'}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
              <div>
                <h3 className="text-xs font-semibold text-slate-500">Qualifications</h3>
                {(scholar.qualifications || []).length === 0 ? <p className="mt-2 text-sm font-medium text-amber-700">Not filled</p> : (
                  <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[520px] text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
                          <th scope="col" className="px-3 py-2 font-semibold">Exam</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Course</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Board / university</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Year</th>
                          <th scope="col" className="px-3 py-2 text-right font-semibold">Marks %</th>
                        </tr>
                      </thead>
                      <tbody>
                        {scholar.qualifications.map(q => (
                          <tr key={q.exam} className="border-b border-slate-100 last:border-0">
                            <th scope="row" className="px-3 py-2 text-left font-semibold text-slate-900">{q.exam}</th>
                            <td className="px-3 py-2 text-slate-800">{q.course || '—'}</td>
                            <td className="px-3 py-2 text-slate-800">{q.board || '—'}</td>
                            <td className="px-3 py-2 tabular-nums text-slate-800">{q.year || '—'}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-slate-800">{q.percent || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </Card>

          <Card title="PhD Work" aside={pw.selected && <span className="text-sm font-bold tabular-nums text-slate-900">{rupee(pw.fee)}</span>}>
            {pw.selected ? (
              <>
                <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {phdWorkNames(pw).map(name => (
                    <li key={name} className="flex items-start gap-2 text-sm text-slate-800"><Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" /><span>{name}</span></li>
                  ))}
                </ul>
                <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  One fee for all of it: {rupee(pw.fee)}. {pw.appliedWith === 'later' ? 'Applied after the admission' : 'Taken with the admission'} on {phdDate(pw.appliedAt)}.
                </p>
              </>
            ) : <p className="text-sm text-slate-600">PhD Work is not taken. The fee is the admission fee only.</p>}
          </Card>

          <Card title="Work and payment timeline">
            {scholar.timeline?.startDate
              ? <PhdTimelineView timeline={scholar.timeline} now={scholar.timelineNow} fees={fees} cancelled={scholar.status === 'Cancelled'} />
              : <p className="text-sm text-slate-600">The PhD Coordinator has not made the timeline yet. It shows here with the 4 phases and the money of each phase.</p>}
          </Card>
        </div>

        {/* stays in view while the long parts scroll; scrolls inside itself on a short screen */}
        <div className="space-y-4 xl:sticky xl:top-4 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto">
          <div className="hidden xl:block">{decisionCard}</div>

          <Card title="Documents from the centre">
            {documents.length === 0 ? <p className="text-sm font-medium text-amber-700">No document is uploaded.</p> : (
              <ul className="space-y-2">
                {documents.map(d => (
                  <li key={d._id}>
                    <a href={`${MEDIA}${d.fileUrl}`} target="_blank" rel="noreferrer"
                      className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 hover:border-teal-400 hover:bg-teal-50">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600"><FileText className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-900">{d.name || 'Documents'}</span>
                        <span className="block truncate text-xs text-slate-500">{[d.fileName, d.sizeKb ? `${d.sizeKb} KB` : '', `uploaded ${phdDate(d.uploadedAt)}`].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="shrink-0 text-sm font-medium text-teal-700">Open</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="History">
            <ol className="space-y-4 border-l border-slate-200 pl-4">
              {history.map((h, i) => (
                <li key={i} className="relative text-sm">
                  <span className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${i === 0 ? 'bg-teal-600' : 'bg-slate-300'}`} />
                  <div className="font-medium text-slate-900">{h.note || phdStatus(h.status).label}</div>
                  <div className="text-xs text-slate-500">{phdDate(h.at)}{h.changedBy?.name ? ` · ${h.changedBy.name}` : h.role === 'System' ? ' · Automatic' : ''}</div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      <PhdPaymentCheckDialog payment={opened} scholar={scholar} canCheck={canAct} onClose={() => setPayId(null)} onChecked={setScholar} />

      <Dialog open={!!asking} onOpenChange={open => { if (!open && !busy) setDecision(''); }}>
        <DialogContent className="sm:max-w-md">
          {asking && (
            <>
              <DialogHeader>
                <DialogTitle>{asking.title}</DialogTitle>
                <DialogDescription>{scholar.name}. {asking.about}</DialogDescription>
              </DialogHeader>
              {decision === 'approve' ? (
                <div className="space-y-2">
                  <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-4 text-sm">
                    <div className="flex justify-between py-2"><dt className="text-slate-600">Total fee</dt><dd className="font-semibold tabular-nums text-slate-900">{rupee(money.total)}</dd></div>
                    <div className="flex justify-between py-2"><dt className="text-slate-600">Verified</dt><dd className="font-semibold tabular-nums text-emerald-700">{rupee(money.verified)}</dd></div>
                    <div className="flex justify-between py-2"><dt className="text-slate-600">Not paid yet</dt><dd className="font-semibold tabular-nums text-slate-900">{rupee(money.notPaid)}</dd></div>
                  </dl>
                  {money.verified === 0 && <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />No payment is verified for this scholar yet.</p>}
                  {empty > 0 && <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{empty} detail{empty === 1 ? ' is' : 's are'} empty in the form.</p>}
                </div>
              ) : (
                <div>
                  <Label htmlFor="phd-acc-reason" className="text-xs font-semibold text-slate-600">{asking.label}</Label>
                  <Textarea id="phd-acc-reason" rows={4} value={reason} onChange={e => setReason(e.target.value)} maxLength={500} className="mt-1 border-slate-200" />
                </div>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setDecision('')} disabled={!!busy} className="border-slate-200">Go back</Button>
                <Button onClick={confirm} disabled={!!busy} className={asking.tone}>
                  {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <asking.icon className="mr-1.5 h-4 w-4" />}{asking.button}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
