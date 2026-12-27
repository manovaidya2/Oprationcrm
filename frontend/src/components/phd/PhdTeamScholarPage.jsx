import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, Ban, Building2, Check, CheckCircle2, CircleAlert, FileText, ListChecks, Loader2, PauseCircle, Phone,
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
  PHD_PAY_STATUS, PHD_TIMELINE_STATUSES, phdDate, phdDetailGroups, phdEmptyDetails, phdMoney, phdStatus, rupee,
} from '@/lib/phd';
import { monthText } from '@/lib/phdForms';
import { PhdCoordinatorCheck } from './PhdCoordinatorPanel';
import PhdFormsView from './forms/PhdFormsView';
import PhdFormsEditor from './forms/PhdFormsEditor';
import PhdFacultyBox from './team/PhdFacultyBox';
import { PhdTimelineFormDialog } from './PhdTimelineForm';
import { PhdAreaSwitch } from './team/PhdAreaSwitch';
import { PhdCard as Card, PhdProofThumb, PhdTimelineCard } from './team/PhdScholarParts';
import { PhdItemsOverview } from './team/PhdItemLists';
import { PhdWorkSide } from './team/PhdWorkSide';
import { PhdMoneyBar } from './accountant/PhdMoneyBar';
import { PhdPaymentCheckDialog } from './accountant/PhdPaymentCheck';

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

const linkBtn = 'shrink-0 text-sm font-medium text-teal-700 hover:text-teal-900 hover:underline';

// One PhD scholar as the PhD team works on it. Its two sides are kept apart and open one at a time (area):
//  - 'admission': the admission fee and its payments, the admission's timeline, the demands and deliverables, the details and documents, the history (section)
//  - 'work':      the PhD Work the centre asked for, its fee and its own timeline
// Beside the admission, the part of whoever is looking (mode):
//  - 'coordinator': tick what was checked and send it to the PhD Accountant (or back to the centre); makes both timelines
//  - 'accountant':  check each payment, then approve, hold, send back or cancel
// canAct false (Admin): the same page for looking only. startArea / startSection: what the list it was opened from is about.
export default function PhdTeamScholarPage({ scholarId, onBack, backLabel = 'PhD Admissions', mode = 'coordinator', canAct = false, startArea = 'admission', startSection = 'payments', startMaking = false }) {
  const navigate = useNavigate();
  const [area, setArea] = useState(startArea);
  const [section, setSection] = useState(startSection);
  const [formKind, setFormKind] = useState(startMaking ? startArea : '');    // the timeline being made or changed: '' | 'admission' | 'work'
  const [scholar, setScholar] = useState(null);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState('');            // '' | a decision | 'resume'
  const [decision, setDecision] = useState('');    // '' | a key of DECISIONS
  const [reason, setReason] = useState('');
  const [correcting, setCorrecting] = useState(0);   // the PhD Accountant corrects a form: 1 | 2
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
  const accountant = mode === 'accountant';
  const sentOn = PHD_TIMELINE_STATUSES.includes(scholar.status);                 // past the coordinator's check
  const canMake = !accountant && canAct && sentOn;                                 // the coordinator makes the timelines
  const showWork = area === 'work' && pw.selected;
  const toCheck = !accountant && canAct && scholar.status === 'Submitted';       // the coordinator's turn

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

  // the saved timeline is shown where it belongs
  function timelineSaved(fresh) {
    setScholar(fresh);
    setArea(formKind);
    if (formKind === 'admission') setSection('timeline');
  }
  // the parts of the admission: [key, label, how many things wait there]
  const sections = [
    ['payments', 'Fee and payments', waiting.length || ''],
    ['timeline', 'Timeline', ''],
    ['inventory', 'Demands and deliverables', ''],
    ['details', 'Details and documents', empty || ''],
    ['history', 'History', ''],
  ];

  // ── the decision: what is ready, then the buttons ──
  const decisionCard = (
    <Card title={accountant ? (withMe ? 'Your decision' : 'Where it is now') : toCheck ? 'Check this request' : 'Where it is now'}
      aside={<span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>}>
      <ul className="-mt-2 divide-y divide-slate-100">
        {accountant ? (
          <Ready ok={waiting.length === 0}
            action={waiting.length > 0 && canAct && <button type="button" onClick={() => setPayId(waiting[waiting.length - 1]._id)} className={linkBtn}>Check now</button>}>
            {payments.length === 0 ? 'No payment is entered yet'
              : waiting.length === 0 ? `All ${payments.length} payment${payments.length === 1 ? ' is' : 's are'} checked`
              : `${waiting.length} payment${waiting.length === 1 ? ' waits' : 's wait'} for your check (${rupee(money.waiting)})`}
          </Ready>
        ) : (
          <Ready ok={payments.length > 0} action={payments.length > 0 && <button type="button" onClick={() => setSection('payments')} className={linkBtn}>See</button>}>
            {payments.length === 0 ? 'No payment is entered yet' : `${payments.length} payment${payments.length === 1 ? '' : 's'} entered (${rupee(fees.paid)} of ${rupee(money.total)})`}
          </Ready>
        )}
        <Ready ok={empty === 0} action={empty > 0 && <button type="button" onClick={() => setSection('details')} className={linkBtn}>See</button>}>
          {empty === 0 ? 'All details for the university are filled' : `${empty} detail${empty === 1 ? ' is' : 's are'} empty`}
        </Ready>
        <Ready ok={documents.length > 0}
          action={documents[0] && <a href={`${MEDIA}${documents[0].fileUrl}`} target="_blank" rel="noreferrer" className={linkBtn}>Open PDF</a>}>
          {documents.length > 0 ? 'Documents PDF is uploaded' : 'No documents PDF is uploaded'}
        </Ready>
        {(accountant || scholar.coordinatorCheck?.at) && <Ready ok={!!scholar.coordinatorCheck?.at}>
          {scholar.coordinatorCheck?.at
            ? <>Checked by the PhD Coordinator{scholar.coordinatorCheck.by?.name ? ` (${scholar.coordinatorCheck.by.name})` : ''} on {phdDate(scholar.coordinatorCheck.at)}</>
            : 'Not checked by the PhD Coordinator yet'}
        </Ready>}
      </ul>

      {toCheck && <PhdCoordinatorCheck scholar={scholar} apply={setScholar} />}
      {!accountant && !toCheck && (
        <div className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-600">
          <p>
            {scholar.status === 'Submitted' && 'It waits for the PhD Coordinator\'s check.'}
            {scholar.status === 'Changes_Requested' && 'It is with the centre for correction. It comes back to PhD Admissions when the centre sends it again.'}
            {scholar.status === 'With_Accountant' && 'It is with the PhD Accountant, who checks the payments and approves it for the university.'}
            {scholar.status === 'On_Hold' && 'The PhD Accountant has put it on hold.'}
            {scholar.status === 'Sent_To_University' && `Approved by the PhD Accountant${scholar.accountantCheck?.at ? ` on ${phdDate(scholar.accountantCheck.at)}` : ''} and sent to the university.`}
            {scholar.status === 'Enrolled' && 'The university has given the enrollment number.'}
            {scholar.status === 'Cancelled' && 'This admission is cancelled.'}
          </p>
        </div>
      )}
      {accountant && withMe && canAct && (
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
      {accountant && !withMe && (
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
              {scholar.enrollmentNumber && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-700">{scholar.enrollmentNumber}</span>}
            </div>
            <p className="mt-1 text-sm text-slate-700">
              {[scholar.subject && `PhD in ${scholar.subject}`, universityName, scholar.session && `Session ${scholar.session}`].filter(Boolean).join(' · ') || 'PhD details not filled'}
            </p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
              <span className="flex items-center gap-1.5 font-semibold text-slate-700"><Building2 className="h-3.5 w-3.5" />{[scholar.center?.name, scholar.center?.city].filter(Boolean).join(', ') || 'Centre not found'}</span>
              {scholar.phone && <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{scholar.phone}</span>}
              {scholar.submittedAt && <span>Submitted on {phdDate(scholar.submittedAt)}</span>}
              {scholar.coordinatorCheck?.at && <span>{accountant ? 'Sent to you' : 'Sent to the PhD Accountant'} on {phdDate(scholar.coordinatorCheck.at)}</span>}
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

      <PhdAreaSwitch scholar={scholar} area={showWork ? 'work' : 'admission'} onArea={setArea} canMake={canMake} onMake={setFormKind} />

      {showWork ? <PhdWorkSide scholar={scholar} canMake={canMake} onMake={() => setFormKind('work')} /> : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
          {/* on a small screen the decision comes first */}
          <div className="xl:order-2 xl:sticky xl:top-4">{decisionCard}</div>

          <div className="min-w-0 space-y-4 xl:order-1 xl:col-span-2">
            <div role="tablist" aria-label="Parts of the admission" className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1">
              {sections.map(([key, label, mark]) => (
                <button key={key} type="button" role="tab" aria-selected={section === key} onClick={() => setSection(key)}
                  className={`inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${section === key ? 'bg-teal-700 text-white' : 'text-slate-700 hover:bg-slate-100'}`}>
                  {label}
                  {mark && <span className={`rounded-full px-1.5 text-xs font-semibold tabular-nums ${section === key ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'}`}>{mark}</span>}
                </button>
              ))}
            </div>

            {section === 'payments' && (
              <>
      {/* the money: the fee, and how much of it has come */}
      <section aria-labelledby="phd-acc-money" className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 id="phd-acc-money" className="text-sm font-semibold text-slate-900">Admission fee</h2>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-4xl font-bold tabular-nums tracking-tight text-slate-900">{rupee(money.verified)}</span>
              <span className="text-sm text-slate-600">verified of {rupee(money.total)} total</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">{money.percent}%</span>
            </p>
          </div>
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
                      <Button onClick={() => setPayId(p._id)} variant={p.status === 'pending' && accountant && canAct ? 'default' : 'outline'}
                        className={`h-10 shrink-0 ${p.status === 'pending' && accountant && canAct ? 'bg-teal-700 text-white hover:bg-teal-800' : 'border-slate-300 text-slate-800'}`}>
                        {p.status === 'pending' && accountant && canAct ? 'Check payment' : 'Open proof'}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
              </>
            )}
            {section === 'timeline' && <PhdTimelineCard kind="admission" scholar={scholar} canMake={canMake} onMake={() => setFormKind('admission')} />}
            {section === 'inventory' && (
              <PhdItemsOverview scholar={scholar} aside={(canMake || (accountant && sentOn)) && (
                <Button size="sm" onClick={() => navigate(`/phd-inventory?student=${scholar._id}`)} className="bg-teal-700 text-white hover:bg-teal-800"><ListChecks className="mr-1.5 h-4 w-4" />{accountant ? 'Open PhD Inventory' : 'Add or tick in PhD Inventory'}</Button>
              )} />
            )}
            {section === 'details' && (
              <>
          <Card title="Forms filled by the centre"><PhdFormsView scholar={scholar} onFill={accountant && canAct && withMe ? setCorrecting : undefined} />
            {accountant && canAct && withMe && <p className="mt-2 text-sm text-slate-600">If an answer does not match the documents, press Edit and correct it, or send the admission back to the centre.</p>}
            {!accountant && canAct && scholar.status !== 'Cancelled' && <PhdFacultyBox scholar={scholar} apply={setScholar} />}</Card>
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
                            <td className="px-3 py-2 tabular-nums text-slate-800">{monthText(q.year) || '—'}</td>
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
              </>
            )}
            {section === 'history' && (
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
            )}
          </div>
        </div>
      )}

      {correcting > 0 && <PhdFormsEditor scholar={scholar} start={correcting} onClose={() => setCorrecting(0)} onSaved={setScholar} />}
      <PhdTimelineFormDialog kind={canMake ? formKind : ''} scholar={scholar} onClose={() => setFormKind('')} onSaved={timelineSaved} />
      <PhdPaymentCheckDialog payment={opened} scholar={scholar} canCheck={accountant && canAct} onClose={() => setPayId(null)} onChecked={setScholar} />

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
                    <div className="flex justify-between gap-4 py-2"><dt className="shrink-0 text-slate-600">Goes to</dt><dd className="text-right font-semibold text-slate-900">{universityName || 'University not chosen'}</dd></div>
                    <div className="flex justify-between py-2"><dt className="text-slate-600">Admission fee</dt><dd className="font-semibold tabular-nums text-slate-900">{rupee(money.total)}</dd></div>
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
