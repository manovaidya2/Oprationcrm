import { MEDIA } from '../lib/api';
import StudentDocsPanel from '@/components/StudentDocsPanel';
import { AdmissionTimeline, TimelineBadge } from '@/components/AdmissionTimeline';
import { stageOf } from '@/lib/admissionTimeline';
import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Plus, Search, Edit2, Phone, Mail, ArrowLeft, Loader2,
  IndianRupee, FileText, CreditCard, PlusCircle, Trash2,
  History, Download, Send, AlertTriangle, Paperclip, Pencil,
  CheckCircle2, ChevronRight, User, GraduationCap, BookOpen, KeyRound,
  Users, AlertCircle, Hourglass, XCircle, Ban,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { studentsApi, paymentsApi, docsApi, centersApi, counselorsApi, universitiesApi, paymentAccountsApi, authApi, phdApi } from '@/lib/api';
import { activeUniversities } from '@/lib/universities';
import { OTHER_NAME, requestOptions, requestSection } from '@/lib/documentOptions';
import { DocNameField } from '@/components/DocNameField';
import { DocNamesPicker } from '@/components/DocNamesPicker';
import { useLiveRefresh } from '@/lib/realtime';

const fmt   = n => `₹${(Number(n)||0).toLocaleString('en-IN')}`;
const fmtDt = d => d ? new Date(d).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}) : '—';
const MODES = ['UPI', 'Bank Transfer'];
// Roles that can open a centre's panel and work as that centre ("switch to centre").
// AdmissionMarker may only add admissions there: student, fee, payment and submit.
const CENTRE_SWITCH_ROLES = ['Counselor', 'AdmissionMarker'];   // not the Viewer Counselor
// The PhD section of the panel (/center/phd): a separate flow with its own screens, loaded only when it is opened
const CentrePhdSection = lazy(() => import('@/components/phd/CentrePhdSection'));

const blankInstallment = (n = 1) => ({ installmentNumber: n, paymentDate: '', amount: '', reasonOrRequirement: '' });

function cleanInstallments(rows = []) {
  return rows
    .map((r, idx) => ({
      installmentNumber: Number(r.installmentNumber || 0) || idx + 1,
      paymentDate: r.paymentDate || '',
      amount: r.amount === '' || r.amount == null ? 0 : Number(r.amount),
      reasonOrRequirement: r.reasonOrRequirement || '',
    }))
    .filter(r => r.installmentNumber > 0 && (r.paymentDate || r.amount || r.reasonOrRequirement));
}

function validateInstallments(rows = [], netFee = 0) {
  const activeRows = rows.filter(r => r.paymentDate || r.amount || r.reasonOrRequirement);
  if (!activeRows.length) return '';
  const expected = Math.max(0, Number(netFee || 0));
  const total = activeRows.reduce((sum, row) => sum + (Number(row.amount || 0) || 0), 0);
  if (expected > 0 && total < expected) return `Installment total is ${fmt(total)}. Please add remaining installment amount of ${fmt(expected - total)}.`;
  if (expected > 0 && total > expected) return `Fee and installment total mismatch. Net fee is ${fmt(expected)}, installment total is ${fmt(total)}.`;
  return '';
}

function dateInputValue(value) {
  if (!value) return '';
  const raw = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const slash = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slash) {
    const [, d, m, y] = slash;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

function InstallmentTimelineEditor({ rows, setRows, compact = false, expectedAmount = 0 }) {
  const update = (idx, key, value) => setRows(prev => prev.map((row, i) => i === idx ? { ...row, [key]: value } : row));
  const add = () => setRows(prev => {
    const paidTotal = prev.reduce((sum, row) => sum + (Number(row.amount || 0) || 0), 0);
    const remaining = Math.max(0, Number(expectedAmount || 0) - paidTotal);
    return [...prev, { ...blankInstallment((Number(prev.at(-1)?.installmentNumber) || prev.length || 0) + 1), amount: remaining || '' }];
  });
  const remove = idx => setRows(prev => prev.length <= 1 ? [blankInstallment(1)] : prev.filter((_, i) => i !== idx));
  const openDatePicker = event => {
    try { event.currentTarget.showPicker?.(); } catch {}
  };
  const activeRows = rows.filter(r => r.paymentDate || r.amount || r.reasonOrRequirement);
  const installmentTotal = activeRows.reduce((sum, row) => sum + (Number(row.amount || 0) || 0), 0);
  const expected = Math.max(0, Number(expectedAmount || 0));
  const balance = expected ? expected - installmentTotal : 0;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Label className="text-xs font-semibold text-slate-600">Installment Timeline</Label>
          <p className="text-xs text-slate-400">Optional. If added, total installment fees must match net fee.</p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={add} className="border-slate-200">
          <Plus className="h-3.5 w-3.5 mr-1" />Add
        </Button>
      </div>
      <div className={compact ? 'max-h-[42vh] space-y-2 overflow-y-auto pr-1' : 'space-y-2'}>
        {rows.map((row, idx) => (
          <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className={compact ? 'grid gap-2 sm:grid-cols-[88px_150px_120px_minmax(150px,1fr)_36px]' : 'grid gap-2 sm:grid-cols-[110px_1fr_1fr_1.5fr_auto]'}>
              <div>
                <Label className="text-[11px] text-slate-500">No.</Label>
                <Input type="number" min="1" value={row.installmentNumber || ''} onChange={e => update(idx, 'installmentNumber', e.target.value)} className="mt-1 h-9 border-slate-200" />
              </div>
              <div>
                <Label className="text-[11px] text-slate-500">Date</Label>
                <Input
                  type="date"
                  value={dateInputValue(row.paymentDate)}
                  onChange={e => update(idx, 'paymentDate', e.target.value)}
                  onFocus={openDatePicker}
                  onClick={openDatePicker}
                  className="mt-1 h-9 min-w-[140px] cursor-pointer border-slate-200"
                />
              </div>
              <div>
                <Label className="text-[11px] text-slate-500">Fees</Label>
                <Input type="number" value={row.amount || ''} onChange={e => update(idx, 'amount', e.target.value)} placeholder="0" className="mt-1 h-9 border-slate-200" />
              </div>
              <div>
                <Label className="text-[11px] text-slate-500">Reason / Requirement</Label>
                <Input value={row.reasonOrRequirement || ''} onChange={e => update(idx, 'reasonOrRequirement', e.target.value)} placeholder="Call note, requirement..." className="mt-1 h-9 border-slate-200" />
              </div>
              <button type="button" onClick={() => remove(idx)} className="self-end rounded-md p-2 text-slate-400 hover:bg-red-50 hover:text-red-500" title="Remove installment">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
      {expected > 0 && activeRows.length > 0 && (
        <div className={`rounded-lg border px-3 py-2 text-xs font-semibold ${balance === 0 ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : balance > 0 ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-red-200 bg-red-50 text-red-700'}`}>
          Installment total {fmt(installmentTotal)}
          {balance > 0 ? ` · Remaining ${fmt(balance)}` : balance < 0 ? ` · Extra ${fmt(Math.abs(balance))}` : ' · Matched with net fee'}
        </div>
      )}
    </div>
  );
}

// ── Payment Form Fields Component ─────────────────────────────
function PaymentFields({ form, setForm, showAmount = true, showDate = true, showScreenshot = 'required' }) {
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }));
  const isUPI  = form.mode === 'UPI';
  const isBank = form.mode === 'Bank Transfer';
  const [accounts, setAccounts] = useState([]);
  useEffect(() => {
    paymentAccountsApi.list().then(setAccounts).catch(() => {});
  }, []);

  function selectAccount(accId) {
    if (!accId) { set('paidToAccount', ''); set('paidToAccountLabel', ''); return; }
    const acc = accounts.find(a => a._id === accId);
    if (acc) { set('paidToAccount', acc._id); set('paidToAccountLabel', acc.label); }
  }

  return (
    <div className="space-y-3">
      {showAmount && (
        <div>
          <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Amount (₹) *</Label>
          <Input type="number" value={form.amount||''} onChange={e=>set('amount',e.target.value)} placeholder="0" className="mt-1 h-10 border-slate-200 focus:border-indigo-400 focus:ring-indigo-100"/>
        </div>
      )}
      <div className={showDate ? 'grid grid-cols-2 gap-3' : ''}>
        <div>
          <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Payment Mode *</Label>
          <Select value={form.mode||''} onValueChange={v=>set('mode',v)}>
            <SelectTrigger className="mt-1 h-10 border-slate-200"><SelectValue placeholder="Select mode…"/></SelectTrigger>
            <SelectContent>
              <SelectItem value="UPI">UPI</SelectItem>
              <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {showDate && (
          <div>
            <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Date</Label>
            <Input type="date" value={form.paidAt||''} onChange={e=>set('paidAt',e.target.value)} className="mt-1 h-10 border-slate-200"/>
          </div>
        )}
      </div>

      {isUPI && (
        <div className="space-y-2 p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl">
          <p className="text-xs font-bold text-blue-700 uppercase tracking-wider flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-500 inline-block"/>UPI Details
          </p>
          <div>
            <Label className="text-xs text-slate-500">UTR Number *</Label>
            <Input value={form.utrRef||''} onChange={e=>set('utrRef',e.target.value)} placeholder="12-digit UTR" className="mt-0.5 h-9 text-sm border-blue-200 bg-white font-mono"/>
          </div>
        </div>
      )}

      {isBank && (
        <div className="space-y-2 p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl">
          <p className="text-xs font-bold text-emerald-700 uppercase tracking-wider flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block"/>Bank Transfer Details
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs text-slate-500">Bank Name *</Label>
              <Input value={form.bankName||''} onChange={e=>set('bankName',e.target.value)} placeholder="e.g. SBI, HDFC" className="mt-0.5 h-9 text-sm border-emerald-200 bg-white"/>
            </div>
            <div>
              <Label className="text-xs text-slate-500">Account Holder *</Label>
              <Input value={form.accountHolder||''} onChange={e=>set('accountHolder',e.target.value)} placeholder="As per bank" className="mt-0.5 h-9 text-sm border-emerald-200 bg-white"/>
            </div>
            <div>
              <Label className="text-xs text-slate-500">Account Number</Label>
              <Input value={form.accountNumber||''} onChange={e=>set('accountNumber',e.target.value)} placeholder="Account number" className="mt-0.5 h-9 text-sm border-emerald-200 bg-white font-mono"/>
            </div>
            <div>
              <Label className="text-xs text-slate-500">IFSC Code</Label>
              <Input value={form.ifscCode||''} onChange={e=>set('ifscCode',e.target.value)} placeholder="e.g. SBIN0001234" className="mt-0.5 h-9 text-sm border-emerald-200 bg-white font-mono"/>
            </div>
            <div className="col-span-2">
              <Label className="text-xs text-slate-500">UTR / Reference Number *</Label>
              <Input value={form.utrRef||''} onChange={e=>set('utrRef',e.target.value)} placeholder="Transaction UTR/Reference" className="mt-0.5 h-9 text-sm border-emerald-200 bg-white font-mono"/>
            </div>
          </div>
        </div>
      )}

      {/* Paid To Account Dropdown */}
      {accounts.length > 0 && (
        <div>
          <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Paid To Account *</Label>
          <Select value={form.paidToAccount||''} onValueChange={selectAccount}>
            <SelectTrigger className="mt-1 h-10 border-slate-200 focus:border-indigo-400">
              <SelectValue placeholder="Select account payment was made to…"/>
            </SelectTrigger>
            <SelectContent>
              {accounts.map(acc => (
                <SelectItem key={acc._id} value={acc._id}>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${acc.mode === 'UPI' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>{acc.mode}</span>
                    <span>{acc.label}</span>
                    {acc.mode === 'UPI' && acc.upiId && <span className="text-slate-400 text-xs">— {acc.upiId}</span>}
                    {acc.mode === 'Bank Transfer' && acc.bankName && <span className="text-slate-400 text-xs">— {acc.bankName}</span>}
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {form.paidToAccount && (() => {
            const acc = accounts.find(a => a._id === form.paidToAccount);
            if (!acc) return null;
            return (
              <div className="mt-1.5 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2 text-xs text-indigo-800 space-y-0.5">
                <div className="font-semibold">{acc.label}</div>
                {acc.mode === 'UPI' && acc.upiId && <div>UPI ID: <span className="font-mono font-bold">{acc.upiId}</span></div>}
                {acc.mode === 'UPI' && acc.upiName && <div>Name: {acc.upiName}</div>}
                {acc.mode === 'Bank Transfer' && acc.bankName && <div>Bank: <span className="font-bold">{acc.bankName}</span></div>}
                {acc.mode === 'Bank Transfer' && acc.accountHolder && <div>Account Holder: {acc.accountHolder}</div>}
                {acc.mode === 'Bank Transfer' && acc.accountNumber && <div>Account No: <span className="font-mono font-bold">{acc.accountNumber}</span></div>}
                {acc.mode === 'Bank Transfer' && acc.ifscCode && <div>IFSC: <span className="font-mono">{acc.ifscCode}</span></div>}
              </div>
            );
          })()}
        </div>
      )}

      {/* Payment Screenshot */}
{showScreenshot && <div>
  <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
    Payment Screenshot {showScreenshot === 'required' ? '*' : ''}
  </Label>
  {form.paymentScreenshot && typeof form.paymentScreenshot === 'string' && (
    <a href={`${MEDIA}${form.paymentScreenshot}`} target="_blank" rel="noreferrer"
      className="text-xs text-indigo-600 underline mt-1 mb-1 flex items-center gap-1">
      <Download className="h-3 w-3"/>View current screenshot
    </a>
  )}
  <input
    type="file"
    accept="image/*,.pdf"
    onChange={e => set('paymentScreenshot', e.target.files[0])}
    className="mt-1 block w-full text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:bg-indigo-50 file:text-indigo-600 file:font-medium"
  />
  {form.paymentScreenshot && form.paymentScreenshot instanceof File && (
    <p className="text-xs text-emerald-600 mt-1 flex items-center gap-1">✓ {form.paymentScreenshot.name}</p>
  )}
</div>}







      <div>
        <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Note</Label>
        <Input value={form.note||''} onChange={e=>set('note',e.target.value)} placeholder="Optional note" className="mt-1 h-9 border-slate-200"/>
      </div>
    </div>
  );
}

// ── Payment display helper ─────────────────────────────────────
function UtrDuplicateWarning({ tx }) {
  const matches = tx?.duplicateUtrMatches || [];
  if (!tx?.utrDuplicate || !matches.length) return null;
  return (
    <div className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700">
      <div className="font-bold">UTR matched with existing payment. Payment not valid.</div>
      <div className="mt-0.5">This UTR already exists in the system. Please verify the UTR before resubmitting.</div>
    </div>
  );
}

function PaymentDetail({ tx, accMap }) {
  if (!tx) return null;
  const isUPI  = tx.mode === 'UPI';
  const isBank = tx.mode === 'Bank Transfer';
  const acc = accMap && tx.paidToAccount ? accMap[String(tx.paidToAccount)] : null;
  const accIsUPI  = acc?.mode === 'UPI';
  const accIsBank = acc?.mode === 'Bank Transfer';
  return (
    <div className="text-xs text-slate-500 space-y-0.5 mt-0.5">
      <div className="flex items-center gap-1.5 flex-wrap">
        {tx.mode && <span className="inline-flex items-center bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md text-xs font-medium">{tx.mode}</span>}
      </div>
      {isUPI  && tx.upiId         && <div>UPI ID: <span className="font-mono font-semibold text-slate-700">{tx.upiId}</span></div>}
      {tx.utrRef                   && <div>UTR: <span className="font-mono font-semibold text-slate-700">{tx.utrRef}</span></div>}
      {isBank && tx.bankName       && <div>Bank: <span className="font-semibold text-slate-700">{tx.bankName}</span></div>}
      {isBank && tx.accountHolder  && <div>Account Holder: <span className="font-semibold text-slate-700">{tx.accountHolder}</span></div>}
      {isBank && tx.accountNumber  && <div>Account No: <span className="font-mono font-semibold text-slate-700">{tx.accountNumber}</span></div>}
      {isBank && tx.ifscCode       && <div>IFSC: <span className="font-mono font-semibold text-slate-700">{tx.ifscCode}</span></div>}
      {tx.note && <div className="italic text-slate-400">"{tx.note}"</div>}
      {tx.source === 'Center Monthly Settlement' && <div className="font-semibold text-indigo-700">Monthly Centre Settlement: {tx.settlementMonth}</div>}
      {tx.recordedBy?.name && <div>Recorded by: <b>{tx.recordedBy.name}</b> ({tx.recordedBy.role})</div>}
      {tx.verifiedBy?.name && <div>Settled/verified by: <b>{tx.verifiedBy.name}</b> ({tx.verifiedBy.role})</div>}
      <UtrDuplicateWarning tx={tx}/>
      {tx.paymentScreenshot && (
  <div className="mt-1.5">
    <a
      href={`${MEDIA}${tx.paymentScreenshot}`}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-1.5 hover:bg-indigo-100 transition-colors"
    >
      <Download className="h-3 w-3"/>View Payment Screenshot
    </a>
  </div>
)}
      {/* Paid To Account box */}
      {(acc || tx.paidToAccountLabel) && (
        <div className="mt-1.5 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2 space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-indigo-500 uppercase tracking-wider">Paid To</span>
            <span className="text-xs font-semibold text-indigo-800">{acc?.label || tx.paidToAccountLabel}</span>
            {acc?.mode && <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${accIsUPI ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>{acc.mode}</span>}
          </div>
          {acc && (
            <div className="space-y-0.5 text-xs text-indigo-700">
              {accIsUPI  && acc.upiId         && <div>UPI ID: <span className="font-mono font-bold">{acc.upiId}</span></div>}
              {accIsUPI  && acc.upiName        && <div>Name: <span className="font-semibold">{acc.upiName}</span></div>}
              {accIsBank && acc.bankName       && <div>Bank: <span className="font-semibold">{acc.bankName}</span></div>}
              {accIsBank && acc.accountHolder  && <div>Account Holder: <span className="font-semibold">{acc.accountHolder}</span></div>}
              {accIsBank && acc.accountNumber  && <div>Account No: <span className="font-mono font-bold">{acc.accountNumber}</span></div>}
              {accIsBank && acc.ifscCode       && <div>IFSC: <span className="font-mono font-semibold">{acc.ifscCode}</span></div>}
              {accIsBank && acc.branch         && <div>Branch: <span className="font-semibold">{acc.branch}</span></div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const APP_STATUS = {
  Draft:              {label:'Draft',              color:'bg-slate-100 text-slate-600 border border-slate-200'},
  Submitted:          {label:'Under Review',       color:'bg-blue-50 text-blue-700 border border-blue-200'},
  Changes_Requested:  {label:'⚠ Changes Needed',  color:'bg-amber-50 text-amber-700 border border-amber-300'},
  // Internal stages — center sees "In Process" 
  Counselor_Approved: {label:'In Process',         color:'bg-slate-100 text-slate-500 border border-slate-200'},
  Accountant_Pending: {label:'In Process',         color:'bg-slate-100 text-slate-500 border border-slate-200'},
  Accountant_Rejected:{label:'In Process',         color:'bg-slate-100 text-slate-500 border border-slate-200'},
  University_Rejected:{label:'In Process',         color:'bg-slate-100 text-slate-500 border border-slate-200'},
  // Visible outcomes
  Sent_To_University: {label:'In Process',         color:'bg-slate-100 text-slate-500 border border-slate-200'},
  Rejected:           {label:'Rejected',           color:'bg-red-50 text-red-600 border border-red-200'},
  Enrolled:           {label:'✓ Enrolled',         color:'bg-emerald-50 text-emerald-700 border border-emerald-200'},
  Cancelled:          {label:'Cancelled',           color:'bg-slate-100 text-slate-500 border border-slate-300'},
};
const FEE_EDITABLE_STATUSES = ['Draft', 'Changes_Requested', 'Accountant_Rejected', 'University_Rejected'];

const DOC_STATUS = {
  Requested:{label:'Requested',color:'bg-blue-50 text-blue-700 border border-blue-200'},
  Changes_Requested:{label:'Changes Needed',color:'bg-amber-50 text-amber-700 border border-amber-300'},
  Forwarded:{label:'Forwarded',color:'bg-indigo-50 text-indigo-700 border border-indigo-200'},
  Fee_Approved:{label:'Fee Approved',color:'bg-green-50 text-green-700 border border-green-200'},
  Fee_Rejected:{label:'Fee Rejected',color:'bg-red-50 text-red-600 border border-red-200'},
  With_Inventory:{label:'With Inventory',color:'bg-sky-50 text-sky-700 border border-sky-200'},
  Sent_To_University:{label:'At University',color:'bg-purple-50 text-purple-700 border border-purple-200'},
  University_Dispatched:{label:'Uni Dispatched',color:'bg-violet-50 text-violet-700 border border-violet-200'},
  Dispatch_Received:{label:'Received in Inventory',color:'bg-teal-50 text-teal-700 border border-teal-200'},
  Counselor_Received:{label:'With Counselor',color:'bg-indigo-50 text-indigo-700 border border-indigo-200'},
  Center_Notified:{label:'⚡ Pay Required',color:'bg-amber-50 text-amber-700 border border-amber-300'},
  Payment_Submitted:{label:'Payment Sent',color:'bg-blue-50 text-blue-700 border border-blue-200'},
  Payment_Verified:{label:'Payment Verified',color:'bg-green-50 text-green-700 border border-green-200'},
  Dispatched:{label:'🚚 Dispatched',color:'bg-teal-50 text-teal-700 border border-teal-200'},
  Delivered:{label:'✓ Delivered',color:'bg-emerald-50 text-emerald-700 border border-emerald-200'},
  Closed:{label:'Closed',color:'bg-slate-100 text-slate-600 border border-slate-300'},
  Deleted:{label:'Deleted',color:'bg-red-50 text-red-700 border border-red-200'},
  Correction_Requested:{label:'Correction requested',color:'bg-orange-50 text-orange-700 border border-orange-200'},
  Correction_Forwarded:{label:'Correction requested',color:'bg-orange-50 text-orange-700 border border-orange-200'},
};
// a correction the centre asked for: where it is now
const CORRECTION_WHERE = {
  Correction_Requested: 'with the counselor', Correction_Forwarded: 'with the accountant',
  Sent_To_University: 'at the university for correction', University_Dispatched: 'corrected copy on the way to our office',
  Dispatch_Received: 'corrected copy being checked', Payment_Verified: 'corrected copy ready to courier to you', Dispatched: 'corrected copy couriered to you',
};
const SBadge = ({status,map}) => {
  const s=(map||APP_STATUS)[status]||{label:status,color:'bg-slate-100 text-slate-600 border border-slate-200'};
  return <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${s.color}`}>{s.label}</span>;
};

// ── Cancelled Application Banner with Settlement Request ──────
function CancelledBanner({ student, onSettlementRequested }) {
  const { user, switchedCenter } = useAuth();
  const isCounselorSwitch = !!(CENTRE_SWITCH_ROLES.includes(user?.role) && switchedCenter?._id);
  const [requesting, setRequesting] = useState(false);
  const [note,       setNote]       = useState('');
  const [noteOpen,   setNoteOpen]   = useState(false);

  async function handleRequest() {
    setRequesting(true);
    try {
      await studentsApi.requestSettlement(student._id, note, { actingAsCenter: isCounselorSwitch });
      toast.success('Settlement request sent');
      setNoteOpen(false);
      setNote('');
      onSettlementRequested();
    } catch(e) {
      toast.error(e.message || 'Failed to send request');
    } finally {
      setRequesting(false);
    }
  }

  return (
    <div className="bg-slate-100 border border-slate-300 rounded-xl px-4 py-4 space-y-3">
      {/* Title row */}
      <div className="flex items-center gap-2">
        <span className="text-lg">🚫</span>
        <div>
          <p className="text-sm font-bold text-slate-700">Application Cancelled</p>
          {student.rejectionReason && (
            <p className="text-xs text-slate-500 mt-0.5">Reason: {student.rejectionReason}</p>
          )}
        </div>
      </div>

      {/* Settlement status */}
      {(() => {
        const hist = student.statusHistory || [];
        const isSettled   = student.amountSettled;
        const isForwarded = student.settlementForwardedToAccountant || hist.some(h => h.status === 'Settlement_Forwarded');
        const isRequested = student.settlementRequested              || hist.some(h => h.status === 'Settlement_Requested');

        if (isSettled) return (
          <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5">
            <span className="text-base">✅</span>
            <div>
              <p className="text-sm font-semibold text-emerald-700">Amount Settled</p>
              <p className="text-xs text-emerald-600">Refund/adjustment has been processed</p>
            </div>
          </div>
        );
        if (isForwarded) return (
          <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2.5">
            <span className="text-base">📋</span>
            <div>
              <p className="text-sm font-semibold text-indigo-700">In Process</p>
              <p className="text-xs text-indigo-600">Refund/adjustment is being processed</p>
            </div>
          </div>
        );
        if (isRequested) return (
          <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2.5">
            <span className="text-base">⏳</span>
            <div>
              <p className="text-sm font-semibold text-blue-700">Settlement Requested</p>
              <p className="text-xs text-blue-600">Counselor has been notified </p>
            </div>
          </div>
        );
        return (
          <div className="space-y-2">
            <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-700">
              <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0"/>
              If fees were paid, request settlement so the counselor can review and forward  for refund/adjustment.
            </div>

            {noteOpen ? (
              <div className="space-y-2">
                <textarea
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  placeholder="Add a note for the accountant (optional) — e.g. amount paid, bank details…"
                  rows={2}
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-400 resize-none bg-white"
                />
                <div className="flex gap-2">
                  <button
                    onClick={() => { setNoteOpen(false); setNote(''); }}
                  className="px-3 py-1.5 text-xs text-slate-500 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleRequest}
                  disabled={requesting}
                  className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50"
                >
                  {requesting && <Loader2 className="h-3 w-3 animate-spin"/>}
                  Send Request to Counselor
                </button>
              </div>
            </div>
          ) : user?.role === 'AdmissionMarker' ? null : (
            <button
              onClick={() => setNoteOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors"
            >
              <IndianRupee className="h-3.5 w-3.5"/>
              Request Amount Settlement
            </button>
          )}
          </div>
        );
      })()}

      <p className="text-xs text-slate-400">All other actions are disabled.</p>
    </div>
  );
}

const SUBMISSION_DOC_NAME = 'Upload All Documents (Single PDF)';
const MAX_SUBMISSION_PDF_BYTES = 10 * 1024 * 1024;

function validateSubmissionPdf(file) {
  if (!file) return '';
  const isPdf = file.type === 'application/pdf' || file.name?.toLowerCase().endsWith('.pdf');
  if (!isPdf) return 'Please upload a PDF file only.';
  if (file.size > MAX_SUBMISSION_PDF_BYTES) return 'PDF size must be 10 MB or less.';
  return '';
}

const EMPTY_STUDENT = {
  name:'', fatherName:'', motherName:'', dob:'', age:'',
  phone:'', email:'', address:'', gender:'', aadharNumber:'',
  tenth_percent:'', tenth_year:'', tenth_board:'',
  twelfth_percent:'', twelfth_year:'', twelfth_board:'',
  courseName:'', courseYear:'', universityId:'',
};

// ── Section Header ─────────────────────────────────────────────
function SectionHeader({ icon: Icon, label, color = 'text-slate-500', bg = 'bg-slate-100' }) {
  return (
    <div className="flex items-center gap-2.5 mb-3">
      <div className={`h-7 w-7 rounded-lg ${bg} flex items-center justify-center`}>
        <Icon className={`h-3.5 w-3.5 ${color}`}/>
      </div>
      <h3 className="font-semibold text-sm text-slate-800">{label}</h3>
    </div>
  );
}

// ── Step Indicator ────────────────────────────────────────────
function StepIndicator({ step }) {
  const steps = [
    { n:1, label:'Student Details', icon:User },
    { n:2, label:'Fee Details',     icon:IndianRupee },
    { n:3, label:'Review & Submit', icon:CheckCircle2 },
  ];
  return (
    <div className="flex items-center justify-center gap-0 mb-6">
      {steps.map((s, i) => (
        <div key={s.n} className="flex items-center">
          <div className={`flex flex-col items-center gap-1.5 ${step >= s.n ? 'text-indigo-600' : 'text-slate-400'}`}>
            <div className={`h-9 w-9 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-all shadow-sm ${
              step > s.n  ? 'bg-emerald-500 border-emerald-500 text-white shadow-emerald-200' :
              step === s.n ? 'bg-indigo-600 border-indigo-600 text-white shadow-indigo-200' :
                             'bg-white border-slate-200 text-slate-400'
            }`}>
              {step > s.n ? '✓' : s.n}
            </div>
            <span className="text-xs font-semibold whitespace-nowrap">{s.label}</span>
          </div>
          {i < steps.length - 1 && (
            <div className={`h-0.5 w-10 sm:w-16 mx-2 mb-5 rounded-full transition-all ${step > s.n ? 'bg-emerald-400' : 'bg-slate-200'}`}/>
          )}
        </div>
      ))}
    </div>
  );
}

// ── Field Group ────────────────────────────────────────────────
function FieldGroup({ label, children }) {
  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden">
      <div className="bg-slate-50 px-4 py-2 border-b border-slate-200">
        <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">{label}</p>
      </div>
      <div className="p-4">
        {children}
      </div>
    </div>
  );
}

// ── Add Student Wizard ────────────────────────────────────────
function AddStudentWizard({ onClose, onSaved, defCounselor, centerId, actingAsCenter = false }) {
  const [step,   setStep]   = useState(1);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_STUDENT });
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const [universities, setUniversities] = useState([]);
  useEffect(() => {
    if (centerId) {
      centersApi.getOne(centerId)
        .then(center => {
          const allowed = center?.allowedUniversities || [];
          if (allowed.length > 0) setUniversities(activeUniversities(allowed));
          else universitiesApi.getAll().then(list => setUniversities(activeUniversities(list))).catch(() => {});
        })
        .catch(() => { universitiesApi.getAll().then(list => setUniversities(activeUniversities(list))).catch(() => {}); });
    } else {
      universitiesApi.getAll().then(list => setUniversities(activeUniversities(list))).catch(() => {});
    }
  }, [centerId]);

  const [fee, setFee] = useState({ totalFee:'', discount:'', notes:'' });
  const [feeInstallments, setFeeInstallments] = useState([blankInstallment(1)]);
  const setF = (k, v) => setFee(p => ({ ...p, [k]: v }));

  const [submissionPdf, setSubmissionPdf] = useState(null);

  const netFee = Number(fee.totalFee||0) - Number(fee.discount||0);

  async function handleSave() {
    if (!form.name.trim())       return toast.error('Student name required');
    // if (!form.phone.trim())      return toast.error('Phone required');
    if (!form.courseName.trim()) return toast.error('Course name required');
    if (!form.universityId)      return toast.error('Please select a university');
    if (!defCounselor)           return toast.error('No counselor assigned. Contact admin.');
    if (fee.totalFee && Number(fee.totalFee) > 0) {
      const err = validateInstallments(feeInstallments, netFee);
      if (err) return toast.error(err);
    }
    const docErr = validateSubmissionPdf(submissionPdf);
    if (docErr) return toast.error(docErr);
    setSaving(true);
    try {
      const student = await studentsApi.create({ ...form, counselor: defCounselor, center: centerId, actingAsCenter });
      if (fee.totalFee && Number(fee.totalFee) > 0) {
        await paymentsApi.upsertFee(student._id, {
          totalFee: Number(fee.totalFee), discount: Number(fee.discount)||0, notes: fee.notes,
          installments: cleanInstallments(feeInstallments),
          actingAsCenter,
        });
      }
      if (submissionPdf) {
        const BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
        const token = localStorage.getItem('crm_token');
        const fd = new FormData();
        fd.append('submissionDocs', JSON.stringify([{ name: SUBMISSION_DOC_NAME, fileUrl: '' }]));
        fd.append('submissionFile_0', submissionPdf);
        fd.append('submissionDocCount', '1');
        fd.append('actingAsCenter', 'true');
        const res = await fetch(`${BASE}/students/${student._id}`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Failed to upload documents');
        }
      }
      toast.success('Student added successfully!');
      onSaved();
      onClose();
    } catch(e) { toast.error(e.message); } finally { setSaving(false); }
  }

  return (
    <div className="space-y-5">
      <StepIndicator step={step}/>

      {/* ── STEP 1 ─────────────────────────────────────── */}
      {step === 1 && (
        <div className="space-y-4">
          <FieldGroup label="Personal Information">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label className="text-xs font-semibold text-slate-600">Full Name *</Label>
                <Input value={form.name} onChange={e=>set('name',e.target.value.toUpperCase())} placeholder="Student's full name" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Father's Name *</Label>
                <Input value={form.fatherName} onChange={e=>set('fatherName',e.target.value.toUpperCase())} placeholder="Father's full name" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Mother's Name</Label>
                <Input value={form.motherName} onChange={e=>set('motherName',e.target.value.toUpperCase())} placeholder="Mother's full name" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Date of Birth</Label>
                <Input type="date" value={form.dob} onChange={e=>{ set('dob',e.target.value); if(e.target.value){ const age=Math.floor((new Date()-new Date(e.target.value))/(365.25*24*3600*1000)); set('age',String(age)); }}} className="mt-1 border-slate-200 h-10"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Age</Label>
                <Input type="number" value={form.age} onChange={e=>set('age',e.target.value)} placeholder="Auto-fills from DOB" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Gender</Label>
                <Select value={form.gender} onValueChange={v=>set('gender',v)}>
                  <SelectTrigger className="mt-1 border-slate-200 h-10"><SelectValue placeholder="Select…"/></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Male">Male</SelectItem>
                    <SelectItem value="Female">Female</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Phone </Label>
                <Input value={form.phone} onChange={e=>set('phone',e.target.value)} placeholder="+91 XXXXX XXXXX" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Email</Label>
                <Input type="email" value={form.email} onChange={e=>set('email',e.target.value)} placeholder="student@example.com" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Aadhaar Number</Label>
                <Input value={form.aadharNumber} onChange={e=>set('aadharNumber',e.target.value.toUpperCase())} placeholder="XXXX XXXX XXXX" className="mt-1 border-slate-200 h-10 font-mono"/>
              </div>
              <div className="col-span-2">
                <Label className="text-xs font-semibold text-slate-600">Address</Label>
                <Input value={form.address} onChange={e=>set('address',e.target.value.toUpperCase())} placeholder="Full address" className="mt-1 border-slate-200 h-10"/>
              </div>
            </div>
          </FieldGroup>

          <FieldGroup label="Academic Information">
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-3">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <span className="h-px flex-1 bg-slate-200"/>10th Details<span className="h-px flex-1 bg-slate-200"/>
                </p>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">10th %</Label>
                <Input value={form.tenth_percent} onChange={e=>set('tenth_percent',e.target.value.toUpperCase())} placeholder="e.g. 85.5" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Passing Year</Label>
                <Input value={form.tenth_year} onChange={e=>set('tenth_year',e.target.value.toUpperCase())} placeholder="e.g. 2020" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Board</Label>
                <Input value={form.tenth_board} onChange={e=>set('tenth_board',e.target.value.toUpperCase())} placeholder="CBSE / State" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div className="col-span-3">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 mt-1 flex items-center gap-1.5">
                  <span className="h-px flex-1 bg-slate-200"/>12th Details<span className="h-px flex-1 bg-slate-200"/>
                </p>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">12th %</Label>
                <Input value={form.twelfth_percent} onChange={e=>set('twelfth_percent',e.target.value.toUpperCase())} placeholder="e.g. 78.0" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Passing Year</Label>
                <Input value={form.twelfth_year} onChange={e=>set('twelfth_year',e.target.value.toUpperCase())} placeholder="e.g. 2022" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Board</Label>
                <Input value={form.twelfth_board} onChange={e=>set('twelfth_board',e.target.value.toUpperCase())} placeholder="CBSE / State" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div className="col-span-3">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 mt-1 flex items-center gap-1.5">
                  <span className="h-px flex-1 bg-slate-200"/>Course for Admission<span className="h-px flex-1 bg-slate-200"/>
                </p>
              </div>
              <div className="col-span-2">
                <Label className="text-xs font-semibold text-slate-600">Course Name *</Label>
                <Input value={form.courseName} onChange={e=>set('courseName',e.target.value.toUpperCase())} placeholder="e.g. MBA, BCA, B.Tech" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Session</Label>
                <Input value={form.courseYear} onChange={e=>set('courseYear',e.target.value.toUpperCase())} placeholder="2024-26" className="mt-1 border-slate-200 h-10"/>
              </div>
              <div className="col-span-3">
                <Label className="text-xs font-semibold text-slate-600">University *</Label>
                <Select value={form.universityId} onValueChange={v=>set('universityId',v)}>
                  <SelectTrigger className="mt-1 border-slate-200 h-10">
                    <SelectValue placeholder="Select university…"/>
                  </SelectTrigger>
                  <SelectContent>
                    {universities.map(u=>(
                      <SelectItem key={u._id} value={u._id}>{u.name}{u.shortName ? ` (${u.shortName})` : ''}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </FieldGroup>

          <FieldGroup label="Documents Upload">
            <p className="text-xs text-slate-400 mb-3">Upload all student documents in one PDF file. Maximum file size: 10 MB.</p>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-700">{SUBMISSION_DOC_NAME}</p>
                  <p className="text-xs text-slate-400">Accepted format: PDF only.</p>
                  {submissionPdf && <p className="mt-1 truncate text-xs font-medium text-emerald-700">{submissionPdf.name}</p>}
                </div>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={e => {
                    const file = e.target.files?.[0] || null;
                    const err = validateSubmissionPdf(file);
                    if (err) {
                      toast.error(err);
                      e.target.value = '';
                      setSubmissionPdf(null);
                      return;
                    }
                    setSubmissionPdf(file);
                  }}
                  className="text-xs file:mr-2 file:rounded file:border file:border-slate-200 file:bg-white file:px-3 file:py-1.5 file:text-xs file:text-slate-600"
                />
              </div>
            </div>
          </FieldGroup>
        </div>
      )}

      {/* ── STEP 2 ─────────────────────────────────────── */}
      {step === 2 && (
        <div className="space-y-4">
          <FieldGroup label="Fee Structure">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-xs font-semibold text-slate-600">Total Fee (₹) *</Label>
                <Input type="number" value={fee.totalFee} onChange={e => setF('totalFee',e.target.value)}
                  placeholder="e.g. 50000" className="text-lg font-bold mt-1 h-12 border-slate-200"/>
              </div>
              <div>
                <Label className="text-xs font-semibold text-slate-600">Discount (₹)</Label>
                <Input type="number" value={fee.discount} onChange={e => setF('discount',e.target.value)}
                  placeholder="0" className="text-lg font-bold mt-1 h-12 border-slate-200"/>
              </div>
            </div>

            {fee.totalFee && (
              <div className="grid grid-cols-3 gap-3 mt-4">
                <div className="bg-slate-50 rounded-xl py-3 text-center border border-slate-200">
                  <div className="text-xs text-slate-400 font-medium uppercase tracking-wider">Total Fee</div>
                  <div className="text-lg font-bold text-slate-700 mt-1">{fmt(Number(fee.totalFee))}</div>
                </div>
                <div className="bg-amber-50 rounded-xl py-3 text-center border border-amber-200">
                  <div className="text-xs text-amber-500 font-medium uppercase tracking-wider">Discount</div>
                  <div className="text-lg font-bold text-amber-600 mt-1">- {fmt(Number(fee.discount||0))}</div>
                </div>
                <div className="bg-emerald-50 rounded-xl py-3 text-center border border-emerald-300">
                  <div className="text-xs text-emerald-600 font-medium uppercase tracking-wider">Net Payable</div>
                  <div className="text-lg font-bold text-emerald-700 mt-1">{fmt(netFee)}</div>
                </div>
              </div>
            )}

            <div className="mt-3">
              <Label className="text-xs font-semibold text-slate-600">Notes</Label>
              <Textarea rows={2} value={fee.notes} onChange={e => setF('notes',e.target.value)}
                placeholder="Any payment terms, installment details, etc." className="mt-1 border-slate-200 text-sm resize-none"/>
            </div>

            <div className="mt-4">
                <InstallmentTimelineEditor rows={feeInstallments} setRows={setFeeInstallments} expectedAmount={netFee} />
            </div>
          </FieldGroup>

          <div className="flex items-start gap-2.5 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
            <div className="h-5 w-5 rounded-full bg-blue-200 flex items-center justify-center flex-shrink-0 mt-0.5">
              <span className="text-blue-700 text-xs font-bold">i</span>
            </div>
            <p className="text-xs text-blue-700">Fee details are locked after first submission. You can add payments later from the student's Fee tab.</p>
          </div>
        </div>
      )}

      {/* ── STEP 3 ─────────────────────────────────────── */}
      {step === 3 && (
        <div className="space-y-4">
          <p className="text-sm text-slate-500">Review all details before saving.</p>

          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="bg-slate-50 px-4 py-2.5 flex items-center justify-between border-b border-slate-200">
              <span className="font-semibold text-sm text-slate-700 flex items-center gap-2"><User className="h-4 w-4 text-slate-400"/>Student Details</span>
              <button onClick={() => setStep(1)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1">
                <Pencil className="h-3 w-3"/>Edit
              </button>
            </div>
            <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
              {[
                ['Name', form.name],['Father', form.fatherName],['Mother', form.motherName],
                ['DOB', form.dob ? fmtDt(form.dob) : ''],['Age', form.age],['Gender', form.gender],
                ['Phone', form.phone],['Email', form.email],['Aadhaar', form.aadharNumber],
                ['10th %', form.tenth_percent && `${form.tenth_percent}% (${form.tenth_year})`],
                ['12th %', form.twelfth_percent && `${form.twelfth_percent}% (${form.twelfth_year})`],
                ['Course', form.courseName],['Session', form.courseYear],
                ['University', form.universityId ? (universities.find(u=>u._id===form.universityId)?.name || form.universityId) : ''],
              ].filter(([,v])=>v).map(([l,v])=>(
                <div key={l} className="bg-slate-50 rounded-lg px-3 py-2">
                  <div className="text-xs text-slate-400 font-medium">{l}</div>
                  <div className="font-semibold text-slate-700 mt-0.5 text-sm break-words">{v}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="bg-slate-50 px-4 py-2.5 flex items-center justify-between border-b border-slate-200">
              <span className="font-semibold text-sm text-slate-700 flex items-center gap-2"><IndianRupee className="h-4 w-4 text-slate-400"/>Fee Details</span>
              <button onClick={() => setStep(2)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1">
                <Pencil className="h-3 w-3"/>Edit
              </button>
            </div>
            <div className="p-4">
              {fee.totalFee ? (
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="bg-slate-50 rounded-lg py-2 border border-slate-200"><div className="text-xs text-slate-400">Total</div><div className="font-bold text-slate-700">{fmt(Number(fee.totalFee))}</div></div>
                  <div className="bg-amber-50 rounded-lg py-2 border border-amber-200"><div className="text-xs text-amber-500">Discount</div><div className="font-bold text-amber-600">- {fmt(Number(fee.discount||0))}</div></div>
                  <div className="bg-emerald-50 rounded-lg py-2 border border-emerald-200"><div className="text-xs text-emerald-600">Net</div><div className="font-bold text-emerald-700">{fmt(netFee)}</div></div>
                </div>
              ) : <p className="text-sm text-slate-400 italic">No fee set — can add later</p>}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="bg-slate-50 px-4 py-2.5 flex items-center justify-between border-b border-slate-200">
              <span className="font-semibold text-sm text-slate-700 flex items-center gap-2"><FileText className="h-4 w-4 text-slate-400"/>Documents</span>
              <button onClick={() => setStep(1)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1">
                <Pencil className="h-3 w-3"/>Edit
              </button>
            </div>
            <div className="p-4">
              {submissionPdf ? (
                <span className="text-xs inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
                  <CheckCircle2 className="h-3 w-3 flex-shrink-0"/>
                  <span className="truncate">{SUBMISSION_DOC_NAME}: {submissionPdf.name}</span>
                </span>
              ) : (
                <p className="text-sm text-slate-400 italic">No PDF uploaded</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between pt-3 border-t border-slate-200">
        <Button variant="outline" onClick={() => { if(step===1) onClose(); else setStep(p=>p-1); }}
          className="border-slate-200 text-slate-600 hover:bg-slate-50">
          {step === 1 ? 'Cancel' : '← Back'}
        </Button>
        <div className="flex gap-2">
          {step < 3 && (
            <Button onClick={() => {
              if (step===1) {
                if (!form.name.trim())     return toast.error('Name required');
                // if (!form.phone.trim())    return toast.error('Phone required');
                if (!form.courseName.trim()) return toast.error('Course name required');
              }
              setStep(p=>p+1);
            }} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              Next →
            </Button>
          )}
          {step === 3 && (
            <Button onClick={handleSave} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700 text-white px-6">
              {saving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin"/>}
              Save Student
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── FEE SECTION ──────────────────────────────────────────────
function FeeSection({ studentId, appStatus, student }) {

  const { user, switchedCenter } = useAuth();
  const isCounselorSwitch = !!(CENTRE_SWITCH_ROLES.includes(user?.role) && switchedCenter?._id);
  const admissionOnly = user?.role === 'AdmissionMarker';   // adds course-fee payments (the first and every later one) and edits them (not delete) until the counselor sends them on
  // a payment can be changed until the counselor accepts it and sends it to the accountant
  const txLockReason = tx => (tx.verificationStatus === 'verified' ? 'Verified — cannot edit'
    : tx.verificationStatus === 'pending_accountant' ? 'The counselor has sent it to the accountant — cannot edit'
    : tx.verificationStatus === 'adjusted' ? 'Adjusted — cannot edit' : '');
  const isCancelled = appStatus === 'Cancelled';
  const studentForExpiry = student || {};
  const [data,setData]=useState(null); const [loading,setLoading]=useState(true);
  const [feeOpen,setFeeOpen]=useState(false); const [txOpen,setTxOpen]=useState(false);
  const [editTx,setEditTx]=useState(null);
  const [saving,setSaving]=useState(false);
  const [accMap,setAccMap]=useState({});
  const [ff,setFf]=useState({totalFee:'',discount:'',notes:''});
  const [ffInstallments,setFfInstallments]=useState([blankInstallment(1)]);
  const EMPTY_TF = {amount:'',mode:'',upiId:'',utrRef:'',bankName:'',accountHolder:'',accountNumber:'',ifscCode:'',note:'',paidAt:'', paymentScreenshot: null};
  const [tf,setTf]=useState({...EMPTY_TF});

  useEffect(() => {
    paymentAccountsApi.list().then(accs => {
      const map = {};
      accs.forEach(a => { map[String(a._id)] = a; });
      setAccMap(map);
    }).catch(() => {});
  }, []);

  const load=useCallback(async(quiet)=>{ try{ if(quiet!==true) setLoading(true);setData(await paymentsApi.get(studentId, { checkDuplicates: true }));} catch{} finally{setLoading(false);} },[studentId]);
  useEffect(()=>{load();},[load]);
  useLiveRefresh(['payments'], () => load(true), msg => !msg.studentId || msg.studentId === String(studentId));   // verified / rejected by another login

  const canSetFee = !isCancelled && FEE_EDITABLE_STATUSES.includes(appStatus);
  const canAddPayment = !isCancelled;

  async function saveFee(){
    if(!ff.totalFee) return toast.error('Total fee required');
    const err = validateInstallments(ffInstallments, Number(ff.totalFee || 0) - Number(ff.discount || 0));
    if(err) return toast.error(err);
    setSaving(true);
    try{ await paymentsApi.upsertFee(studentId,{totalFee:Number(ff.totalFee),discount:Number(ff.discount)||0,notes:ff.notes,installments:cleanInstallments(ffInstallments),actingAsCenter:isCounselorSwitch}); toast.success('Fee saved'); setFeeOpen(false); load(); }
    catch(e){toast.error(e.message);} finally{setSaving(false);}
  }

  async function addTx(){
    if(!tf.amount||Number(tf.amount)<=0) return toast.error('Enter valid amount');
    if(!tf.mode) return toast.error('Select payment mode');
    if(!tf.utrRef.trim()) return toast.error('UTR number is required');
    if (!tf.paymentScreenshot) return toast.error('Payment screenshot is required');
    if(tf.mode==='Bank Transfer' && !tf.bankName.trim()) return toast.error('Bank name is required');
    if(tf.mode==='Bank Transfer' && !tf.accountHolder.trim()) return toast.error('Account holder name is required');
    setSaving(true);
    try{
      const BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
    const token = localStorage.getItem('crm_token');
    const fd = new FormData();
    fd.append('amount', tf.amount);
    fd.append('mode', tf.mode);
    fd.append('upiId', tf.upiId || '');
    fd.append('utrRef', tf.utrRef || '');
    fd.append('bankName', tf.bankName || '');
    fd.append('accountHolder', tf.accountHolder || '');
    fd.append('accountNumber', tf.accountNumber || '');
    fd.append('ifscCode', tf.ifscCode || '');
    fd.append('note', tf.note || '');
    fd.append('paidAt', tf.paidAt || '');
    fd.append('paidToAccount', tf.paidToAccount || '');
    fd.append('paidToAccountLabel', tf.paidToAccountLabel || '');
    if (isCounselorSwitch) fd.append('actingAsCenter', 'true');
    if (tf.paymentScreenshot) fd.append('paymentScreenshot', tf.paymentScreenshot);

    const res = await fetch(`${BASE}/payments/${studentId}/transactions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    if(!res.ok){ const e = await res.json(); throw new Error(e.message || 'Failed'); }
      toast.success('Payment recorded'); setTxOpen(false);
      setTf({...EMPTY_TF}); load();
    } catch(e){toast.error(e.message);} finally{setSaving(false);}
  }

  async function updateTx(){
    if(!editTx) return;
    if(!editTx.amount || Number(editTx.amount) <= 0) return toast.error('Enter valid amount');
    setSaving(true);
    try{
      const fd = new FormData();
      fd.append('amount',        String(Number(editTx.amount)));
      fd.append('mode',          editTx.mode          || '');
      fd.append('upiId',         editTx.upiId         || '');
      fd.append('utrRef',        editTx.utrRef        || '');
      fd.append('bankName',      editTx.bankName      || '');
      fd.append('accountHolder', editTx.accountHolder || '');
      fd.append('accountNumber', editTx.accountNumber || '');
      fd.append('ifscCode',      editTx.ifscCode      || '');
      fd.append('note',          editTx.note          || '');
      fd.append('paidAt',        editTx.paidAt        || '');
      if(isCounselorSwitch) fd.append('actingAsCenter', 'true');
      if(editTx.paymentScreenshot instanceof File) fd.append('paymentScreenshot', editTx.paymentScreenshot);
      const BASE  = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
      const token = localStorage.getItem('crm_token');
      const res   = await fetch(`${BASE}/payments/${studentId}/transactions/${editTx._id}`, {
        method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: fd,
      });
      if(!res.ok){ const e = await res.json(); throw new Error(e.message || 'Failed'); }
      toast.success('Updated'); setEditTx(null); load();
    } catch(e){toast.error(e.message);} finally{setSaving(false);}
  }

  async function resendTx(){
    if(!editTx) return;
    if(!editTx.amount || Number(editTx.amount) <= 0) return toast.error('Enter valid amount');
    if(editTx.verificationStatus === 'verified') return toast.error('Cannot resend a verified payment');
    setSaving(true);
    try{
      const fd = new FormData();
      fd.append('amount', String(Number(editTx.amount)));
      fd.append('mode',          editTx.mode          || '');
      fd.append('upiId',         editTx.upiId         || '');
      fd.append('utrRef',        editTx.utrRef        || '');
      fd.append('bankName',      editTx.bankName      || '');
      fd.append('accountHolder', editTx.accountHolder || '');
      fd.append('accountNumber', editTx.accountNumber || '');
      fd.append('ifscCode',      editTx.ifscCode      || '');
      fd.append('note',          editTx.note          || '');
      fd.append('paidAt',        editTx.paidAt        || '');
      if(isCounselorSwitch) fd.append('actingAsCenter', 'true');
      if(editTx.paymentScreenshot instanceof File) fd.append('paymentScreenshot', editTx.paymentScreenshot);
      await paymentsApi.resendTransaction(studentId, editTx._id, fd);
      toast.success('Payment sent to counselor for review!'); setEditTx(null); load();
    } catch(e){toast.error(e.message);} finally{setSaving(false);}
  }

  async function delTx(id){ if(!confirm('Delete?')) return; try{await paymentsApi.deleteTransaction(studentId,id); toast.success('Deleted'); load();} catch(e){toast.error(e.message);} }

  if(loading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-300"/></div>;

  return (
    <div className="space-y-4">
      {data ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ['Total Fee',   fmt(data.totalFee),   'text-slate-700',   'bg-slate-50 border-slate-200'],
              ['Discount',    fmt(data.discount),    'text-amber-600',   'bg-amber-50 border-amber-200'],
              ['Net Fee',     fmt(data.netFee),      'text-indigo-600',  'bg-indigo-50 border-indigo-200'],
              ['Paid',        fmt(data.paidAmount),  'text-emerald-600', 'bg-emerald-50 border-emerald-200'],
            ].map(([l,v,vc,bg])=>(
              <div key={l} className={`rounded-xl border p-3 text-center ${bg}`}>
                <div className={`text-xl font-bold ${vc}`}>{v}</div>
                <div className="text-xs text-slate-400 font-medium mt-0.5">{l}</div>
              </div>
            ))}
          </div>

          <div className={`flex items-center justify-between rounded-xl border p-4 ${data.dueAmount>0?'border-amber-300 bg-amber-50':'border-emerald-200 bg-emerald-50'}`}>
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Balance Due</span>
              <div className={`text-2xl font-bold mt-0.5 ${data.dueAmount>0?'text-amber-700':'text-emerald-700'}`}>{fmt(data.dueAmount)}</div>
            </div>
            <div className="flex flex-col items-center">
            <div className="flex items-center gap-2 flex-wrap justify-center">
  {canSetFee && <Button size="sm" variant="outline" onClick={()=>{setFf({totalFee:data.totalFee,discount:data.discount,notes:data.notes||''});setFfInstallments((data.installments||[]).length ? data.installments.map(i=>({installmentNumber:i.installmentNumber,paymentDate:i.paymentDate?String(i.paymentDate).split('T')[0]:'',amount:i.amount||'',reasonOrRequirement:i.reasonOrRequirement||''})) : [blankInstallment(1)]);setFeeOpen(true);}} className="border-slate-200 text-slate-600">Edit Fee</Button>}
  {canAddPayment && (
    <Button size="sm" onClick={()=>setTxOpen(true)} className="bg-indigo-600 hover:bg-indigo-700">
      <PlusCircle className="h-3.5 w-3.5 mr-1.5"/>Add Payment
    </Button>
  )}
  {canAddPayment && (
    
      
        <a href="https://eduglobe.ae/payment"
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition-colors whitespace-nowrap"
      >
        <CreditCard className="h-3.5 w-3.5" />
        Pay Online
      </a>
      
    
  )}
</div>
{canAddPayment && (
    <span className="mt-2 text-xs text-slate-800 text-center">
      Click on pay online button, then record details on clicking Add Payment button.
    </span>
  )}
  </div>
          </div>

          {data?.installments?.length>0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                <History className="h-3.5 w-3.5"/>Installment Timeline
              </h4>
              <div className="space-y-2">
                {[...data.installments].sort((a,b)=>new Date(a.paymentDate||0)-new Date(b.paymentDate||0)).map(inst=>(
                  <div key={inst._id || `${inst.installmentNumber}-${inst.paymentDate}`} className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm sm:grid-cols-[90px_1fr_1fr_1fr] sm:items-center">
                    <div className="font-bold text-slate-700">#{inst.installmentNumber}</div>
                    <div><span className="text-xs text-slate-400">Date</span><div className="font-semibold">{fmtDt(inst.paymentDate)}</div></div>
                    <div><span className="text-xs text-slate-400">Fees</span><div className="font-semibold">{fmt(inst.amount)}</div></div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-xs px-2 py-0.5 rounded-full border font-semibold ${
                        inst.status==='Paid'?'bg-emerald-50 text-emerald-700 border-emerald-200':
                        inst.status==='Overdue'?'bg-red-50 text-red-700 border-red-200':
                        inst.status==='Partially_Paid'?'bg-amber-50 text-amber-700 border-amber-200':
                        'bg-slate-50 text-slate-600 border-slate-200'
                      }`}>{String(inst.status||'Pending').replace(/_/g,' ')}</span>
                      {(Number(inst.paidAmount || 0) > 0 || inst.status === 'Partially_Paid') && (
                        <span className="text-xs font-semibold text-emerald-700">
                          Paid {fmt(inst.paidAmount || 0)}
                        </span>
                      )}
                      {inst.status === 'Partially_Paid' && (
                        <span className="text-xs font-semibold text-amber-700">
                          Due {fmt(Math.max(0, Number(inst.amount || 0) - Number(inst.paidAmount || 0)))}
                        </span>
                      )}
                      {inst.reasonOrRequirement&&<span className="text-xs text-slate-500">{inst.reasonOrRequirement}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isCancelled && (
            <div className="flex items-center gap-2 text-xs text-slate-600 bg-slate-100 border border-slate-300 rounded-lg px-3 py-2">
              <span className="text-base">🚫</span> This application is cancelled. Fee records are read-only.
            </div>
          )}
          {!isCancelled && !canSetFee && <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"><AlertTriangle className="h-3.5 w-3.5 flex-shrink-0"/>Fee structure is locked at this stage. It can be edited only while correction is pending.</div>}
          {!isCancelled && data && (data.paidAmount === 0 || data.paidAmount == null) && (() => {
            const expiry = getAdmissionExpiry(studentForExpiry);
            if (!expiry) return null;
            const daysLeft = Math.ceil((expiry - new Date()) / (1000 * 60 * 60 * 24));
            if (daysLeft < 0) return null;
            return (
              <div className="flex items-center justify-between gap-3 bg-red-50 border border-red-300 rounded-xl px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-base">⚠️</span>
                  <div>
                    <p className="text-sm font-bold text-red-700">Admission will expire if payment not made</p>
                    <p className="text-xs text-red-500 mt-0.5">Expiry Date: {fmtDt(expiry)} · {daysLeft} day{daysLeft !== 1 ? 's' : ''} left</p>
                  </div>
                </div>
              </div>
            );
          })()}
        </>
      ) : (
        <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded-xl">
          <div className="h-12 w-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3">
            <IndianRupee className="h-6 w-6 text-slate-400"/>
          </div>
          <p className="text-sm font-medium text-slate-600 mb-1">No fee structure set up</p>
          <p className="text-xs text-slate-400 mb-4">Set up fees to track payments</p>
          {canSetFee ? <Button onClick={()=>{setFf({totalFee:'',discount:'',notes:''});setFfInstallments([blankInstallment(1)]);setFeeOpen(true);}} className="bg-indigo-600 hover:bg-indigo-700">Set Up Fees</Button>
            : isCancelled
              ? <p className="text-xs text-slate-400">Application cancelled — fees cannot be modified.</p>
              : <p className="text-xs text-slate-400">Fee will be set during application submission.</p>}
        </div>
      )}

      {data?.transactions?.length>0 && (
        <div>
          <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
            <History className="h-3.5 w-3.5"/>Payment History
          </h4>
          <div className="space-y-2">
            {[...data.transactions].reverse().map(tx=>(
              <div key={tx._id} className="flex items-center justify-between bg-white rounded-xl border border-slate-200 px-4 py-3 shadow-sm hover:shadow transition-shadow">
                <div className="flex-1 flex items-center gap-3 flex-wrap">
                  <span className="font-bold text-emerald-600 text-base">{fmt(tx.amount)}</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    {tx.paidAt&&<span className="text-xs text-slate-400 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200">{fmtDt(tx.paidAt)}</span>}
                  </div>
                  <PaymentDetail tx={tx} accMap={accMap}/>
                  {['pending_counselor','pending_accountant'].includes(tx.verificationStatus)&&<span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-200 font-medium">Verification Pending</span>}
                  {tx.verificationStatus==='verified'&&<span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 font-medium">Verified</span>}
                  {tx.verificationStatus==='rejected'&&<span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-600 border border-red-200 font-medium">✗ Rejected{tx.verificationNote?`: ${tx.verificationNote}`:''}</span>}
                </div>
                <div className="flex items-center gap-2 ml-3 flex-shrink-0">
                  {isCancelled || txLockReason(tx) ? (
                    <span className="text-slate-300" title={isCancelled ? 'Application cancelled' : txLockReason(tx)}>🔒</span>
                  ) : (
                    <>
                      <button onClick={()=>setEditTx({...tx,paidAt:tx.paidAt?new Date(tx.paidAt).toISOString().split('T')[0]:''})} className="text-slate-300 hover:text-indigo-500 transition-colors p-1" title="Edit (until the counselor sends it to the accountant)"><Pencil className="h-3.5 w-3.5"/></button>
                      {!admissionOnly && <button onClick={()=>delTx(tx._id)} className="text-slate-300 hover:text-red-500 transition-colors p-1" title="Delete"><Trash2 className="h-3.5 w-3.5"/></button>}
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <Dialog open={feeOpen} onOpenChange={setFeeOpen}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-hidden p-0">
          <div className="border-b border-slate-100 px-6 py-4">
            <DialogHeader><DialogTitle className="text-slate-800">Fee Structure</DialogTitle></DialogHeader>
          </div>
          <div className="max-h-[calc(88vh-132px)] space-y-3 overflow-y-auto px-6 py-4">
            <div><Label className="text-xs font-semibold text-slate-600">Total Fee (₹) *</Label><Input type="number" value={ff.totalFee} onChange={e=>setFf(p=>({...p,totalFee:e.target.value}))} className="mt-1 border-slate-200 h-10"/></div>
            <div><Label className="text-xs font-semibold text-slate-600">Discount (₹)</Label><Input type="number" value={ff.discount} onChange={e=>setFf(p=>({...p,discount:e.target.value}))} className="mt-1 border-slate-200 h-10"/></div>
            {ff.totalFee&&<div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-sm font-semibold text-emerald-700">Net: {fmt(Number(ff.totalFee)-Number(ff.discount||0))}</div>}
            <div><Label className="text-xs font-semibold text-slate-600">Notes</Label><Textarea rows={2} value={ff.notes} onChange={e=>setFf(p=>({...p,notes:e.target.value}))} className="mt-1 border-slate-200 resize-none"/></div>
            <InstallmentTimelineEditor rows={ffInstallments} setRows={setFfInstallments} compact expectedAmount={Number(ff.totalFee || 0) - Number(ff.discount || 0)} />
          </div>
          <DialogFooter className="border-t border-slate-100 px-6 py-4"><Button variant="outline" onClick={()=>setFeeOpen(false)} className="border-slate-200">Cancel</Button><Button onClick={saveFee} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700">{saving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={txOpen} onOpenChange={setTxOpen}>
  <DialogContent className="max-w-lg flex flex-col max-h-[90vh]">
    <DialogHeader><DialogTitle className="text-slate-800">Record Payment</DialogTitle></DialogHeader>
    {/* Pay Online banner */}
    <div className="flex items-center gap-3 bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3">
      
        <a href="https://eduglobe.ae/payment"
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg transition-colors whitespace-nowrap"
      >
        <CreditCard className="h-3.5 w-3.5" />
        Pay Online
      </a>
      <p className="text-xs text-indigo-700 font-medium leading-snug">
        Click this button to pay the amount, then fill in the payment details and upload the screenshot below.
      </p>
    </div>
    <div className="overflow-y-auto flex-1 pr-3 pl-2">
      <PaymentFields form={tf} setForm={setTf} showAmount={true} showDate={true}/>
    </div>
          <DialogFooter><Button variant="outline" onClick={()=>setTxOpen(false)} className="border-slate-200">Cancel</Button><Button onClick={addTx} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700">{saving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Record</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editTx} onOpenChange={()=>setEditTx(null)}>
        <DialogContent className="max-w-md max-h-[85vh] flex flex-col">
          <DialogHeader><DialogTitle className="text-slate-800">Update Payment Details</DialogTitle></DialogHeader>
          <div className="overflow-y-auto flex-1 pr-1">
            {editTx && <PaymentFields form={editTx} setForm={setEditTx} showAmount={true} showDate={true} showScreenshot="optional"/>}
          </div>
          <DialogFooter className="flex-wrap gap-2 pt-3 border-t border-slate-100">
            <Button variant="outline" onClick={()=>setEditTx(null)} className="border-slate-200">Cancel</Button>
            <Button onClick={updateTx} disabled={saving} variant="outline" className="border-slate-300 text-slate-700 hover:bg-slate-50">
              {saving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Save Only
            </Button>
            {editTx?.verificationStatus !== 'verified' && (
              <Button onClick={resendTx} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700">
                {saving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}
                <Send className="h-3.5 w-3.5 mr-1.5"/>Save &amp; Send to Counselor
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── DOCS SECTION ─────────────────────────────────────────────
// Document requests are split into two tabs; each tab requests from its own list.
const REQUEST_TABS = [
  { key: 'Marksheet', label: 'Marksheet',       icon: GraduationCap, noun: 'marksheet' },
  { key: 'Other',     label: 'Other Documents', icon: FileText,      noun: 'document' },
];
const requestTab = key => REQUEST_TABS.find(t => t.key === key) || REQUEST_TABS[1];
const requestNameOf = f => (f.pick === OTHER_NAME ? f.customName.trim() : f.pick);
const docKeyOf = n => String(n || '').trim().toLowerCase().replace(/s+/g, ' ');
// a request that is over (a new one for the same document can be made)
const REQUEST_DONE = ['Delivered', 'Closed', 'Deleted', 'Fee_Rejected', 'Rejected'];

function DocsSection({ studentId, isEnrolled, isCancelled }) {
  const { user, switchedCenter } = useAuth();
  const isCounselorSwitch = !!(CENTRE_SWITCH_ROLES.includes(user?.role) && switchedCenter?._id);
  // the Admission Marker requests other documents only (with their payment); the rest is the centre's / counselor's
  const admissionOnly = user?.role === 'AdmissionMarker';
  const shownTabs = REQUEST_TABS.filter(t => !admissionOnly || t.key === 'Other');
  // a marksheet is requested only by the counselor, switched into the centre panel
  const canRequestMarksheet = user?.role === 'Counselor' && isCounselorSwitch;
  const [docs,setDocs]=useState([]); const [loading,setLoading]=useState(true);
  const [tab,setTab]=useState(admissionOnly ? 'Other' : 'Marksheet');
  const [addOpen,setAddOpen]=useState(false); const [payDoc,setPayDoc]=useState(null);
  const [editPay,setEditPay]=useState(null);
  const [editDoc,setEditDoc]=useState(null);
  const [fixDoc,setFixDoc]=useState(null);     // the couriered document the centre needs corrected (Need correction)
  const [fixNote,setFixNote]=useState('');
  const [saving,setSaving]=useState(false);
  const [accMap,setAccMap]=useState({});
  const fileRef=useRef();
  const EMPTY_PF = {amount:'',mode:'',upiId:'',utrRef:'',bankName:'',accountHolder:'',accountNumber:'',ifscCode:'',note:'',paidAt:'',paidToAccount:'',paidToAccountLabel:'',paymentScreenshot:null};
  const EMPTY_DF = {pick:'',customName:'',names:[],chargeFee:'',note:'',payAmount:'',requestType:'Soft Copy'};   // names: the marksheets (one or several)
  const [df,setDf]=useState({...EMPTY_DF});
  const [editDf,setEditDf]=useState({section:'Other',pick:'',customName:'',chargeFee:'',note:'',requestType:'Soft Copy'});
  const [dfPay,setDfPay]=useState({...EMPTY_PF});
  const [docFile,setDocFile]=useState(null);
  // Other documents: one or several, each with its charge — paid together (one payment, split by charge) or separately
  const [otherCharges,setOtherCharges]=useState({});   // name -> charge
  const [payTogether,setPayTogether]=useState(true);
  const [sepPay,setSepPay]=useState({});               // name -> its own payment form
  // the course fee: Other documents can be requested only once it is fully paid
  const [fee,setFee]=useState(null);
  const [feeTick,setFeeTick]=useState(0);
  useEffect(()=>{
    let off=false;
    paymentsApi.get(studentId)
      .then(p=>{ if(!off) setFee({ net:Number(p?.netFee||0), paid:Number(p?.paidAmount||0) }); })
      .catch(()=>{ if(!off) setFee({ net:0, paid:0 }); });
    return ()=>{ off=true; };
  },[studentId,feeTick]);
  useLiveRefresh(['payments'], ()=>setFeeTick(t=>t+1));
  const feeDone = !!fee && fee.net > 0 && fee.paid >= fee.net;
  const feeDue = fee ? Math.max(0, fee.net - fee.paid) : 0;
  const editDocFileRef=useRef();
  const [editDocFile,setEditDocFile]=useState(null);

  useEffect(() => {
    paymentAccountsApi.list().then(accs => {
      const map = {};
      accs.forEach(a => { map[String(a._id)] = a; });
      setAccMap(map);
    }).catch(() => {});
  }, []);
  const [pf,setPf]=useState({...EMPTY_PF});

  const load=useCallback(async()=>{ try{setLoading(true);setDocs(await docsApi.list({studentId, all:'1'}));} catch{} finally{setLoading(false);} },[studentId]);
  useEffect(()=>{load();},[load]);

  const activeTab = requestTab(tab);
  const counts = REQUEST_TABS.reduce((acc, t) => ({ ...acc, [t.key]: docs.filter(d => requestSection(d) === t.key).length }), {});
  const tabDocs = docs.filter(d => requestSection(d) === tab);

  function openAdd(){
    setDf({...EMPTY_DF}); setDfPay({...EMPTY_PF}); setOtherCharges({}); setSepPay({}); setPayTogether(true);
    setDocFile(null); if(fileRef.current) fileRef.current.value='';
    setAddOpen(true);
  }

  // Other documents are requested only together with their full payment — the whole charge (marksheets can be paid later)
  const paymentRequired = tab === 'Other';
  const hasPayAccounts = Object.values(accMap).some(a => a.isActive !== false);
  // the payment details of one payment form
  function payFormProblem(form){
    if(!form.mode) return 'Select payment mode';
    if(form.mode==='Bank Transfer' && !form.bankName.trim()) return 'Bank name is required';
    if(form.mode==='Bank Transfer' && !form.accountHolder.trim()) return 'Account holder name is required';
    if(!form.utrRef.trim()) return 'UTR number is required';
    if(hasPayAccounts && !form.paidToAccount) return 'Select the account the payment was made to';
    if(!(form.paymentScreenshot instanceof File)) return 'Payment screenshot is required';
    return '';
  }
  const chargeOf = n => Number(otherCharges[n]) || 0;
  const otherTotal = df.names.reduce((sum, n) => sum + chargeOf(n), 0);
  const together = payTogether || df.names.length === 1;
  const sepFormOf = n => sepPay[n] || {...EMPTY_PF};
  function otherProblem(){
    if(!df.names.length) return 'Choose the documents';
    const noCharge = df.names.find(n => !(chargeOf(n) > 0));
    if(noCharge) return `Enter the charge for ${noCharge}`;
    if(together) return payFormProblem(dfPay);
    for(const n of df.names){ const p = payFormProblem(sepFormOf(n)); if(p) return `${n}: ${p}`; }
    const utrs = df.names.map(n => sepFormOf(n).utrRef.trim().toUpperCase());
    if(new Set(utrs).size !== utrs.length) return 'Each document needs its own UTR — or choose "Pay together" for one payment';
    return '';
  }

  // other documents: one or several in one go, each with its charge and the payment (together, split by charge — or each its own)
  async function addOtherBatch(){
    const problem = otherProblem();
    if(problem) return toast.error(problem);
    setSaving(true);
    try{
      const fields = p => ({ mode:p.mode, utrRef:p.utrRef.trim(), upiId:p.upiId, bankName:p.bankName, accountHolder:p.accountHolder,
        accountNumber:p.accountNumber, ifscCode:p.ifscCode, paidAt:p.paidAt, paidToAccount:p.paidToAccount, note:p.note });
      const fd=new FormData();
      fd.append('studentId',studentId); fd.append('requestType',df.requestType||'Soft Copy'); fd.append('note',df.note||'');
      fd.append('payTogether', together ? 'true' : 'false');
      if(isCounselorSwitch) fd.append('actingAsCenter','true');
      fd.append('items', JSON.stringify(df.names.map(n => ({ name:n, chargeFee:chargeOf(n), ...(together ? {} : { payment: fields(sepFormOf(n)) }) }))));
      if(together){
        fd.append('paymentAmount',otherTotal);
        fd.append('paymentMode',dfPay.mode); fd.append('paymentUpiId',dfPay.upiId||''); fd.append('paymentUtrRef',dfPay.utrRef.trim());
        fd.append('paymentBankName',dfPay.bankName||''); fd.append('paymentAccountHolder',dfPay.accountHolder||'');
        fd.append('paymentAccountNumber',dfPay.accountNumber||''); fd.append('paymentIfscCode',dfPay.ifscCode||'');
        fd.append('paymentDate',dfPay.paidAt||''); fd.append('paymentPaidToAccount',dfPay.paidToAccount||''); fd.append('paymentNote',dfPay.note||'');
        fd.append('paymentScreenshot',dfPay.paymentScreenshot);
      } else {
        df.names.forEach((n, i) => fd.append(`screenshot_${i}`, sepFormOf(n).paymentScreenshot));
      }
      const r = await docsApi.createOtherBatch(fd);
      toast.success(r.created.length === 1 ? 'Document request submitted' : `${r.created.length} document requests submitted`,
        r.paymentGroup ? { description: `One payment of ${fmt(r.total)} split across them by charge` } : undefined);
      setAddOpen(false); setDf({...EMPTY_DF}); setDfPay({...EMPTY_PF}); setOtherCharges({}); setSepPay({});
      load();
    } catch(e){toast.error(e.message);} finally{setSaving(false);}
  }

  // marksheets: one or several in one go (no charge, no payment) — one request each
  async function addMarksheets(){
    const names = df.names;
    if(!names.length) return toast.error('Choose the marksheets');
    setSaving(true);
    const done = [], failed = [];
    for(const name of names){
      try{
        const fd=new FormData();
        fd.append('studentId',studentId); fd.append('name',name); fd.append('section','Marksheet');
        fd.append('note',df.note); fd.append('chargeFee',0); fd.append('requestType',df.requestType||'Soft Copy');
        if(isCounselorSwitch) fd.append('actingAsCenter','true');
        await docsApi.create(fd);
        done.push(name);
      } catch(e){ failed.push(`${name} (${e.message})`); }
    }
    setSaving(false);
    if(done.length){
      toast.success(done.length === 1 ? `Marksheet request submitted: ${done[0]}` : `${done.length} marksheet requests submitted`);
      setAddOpen(false); setDf({...EMPTY_DF}); load();
    }
    if(failed.length) toast.error(`Not requested: ${failed.join(', ')}`);
  }

  async function addDoc(){
    if(tab === 'Marksheet') return addMarksheets();
    if(tab === 'Other') return addOtherBatch();
    const name = requestNameOf(df);
    if(!name) return toast.error(df.pick === OTHER_NAME ? `Type the ${activeTab.noun} name` : `Choose a ${activeTab.noun}`);
    if(Number(df.chargeFee) < 0) return toast.error('Charge cannot be negative');
    if(paymentRequired){ const problem = payFormProblem(dfPay); if(problem) return toast.error(problem); }
    const payAmount = paymentRequired ? df.chargeFee : df.payAmount;   // other documents: the whole charge
    setSaving(true);
    try{
      const fd=new FormData();
      fd.append('studentId',studentId); fd.append('name',name); fd.append('section',tab);
      fd.append('note',df.note);
      fd.append('chargeFee',tab === 'Marksheet' ? 0 : (Number(df.chargeFee)||0));   // a marksheet has no charge
      fd.append('requestType',df.requestType||'Soft Copy');
      if(isCounselorSwitch) fd.append('actingAsCenter','true');
      if(payAmount&&Number(payAmount)>0){
        fd.append('paymentAmount',payAmount);
        fd.append('paymentMode',dfPay.mode||'UPI');
        fd.append('paymentUpiId',dfPay.upiId||'');
        fd.append('paymentUtrRef',dfPay.utrRef||'');
        fd.append('paymentBankName',dfPay.bankName||'');
        fd.append('paymentAccountHolder',dfPay.accountHolder||'');
        fd.append('paymentAccountNumber',dfPay.accountNumber||'');
        fd.append('paymentIfscCode',dfPay.ifscCode||'');
        fd.append('paymentDate',dfPay.paidAt||'');
        fd.append('paymentPaidToAccount',dfPay.paidToAccount||'');
        fd.append('paymentPaidToAccountLabel',dfPay.paidToAccountLabel||'');
        fd.append('paymentNote',dfPay.note||'');
        if(dfPay.paymentScreenshot instanceof File) fd.append('paymentScreenshot',dfPay.paymentScreenshot);
      }
      if(docFile) fd.append('file',docFile);
      await docsApi.create(fd);
      toast.success(`${tab === 'Marksheet' ? 'Marksheet' : 'Document'} request submitted`); setAddOpen(false);
      setDf({...EMPTY_DF}); setDfPay({...EMPTY_PF});
      setDocFile(null); if(fileRef.current) fileRef.current.value='';
      load();
    } catch(e){toast.error(e.message);} finally{setSaving(false);}
  }

  async function addDocPay(){
    if(!pf.amount||Number(pf.amount)<=0) return toast.error('Enter valid amount');
    if(!pf.mode) return toast.error('Select payment mode');
    if(!pf.utrRef.trim()) return toast.error('UTR number is required');
    if(pf.mode==='Bank Transfer' && !pf.bankName.trim()) return toast.error('Bank name is required');
    if(pf.mode==='Bank Transfer' && !pf.accountHolder.trim()) return toast.error('Account holder name is required');
    if(!pf.paymentScreenshot) return toast.error('Payment screenshot is required');
    setSaving(true);
    try{
      const fd = new FormData();
      fd.append('amount', String(Number(pf.amount)));
      fd.append('mode', pf.mode||'');
      fd.append('upiId', pf.upiId||'');
      fd.append('utrRef', pf.utrRef||'');
      fd.append('bankName', pf.bankName||'');
      fd.append('accountHolder', pf.accountHolder||'');
      fd.append('accountNumber', pf.accountNumber||'');
      fd.append('ifscCode', pf.ifscCode||'');
      fd.append('note', pf.note||'');
      fd.append('paidAt', pf.paidAt||'');
      fd.append('paidToAccount', pf.paidToAccount||'');
      fd.append('paidToAccountLabel', pf.paidToAccountLabel||'');
      if(isCounselorSwitch) fd.append('actingAsCenter','true');
      if(pf.paymentScreenshot instanceof File) fd.append('paymentScreenshot', pf.paymentScreenshot);
      const BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
      const token = localStorage.getItem('crm_token');
      const res = await fetch(`${BASE}/documents/${payDoc._id}/payments`, {
        method:'POST', headers:{ Authorization:`Bearer ${token}` }, body:fd
      });
      if(!res.ok){ const e=await res.json(); throw new Error(e.message||'Failed'); }
      toast.success('Payment recorded'); setPayDoc(null); load();
    } catch(e){toast.error(e.message);} finally{setSaving(false);}
  }

  async function updateDocPay(){
    if(!editPay) return;
    setSaving(true);
    try{
      await docsApi.updatePayment(editPay.docId, editPay.payment._id, {
  mode: editPay.payment.mode,
  upiId: editPay.payment.upiId,
  utrRef: editPay.payment.utrRef,
  bankName: editPay.payment.bankName,
  accountHolder: editPay.payment.accountHolder,
  accountNumber: editPay.payment.accountNumber,
  ifscCode: editPay.payment.ifscCode,
  note: editPay.payment.note,
  paidAt: editPay.payment.paidAt,

  // IMPORTANT
  paidToAccount: editPay.payment.paidToAccount,
  paidToAccountLabel: editPay.payment.paidToAccountLabel,
  actingAsCenter: isCounselorSwitch,
});
      toast.success('Payment updated'); setEditPay(null); load();
    } catch(e){toast.error(e.message);} finally{setSaving(false);}
  }

  function canEditDocRequest(doc) {
    return !isCancelled && !admissionOnly && ['Requested', 'Changes_Requested', 'Forwarded', 'Fee_Pending', 'Fee_Approved', 'Sent_To_University', 'University_Dispatched', 'Dispatch_Received'].includes(doc.status) && !doc.scannedUrl;
  }

  function openEditDoc(doc) {
    const section = requestSection(doc);
    const known = requestOptions(section).includes(doc.name);
    setEditDoc(doc);
    setEditDf({ section, pick: known ? doc.name : OTHER_NAME, customName: known ? '' : (doc.name || ''),
      chargeFee: doc.chargeFee || '', note: doc.note || '', requestType: doc.requestType || 'Soft Copy' });
    setEditDocFile(null);
    if (editDocFileRef.current) editDocFileRef.current.value = '';
  }

  async function saveDocEdit(){
    if(!editDoc) return;
    const name = requestNameOf(editDf);
    if(!name) return toast.error(editDf.pick === OTHER_NAME ? 'Type the document name' : 'Choose a document');
    setSaving(true);
    try{
      const fd = new FormData();
      fd.append('name', name);
      fd.append('section', editDf.section);   // stays in the tab it is shown in, even if the name changes
      fd.append('chargeFee', editDf.chargeFee || 0);
      fd.append('note', editDf.note || '');
      fd.append('requestType', editDf.requestType || 'Soft Copy');
      if(editDocFile) fd.append('file', editDocFile);
      if(isCounselorSwitch) fd.append('actingAsCenter','true');
      await docsApi.update(editDoc._id, fd);
      toast.success('Document request updated');
      setEditDoc(null); setEditDocFile(null);
      if (editDocFileRef.current) editDocFileRef.current.value = '';
      load();
    } catch(e){toast.error(e.message);} finally{setSaving(false);}
  }

  async function requestDispatch(docId){
    try{
      const res = await docsApi.requestDispatch(docId, { actingAsCenter: isCounselorSwitch });
      toast.success(res?.status === 'Payment_Verified' ? 'Dispatch requested — it is with Dispatch to courier to you.' : 'Dispatch requested! Counselor has been notified.');
      load();
    } catch(e){toast.error(e.message);}
  }

  // Need correction: what is wrong goes to the counselor, then the accountant and the university; the corrected copy comes back by courier
  async function askCorrection(){
    if(!fixDoc) return;
    if(!fixNote.trim()) return toast.error('Write what needs to be corrected');
    setSaving(true);
    try{
      await docsApi.centreCorrection(fixDoc._id, { note: fixNote.trim(), actingAsCenter: isCounselorSwitch });
      toast.success('Sent for correction — your counselor has it. The corrected copy will be couriered to you.');
      setFixDoc(null); setFixNote(''); load();
    } catch(e){toast.error(e.message);} finally{setSaving(false);}
  }

 async function handleConfirmDelivery(docId) {
  try {
    const result = await docsApi.confirmDelivery(docId, { actingAsCenter: isCounselorSwitch });
    console.log('Confirm delivery response:', result);
    toast.success('Courier receipt confirmed! Counselor has been notified.');
    load();
  } catch(e) { 
    console.error('Confirm delivery error:', e);
    toast.error(e.message); 
  }
}

  if(loading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-300"/></div>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Document requests" className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
          {shownTabs.map(t => {
            const { icon: Icon } = t;
            const active = tab === t.key;
            return (
              <button key={t.key} type="button" role="tab" aria-selected={active} onClick={()=>setTab(t.key)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-indigo-600' : ''}`}/>{t.label}
                <span className={`min-w-[1.25rem] rounded-full px-1.5 text-center text-[10px] leading-4 tabular-nums ${active ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-200 text-slate-600'}`}>{counts[t.key]}</span>
              </button>
            );
          })}
        </div>
        {isEnrolled && !isCancelled && tab === 'Marksheet' && !canRequestMarksheet && (
          <span className="text-xs text-slate-500">Marksheets are requested by the counselor</span>
        )}
        {isEnrolled && !isCancelled && tab === 'Other' && fee && !feeDone && (
          <span className="text-xs font-medium text-amber-700">Opens once the course fee is fully paid</span>
        )}
        {isEnrolled && !isCancelled && (tab !== 'Marksheet' || canRequestMarksheet) && (tab !== 'Other' || feeDone) &&(
          <Button size="sm" onClick={openAdd} className="bg-indigo-600 hover:bg-indigo-700 h-8 text-xs">
            <Plus className="h-3.5 w-3.5 mr-1.5"/>{tab === 'Marksheet' ? 'Request Marksheet' : 'Request Document'}
          </Button>
        )}
      </div>
      {isCancelled &&(
        <div className="flex items-center gap-2.5 text-sm text-slate-600 bg-slate-100 border border-slate-300 rounded-xl px-4 py-3">
          <span className="text-base">🚫</span>
          This application is cancelled. Document requests are not allowed.
        </div>
      )}
      {!isCancelled && !isEnrolled&&(
        <div className="flex items-center gap-2.5 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <AlertTriangle className="h-4 w-4 flex-shrink-0"/>
          Document requests available after enrollment.
        </div>
      )}
      {!isCancelled && isEnrolled && tab === 'Other' && fee && !feeDone && (
        <div className="flex items-center gap-2.5 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <AlertTriangle className="h-4 w-4 flex-shrink-0"/>
          {fee.net > 0
            ? <>Other documents can be requested once the course fee is fully paid — <b>{fmt(feeDue)}</b> is still due. Payments waiting for verification count once verified.</>
            : <>Other documents can be requested once the course fee is set and fully paid.</>}
        </div>
      )}

      {tabDocs.length===0?(
        <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded-xl">
          <div className="h-12 w-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3">
            <activeTab.icon className="h-6 w-6 text-slate-400"/>
          </div>
          <p className="text-sm font-medium text-slate-600">No {activeTab.noun} requests yet</p>
          <p className="text-xs text-slate-400 mt-1">{tab === 'Marksheet' ? 'Marksheets' : 'Documents'} requested here will be tracked through the system</p>
        </div>
      )
      :tabDocs.map(d=>(
        <div key={d._id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm hover:shadow transition-shadow">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="font-semibold text-sm text-slate-800">{d.name}</span>
                {d.chargeFee > 0 && d.totalPaid >= d.chargeFee
                  ? <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">✓ Paid</span>
                  : d.status === 'Center_Notified' && d.chargeFee > 0
                    ? <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-300 font-medium">⚡ Pay Required</span>
                    : <SBadge status={d.status} map={DOC_STATUS}/>
                }
              </div>
              <div className="mb-1">
                <span className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${d.requestType === 'Hard Copy' ? 'bg-orange-50 text-orange-700 border-orange-200' : 'bg-sky-50 text-sky-700 border-sky-200'}`}>
                  {d.requestType || 'Soft Copy'}
                </span>
              </div>
              {d.note&&<p className="text-xs text-slate-400 italic mb-1.5">{d.note}</p>}
              {(() => {
                if (!['Requested','Changes_Requested','Forwarded','Fee_Approved','Center_Notified'].includes(d.status)) return null;
                if (!d.chargeFee || d.chargeFee <= 0) return null;
                if (d.totalPaid >= d.chargeFee) return null;
                const created = d.createdAt ? new Date(d.createdAt) : null;
                if (!created) return null;
                const exp = new Date(created);
                exp.setDate(exp.getDate() + 25);
                const daysLeft = Math.ceil((exp - new Date()) / (1000 * 60 * 60 * 24));
                if (daysLeft < 0) return null;
                return (
                  <div className={`mb-1.5 flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-lg w-fit border ${
                    daysLeft <= 5
                      ? 'bg-red-50 border-red-200 text-red-600'
                      : 'bg-amber-50 border-amber-200 text-amber-700'
                  }`}>
                    <span>⏳</span>
                    <span>Please complete payment before {fmtDt(exp)}, request will expire in {daysLeft} day{daysLeft !== 1 ? 's' : ''}</span>
                  </div>
                );
              })()}
              <div className="flex flex-wrap gap-2 mb-1">
                {d.fileUrl&&<a href={`${MEDIA}${d.fileUrl}`} target="_blank" rel="noreferrer" className="text-xs text-indigo-600 hover:text-indigo-800 flex items-center gap-1 font-medium"><Download className="h-3 w-3"/>View file</a>}
                {/* the counselor sends the scanned copy outside the CRM — the centre sees only "Sent", never the file */}
                {(d.scanSentAt || ((d.hasScan || d.scannedUrl) && ['Center_Notified','Payment_Submitted','Payment_Verified','Dispatched','Delivered'].includes(d.status))) && (
                  <span className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5 flex items-center gap-1 font-medium"
                    title={d.scanSentAt ? fmtDt(d.scanSentAt) : undefined}>
                    <CheckCircle2 className="h-3 w-3"/>Sent
                  </span>
                )}
              </div>
              {['Dispatched','Delivered'].includes(d.status) && (d.centerCourierInfo?.trackingNo || d.courierInfo?.trackingNo) && (
  <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 flex items-center gap-2 w-fit mt-1">
    {(() => {
      const ci = d.centerCourierInfo?.trackingNo ? d.centerCourierInfo : d.courierInfo;
      return <><span>🚚</span><span className="font-medium">{ci.company}</span> · <span className="font-mono">{ci.trackingNo}</span> · {fmtDt(ci.dispatchDate)}</>;
    })()}
  </div>
)}
              {d.centreCorrectionOpen && (
                <div className="mt-1.5 w-fit max-w-full rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs text-orange-900">
                  <span className="font-semibold">Correction requested</span>{d.centreCorrectionAt ? ` ${fmtDt(d.centreCorrectionAt)}` : ''}: {d.centreCorrectionNote}
                  {CORRECTION_WHERE[d.status] && <span className="text-orange-700"> · now {CORRECTION_WHERE[d.status]}</span>}
                </div>
              )}
              {(d.chargeFee>0||d.totalPaid>0)&&(
                <div className="flex gap-4 text-xs mt-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 w-fit">
                  {d.chargeFee>0&&<span className="text-slate-500">Charge: <span className="font-bold text-slate-700">{fmt(d.chargeFee)}</span></span>}
                  {d.totalPaid>0&&<span className="text-emerald-600">Paid: <span className="font-bold">{fmt(d.totalPaid)}</span></span>}
                  {d.chargeFee>0&&d.totalPaid<d.chargeFee&&<span className="text-amber-600">Due: <span className="font-bold">{fmt(d.chargeFee-d.totalPaid)}</span></span>}
                  {d.chargeFee>0&&d.totalPaid>=d.chargeFee&&<span className="text-emerald-600 font-semibold">Fully Paid ✓</span>}
                </div>
              )}
              {d.payments?.length>0&&(
                <div className="mt-3 space-y-1.5">
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Payments</p>
                  {d.payments?.map(p => (
  <div
    key={p._id}
    className="flex items-start justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3"
  >
    <div className="flex-1">
      <div className="flex items-center gap-3 flex-wrap">
        <span className="font-bold text-emerald-600 text-base">
          {fmt(p.amount)}
        </span>

        {p.paidAt && (
          <span className="text-xs text-slate-400 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
            {fmtDt(p.paidAt)}
          </span>
        )}

        {['pending_counselor', 'pending_accountant'].includes(p.verificationStatus) && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-200 font-medium">
            Verification Pending
          </span>
        )}

        {p.verificationStatus === 'verified' && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 font-medium">
            Verified
          </span>
        )}

        {p.verificationStatus === 'rejected' && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-600 border border-red-200 font-medium">
            ✗ Rejected
          </span>
        )}
      </div>

      {/* PAYMENT DETAILS */}
      <PaymentDetail tx={p} accMap={accMap} />
    </div>

    {p.verificationStatus !== 'verified' && !admissionOnly && (
      <button
        onClick={() =>
          setEditPay({
            docId: d._id,
            payment: {
              ...p,
              paidAt: p.paidAt
                ? new Date(p.paidAt).toISOString().split('T')[0]
                : '',
            },
          })
        }
        className="text-slate-300 hover:text-indigo-500 transition-colors p-1"
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
    )}
  </div>
))}
                </div>
              )}
            </div>
            <div className="flex flex-col gap-2 flex-shrink-0">
              {canEditDocRequest(d) && (
                <Button size="sm" variant="outline" onClick={()=>openEditDoc(d)} className="text-xs h-8 border-slate-200">
                  <Pencil className="h-3.5 w-3.5 mr-1"/>Edit
                </Button>
              )}
              {!admissionOnly && d.chargeFee > 0 && d.totalPaid < d.chargeFee && (
                <Button size="sm" onClick={()=>{setPayDoc(d);setPf({...EMPTY_PF});}} className="bg-amber-500 hover:bg-amber-600 text-white text-xs h-8">
                  <CreditCard className="h-3.5 w-3.5 mr-1"/>Pay {fmt(d.chargeFee - d.totalPaid)}
                </Button>
              )}
              {!admissionOnly && d.status === 'Center_Notified' && (d.chargeFee <= 0 || d.totalPaid >= d.chargeFee) && (
                <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-xs h-8" title="Get the document couriered — it goes to Dispatch" onClick={()=>requestDispatch(d._id)}>
                  <Send className="h-3.5 w-3.5 mr-1"/>Request Dispatch
                </Button>
              )}
              {!admissionOnly && d.status === 'Dispatched' && (
  <Button size="sm" className="bg-amber-500 hover:bg-amber-600 text-xs h-8" onClick={()=>handleConfirmDelivery(d._id)}>
    <CheckCircle2 className="h-3.5 w-3.5 mr-1"/>Confirm Receipt
  </Button>
)}
{d.status === 'Delivered' && (
  <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full flex items-center gap-1">
    <CheckCircle2 className="h-3 w-3"/>Received
  </span>
)}
              {/* the couriered document has a mistake: it goes back for correction (counselor -> accountant -> university) */}
              {!admissionOnly && ['Dispatched','Delivered'].includes(d.status) && (
                <Button size="sm" variant="outline" className="h-8 border-orange-300 text-xs text-orange-700 hover:bg-orange-50"
                  onClick={()=>{setFixDoc(d);setFixNote('');}}>
                  <Pencil className="h-3.5 w-3.5 mr-1"/>Need correction
                </Button>
              )}
            </div>
          </div>
        </div>
      ))}

      {/* Need correction */}
      <Dialog open={!!fixDoc} onOpenChange={v=>{ if(!v && !saving){ setFixDoc(null); setFixNote(''); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="text-slate-800">Need correction — {fixDoc?.name}</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <p className="text-xs text-slate-500">Write what is wrong in the document. It goes to your counselor, then the accountant and the university; the corrected copy is couriered to you.</p>
            <Label className="text-xs font-semibold text-slate-600">What needs to be corrected *</Label>
            <Textarea rows={4} maxLength={500} autoFocus value={fixNote} onChange={e=>setFixNote(e.target.value)}
              placeholder="e.g. Father's name is spelt wrong — it should be …" className="border-slate-200 resize-none"/>
            <div className="text-right text-[11px] text-slate-400">{fixNote.length}/500</div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={()=>{setFixDoc(null);setFixNote('');}}>Cancel</Button>
            <Button disabled={saving || !fixNote.trim()} onClick={askCorrection} className="bg-orange-600 hover:bg-orange-700">
              {saving ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin"/> : <Send className="h-4 w-4 mr-1.5"/>}Send for correction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Doc Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className={`${tab === 'Other' && !together ? 'max-w-2xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto`}>
          <DialogHeader><DialogTitle className="text-slate-800">{tab === 'Marksheet' ? 'Request Marksheet' : 'Request Documents'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {tab === 'Marksheet' ? (
              <DocNamesPicker section="Marksheet" selected={df.names} onChange={names=>setDf(p=>({...p,names}))}
                taken={new Map(tabDocs.filter(d => !REQUEST_DONE.includes(d.status)).map(d => [docKeyOf(d.name), 'requested']))}/>
            ) : (
              <DocNamesPicker section="Other" selected={df.names} onChange={names=>setDf(p=>({...p,names}))}
                taken={new Map(tabDocs.filter(d => !REQUEST_DONE.includes(d.status)).map(d => [docKeyOf(d.name), 'requested']))}/>
            )}
            <div className="grid grid-cols-1 gap-3">
              <div>
                <Label className="text-xs font-semibold text-slate-600">Request Type *</Label>
                <Select value={df.requestType} onValueChange={v=>setDf(p=>({...p,requestType:v}))}>
                  <SelectTrigger className="mt-1 border-slate-200 h-10"><SelectValue placeholder="Choose request type"/></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Soft Copy">Soft Copy</SelectItem>
                    <SelectItem value="Hard Copy">Hard Copy</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {tab === 'Other' && df.names.length > 0 && (
              <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                <p className="text-xs font-semibold text-slate-600">Charge of each document (₹) *</p>
                {df.names.map(n => (
                  <div key={n} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-slate-800" title={n}>{n}</span>
                    <Input type="number" min="0" value={otherCharges[n] ?? ''} placeholder="0" aria-label={`Charge for ${n}`}
                      className="h-9 w-32 border-slate-200 text-right" onChange={e=>{ const v=e.target.value; setOtherCharges(p=>({...p,[n]:v})); }}/>
                  </div>
                ))}
                <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-sm font-semibold text-slate-800">
                  <span>Total{df.names.length > 1 ? ` (${df.names.length} documents)` : ''}</span><span className="tabular-nums">{fmt(otherTotal)}</span>
                </div>
              </div>
            )}
            {paymentRequired && df.names.length > 0 && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-3">
                <div className="flex items-start gap-2">
                  <CreditCard className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600"/>
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Payment *</p>
                    <p className="text-xs text-slate-500">Other documents are requested together with their full payment. Fill the payment details and attach the screenshot.</p>
                  </div>
                </div>
                {df.names.length > 1 && (
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 text-xs shadow-sm" role="radiogroup" aria-label="How it was paid">
                    {[[true, 'Pay together — one payment'], [false, 'Pay separately']].map(([v, label]) => (
                      <button key={label} type="button" role="radio" aria-checked={payTogether === v} onClick={()=>setPayTogether(v)}
                        className={`rounded-md px-3 py-1.5 font-medium transition-colors ${payTogether === v ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {together ? (
                  <>
                    <div>
                      <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Amount Paid (₹) — {df.names.length > 1 ? 'total of the charges' : 'full charge'}</Label>
                      <Input type="number" value={otherTotal || ''} readOnly tabIndex={-1} placeholder="Enter the charges above" className="mt-1 h-10 border-slate-200 bg-slate-50 text-slate-700"/>
                      {df.names.length > 1 && (
                        <p className="mt-1 text-xs text-slate-500">
                          Split automatically by charge, the same UTR on each: {df.names.map(n => `${n} ${fmt(chargeOf(n))}`).join(' · ')}
                        </p>
                      )}
                    </div>
                    <PaymentFields form={dfPay} setForm={setDfPay} showAmount={false} showDate={true}/>
                  </>
                ) : df.names.map((n, i) => (
                  <div key={n} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-800">
                      <span className="min-w-0 truncate">{i + 1}. {n}</span><span className="tabular-nums text-emerald-700">{fmt(chargeOf(n))}</span>
                    </div>
                    <PaymentFields form={sepFormOf(n)} showAmount={false} showDate={true}
                      setForm={u => setSepPay(prev => ({ ...prev, [n]: typeof u === 'function' ? u(prev[n] || {...EMPTY_PF}) : u }))}/>
                  </div>
                ))}
              </div>
            )}
            {/* <div><Label className="text-xs font-semibold text-slate-600">Note</Label><Input value={df.note} onChange={e=>setDf(p=>({...p,note:e.target.value}))} className="mt-1 border-slate-200 h-10"/></div> */}
            {/* <div><Label className="text-xs font-semibold text-slate-600">Upload File (optional)</Label><input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={e=>setDocFile(e.target.files[0])} className="block w-full text-sm mt-1 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:bg-slate-100 file:text-slate-600 file:font-medium"/></div> */}
            {/* <div className="border-t border-slate-200 pt-3">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Payment Details (optional)</p>
              <div className="space-y-2">
                <div><Label className="text-xs font-semibold text-slate-600">Amount Paid (₹)</Label><Input type="number" value={df.payAmount} onChange={e=>setDf(p=>({...p,payAmount:e.target.value}))} placeholder="Leave blank if not paid yet" className="mt-1 border-slate-200 h-10"/></div>
                {df.payAmount&&Number(df.payAmount)>0&&(
                  <PaymentFields form={dfPay} setForm={setDfPay} showAmount={false} showDate={true}/>
                )}
              </div>
            </div> */}
          </div>
          <DialogFooter><Button variant="outline" onClick={()=>setAddOpen(false)} className="border-slate-200">Cancel</Button><Button onClick={addDoc} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700">{saving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}{paymentRequired ? (df.names.length > 1 ? `Submit ${df.names.length} Requests with Payment` : 'Submit Request with Payment') : tab === 'Marksheet' && df.names.length > 1 ? `Submit ${df.names.length} Requests` : 'Submit Request'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editDoc} onOpenChange={()=>setEditDoc(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle className="text-slate-800">Edit Document Request</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <DocNameField section={editDf.section} value={editDf} onChange={patch=>setEditDf(p=>({...p,...patch}))}/>
            <div>
              <Label className="text-xs font-semibold text-slate-600">Request Type *</Label>
              <Select value={editDf.requestType} onValueChange={v=>setEditDf(p=>({...p,requestType:v}))}>
                <SelectTrigger className="mt-1 border-slate-200 h-10"><SelectValue placeholder="Choose request type"/></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Soft Copy">Soft Copy</SelectItem>
                  <SelectItem value="Hard Copy">Hard Copy</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {editDf.section !== 'Marksheet' && <div><Label className="text-xs font-semibold text-slate-600">Charge (₹)</Label><Input type="number" value={editDf.chargeFee} onChange={e=>setEditDf(p=>({...p,chargeFee:e.target.value}))} className="mt-1 border-slate-200 h-10"/></div>}
            <div><Label className="text-xs font-semibold text-slate-600">Note</Label><Input value={editDf.note} onChange={e=>setEditDf(p=>({...p,note:e.target.value}))} className="mt-1 border-slate-200 h-10"/></div>
            <div>
              <Label className="text-xs font-semibold text-slate-600">Replace File</Label>
              <input ref={editDocFileRef} type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={e=>setEditDocFile(e.target.files[0] || null)} className="block w-full text-sm mt-1 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:bg-slate-100 file:text-slate-600 file:font-medium"/>
            </div>
            <p className="text-xs text-slate-500">Editing is available until the scanned copy is uploaded.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={()=>setEditDoc(null)} className="border-slate-200">Cancel</Button>
            <Button onClick={saveDocEdit} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700">{saving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!payDoc} onOpenChange={()=>setPayDoc(null)}>
  <DialogContent className="max-w-md flex flex-col max-h-[90vh]">
    <DialogHeader><DialogTitle className="text-slate-800">Pay for: {payDoc?.name}</DialogTitle></DialogHeader>
    <div className="overflow-y-auto flex-1 pr-2 pl-2">
      {payDoc&&<div className="flex gap-4 text-sm mb-3 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5"><span className="text-slate-600">Charge: <span className="font-bold text-slate-800">{fmt(payDoc.chargeFee)}</span></span><span className="text-emerald-600">Paid: <span className="font-bold">{fmt(payDoc.totalPaid)}</span></span><span className="text-amber-600">Due: <span className="font-bold">{fmt(payDoc.chargeFee-payDoc.totalPaid)}</span></span></div>}
      <PaymentFields form={pf} setForm={setPf} showAmount={true} showDate={false}/>
      {/* Payment Screenshot */}
      <div className="mt-3">
        <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Payment Screenshot *</Label>
        <input
          type="file"
          accept="image/*,.pdf"
          onChange={e => setPf(p => ({ ...p, paymentScreenshot: e.target.files[0] || null }))}
          className="block w-full text-sm mt-1 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:bg-indigo-50 file:text-indigo-600 file:font-medium hover:file:bg-indigo-100 cursor-pointer"
        />
        {pf.paymentScreenshot && (
          <p className="text-xs text-emerald-600 mt-1 flex items-center gap-1">
            ✓ {pf.paymentScreenshot.name}
          </p>
        )}
      </div>
    </div>
          <DialogFooter><Button variant="outline" onClick={()=>setPayDoc(null)} className="border-slate-200">Cancel</Button><Button onClick={addDocPay} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700">{saving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Submit Payment</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editPay} onOpenChange={()=>setEditPay(null)}>
  <DialogContent className="max-w-md">
    <DialogHeader>
      <DialogTitle className="text-slate-800">
        Update Payment
      </DialogTitle>
    </DialogHeader>

    {editPay && (
      <div>
        <PaymentFields
          form={editPay.payment}
          setForm={(cb) =>
            setEditPay((prev) => ({
              ...prev,
              payment:
                typeof cb === 'function'
                  ? cb(prev.payment)
                  : cb,
            }))
          }
          showAmount={false}
          showDate={true}
        />
      </div>
    )}

    <DialogFooter>
      <Button
        variant="outline"
        onClick={() => setEditPay(null)}
        className="border-slate-200"
      >
        Cancel
      </Button>

      <Button
        onClick={updateDocPay}
        disabled={saving}
        className="bg-indigo-600 hover:bg-indigo-700"
      >
        {saving && (
          <Loader2 className="h-4 w-4 mr-1 animate-spin" />
        )}
        Update
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
    </div>
  );
}

// ── PAYMENTS SECTION ─────────────────────────────────────────
function PaymentsSection({ studentId }) {
  const [data,setData]=useState(null); const [docs,setDocs]=useState([]); const [loading,setLoading]=useState(true);
  const [accMap,setAccMap]=useState({});
  useEffect(()=>{
   (async()=>{ try{setLoading(true); const [p,d,accs]=await Promise.all([paymentsApi.get(studentId, { checkDuplicates: true }),docsApi.list({studentId}),paymentAccountsApi.list().catch(()=>[])]); setData(p);setDocs(d); const m={}; accs.forEach(a=>{m[String(a._id)]=a;}); setAccMap(m);} finally{setLoading(false);} })();
  },[studentId]);

  if(loading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-300"/></div>;

  const all=[];
  data?.transactions?.forEach(t=>all.push({...t,source:'Fee'}));
  docs.forEach(d=>d.payments?.forEach(p=>all.push({...p,source:`Doc: ${d.name}`})));
  all.sort((a,b)=>new Date(b.paidAt||b.createdAt)-new Date(a.paidAt||a.createdAt));
  const total=all.reduce((s,p)=>s+(p.amount||0),0);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
        <div>
          <p className="text-xs font-bold text-emerald-600 uppercase tracking-wider">Total Payments</p>
          <p className="text-xs text-slate-400 mt-0.5">{all.length} transaction{all.length!==1?'s':''}</p>
        </div>
        <span className="text-2xl font-bold text-emerald-700">{fmt(total)}</span>
      </div>
      {all.length===0?(
        <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded-xl">
          <div className="h-12 w-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3">
            <CreditCard className="h-6 w-6 text-slate-400"/>
          </div>
          <p className="text-sm font-medium text-slate-600">No payments yet</p>
        </div>
      )
      :all.map((p,i)=>(
        <div key={p._id||i} className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-sm hover:shadow transition-shadow">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-bold text-emerald-600 text-base">{fmt(p.amount)}</span>
              <span className="text-xs bg-indigo-50 text-indigo-600 border border-indigo-200 px-2 py-0.5 rounded-full font-medium">{p.source}</span>
            </div>
            <span className="text-xs text-slate-400 whitespace-nowrap bg-slate-50 border border-slate-200 px-2 py-1 rounded-lg">{fmtDt(p.paidAt||p.createdAt)}</span>
          </div>
          <PaymentDetail tx={p} accMap={accMap}/>
        </div>
      ))}
    </div>
  );
}

// ── STUDENT DETAIL ───────────────────────────────────────────
function StudentDetail({ student, onBack, onRefresh, onStudentUpdated }) {
  const { user, switchedCenter } = useAuth();
  const isCounselorSwitch = !!(CENTRE_SWITCH_ROLES.includes(user?.role) && switchedCenter?._id);
  const admissionOnly = user?.role === 'AdmissionMarker';   // admission, fee, payment and submit only
  const [s,setS]         = useState(student);
  const [shownStudent,setShownStudent] = useState(student);
  if (student !== shownStudent) { setShownStudent(student); setS(student); }
  // Marksheets / Other Documents the counsellor chose to show to this centre. Each tab exists only while it has something shown.
  const [shownDocs,setShownDocs] = useState({ Marksheet:[], Other:[] });
  useEffect(()=>{
    if (user?.role!=='Center' && !isCounselorSwitch) return;       // a counsellor switched into the centre sees exactly what the centre sees
    if (user?.role==='AdmissionMarker') return;                     // marksheets / other documents are not part of admission work
    let off=false;
    Promise.all([studentsApi.addedDocs.list(student._id,'Marksheet',true),studentsApi.addedDocs.list(student._id,'Other',true)])
      .then(([m,o])=>{ if(!off) setShownDocs({ Marksheet:m, Other:o }); }).catch(()=>{});
    return ()=>{ off=true; };
  },[student._id,user?.role,isCounselorSwitch]);
  const [editOpen,setEditOpen] = useState(false);
  const [editTab,setEditTab]   = useState('details');
  const [form,setForm]   = useState({});
  const [saving,setSaving] = useState(false);
  const [submitOpen,setSubmitOpen] = useState(false);
  const [leaveAsk,setLeaveAsk] = useState(false);   // "submit before going back?" for a Draft admission
  const [draftPayments,setDraftPayments] = useState([]);   // payments recorded on it, shown in that question

  const [feeData,setFeeData] = useState(null);
  const [feeSaving,setFeeSaving] = useState(false);
  const [feeForm,setFeeForm] = useState({totalFee:'',discount:'',notes:''});
  const [feeInstallments,setFeeInstallments] = useState([blankInstallment(1)]);

  const [editDocs,setEditDocs] = useState([{ name: SUBMISSION_DOC_NAME, fileUrl: '', file: null }]);
  const [docsSaving,setDocsSaving] = useState(false);
  const [universities, setUniversities] = useState([]);
  useEffect(() => {
    const centerId = student?.center?._id || student?.center;
    if (centerId) {
      centersApi.getOne(centerId)
        .then(center => {
          const allowed = center?.allowedUniversities || [];
          const keepId = student?.university?._id || student?.university;
          if (allowed.length > 0) setUniversities(activeUniversities(allowed, keepId));
          else universitiesApi.getAll().then(list => setUniversities(activeUniversities(list, keepId))).catch(()=>{});
        })
        .catch(() => { universitiesApi.getAll().then(list => setUniversities(activeUniversities(list, student?.university?._id || student?.university))).catch(()=>{}); });
    } else {
      universitiesApi.getAll().then(list => setUniversities(activeUniversities(list, student?.university?._id || student?.university))).catch(()=>{});
    }
  }, [student?.center]);

  function startEdit(tab='details'){
    setForm({name:s.name,phone:s.phone||'',email:s.email||'',fatherName:s.fatherName||'',
      motherName:s.motherName||'',courseName:s.courseName||'',courseYear:s.courseYear||'',
      address:s.address||'',gender:s.gender||'',dob:s.dob?s.dob.split('T')[0]:'',
      aadharNumber:s.aadharNumber||'',age:s.age||'',
      tenth_percent:s.tenth_percent||'',tenth_year:s.tenth_year||'',tenth_board:s.tenth_board||'',
      twelfth_percent:s.twelfth_percent||'',twelfth_year:s.twelfth_year||'',twelfth_board:s.twelfth_board||'',
      universityId: s.university?._id || s.university || '',
    });
    paymentsApi.get(s._id).then(p=>{
      if(p) setFeeForm({totalFee:p.totalFee||'',discount:p.discount||'',notes:p.notes||''});
      setFeeInstallments((p?.installments||[]).length ? p.installments.map(i=>({installmentNumber:i.installmentNumber,paymentDate:i.paymentDate?String(i.paymentDate).split('T')[0]:'',amount:i.amount||'',reasonOrRequirement:i.reasonOrRequirement||''})) : [blankInstallment(1)]);
      setFeeData(p);
    }).catch(()=>{});
    const existing = s.submissionDocs || [];
    const savedPdf = existing.find(d => d.name === SUBMISSION_DOC_NAME) || existing.find(d => d.fileUrl?.toLowerCase?.().endsWith('.pdf')) || existing[0];
    setEditDocs([{ name: SUBMISSION_DOC_NAME, fileUrl: savedPdf?.fileUrl || '', file: null }]);
    setEditTab(tab);
    setEditOpen(true);
  }

  async function saveDetails(){
    setSaving(true);
    try{
      const u = await studentsApi.update(s._id, {...form, actingAsCenter: isCounselorSwitch});
      setS(u);
      toast.success('Details updated');
      onRefresh();
    }
    catch(e){toast.error(e.message);} finally{setSaving(false);}
  }

  async function saveFee(){
    if(!feeForm.totalFee) return toast.error('Total fee required');
    const err = validateInstallments(feeInstallments, Number(feeForm.totalFee || 0) - Number(feeForm.discount || 0));
    if(err) return toast.error(err);
    setFeeSaving(true);
    try{
      await paymentsApi.upsertFee(s._id,{totalFee:Number(feeForm.totalFee),discount:Number(feeForm.discount)||0,notes:feeForm.notes,installments:cleanInstallments(feeInstallments),actingAsCenter:isCounselorSwitch});
      toast.success('Fee updated');
    } catch(e){toast.error(e.message);} finally{setFeeSaving(false);}
  }

  async function saveDocs(){
    setDocsSaving(true);
    try{
      const doc = editDocs[0] || { name: SUBMISSION_DOC_NAME, fileUrl: '', file: null };
      const docErr = validateSubmissionPdf(doc.file);
      if (docErr) {
        toast.error(docErr);
        return;
      }
      const BASE=import.meta.env.VITE_API_URL||'http://localhost:5000/api';
      const token=localStorage.getItem('crm_token');
      const fd=new FormData();
      fd.append('submissionDocs',JSON.stringify(doc.file || doc.fileUrl ? [{name:SUBMISSION_DOC_NAME,fileUrl:doc.fileUrl||''}] : []));
      if(doc.file) fd.append('submissionFile_0',doc.file);
      fd.append('submissionDocCount', doc.file || doc.fileUrl ? '1' : '0');
      if (isCounselorSwitch) fd.append('actingAsCenter', 'true');
      const res=await fetch(`${BASE}/students/${s._id}`,{method:'PUT',headers:{Authorization:`Bearer ${token}`},body:fd});
      if(!res.ok){const e=await res.json().catch(()=>({}));throw new Error(e.error||'Failed');}
      const updated=await res.json();
      setS(updated);
      toast.success('Documents saved!');
      onRefresh();
    } catch(e){toast.error(e.message);} finally{setDocsSaving(false);}
  }

  async function submitApp(){
    const uniId = s.university?._id || s.university || form.universityId || '';
    if (!uniId) {
      toast.error('Please select a university in Edit → Details before submitting');
      setSubmitOpen(false);
      return;
    }
    setSaving(true);
    try{
      await studentsApi.submit(s._id, { universityId: uniId, actingAsCenter: isCounselorSwitch });
      // keep the new status when the page reloads the list (the student page is shown again from the parent's copy)
      const updated = {...s,applicationStatus:'Submitted',statusHistory:[...(s.statusHistory||[]),{status:'Submitted',at:new Date().toISOString()}]};
      setS(updated);
      onStudentUpdated?.(updated);
      toast.success('Application submitted to counselor!');
      setSubmitOpen(false); onRefresh();
    } catch(e){toast.error(e.message);} finally{setSaving(false);}
  }

  async function checkEnrollmentNumber(){
    const prev = s;
    const optimistic = {
      ...s,
      enrollmentNumberChecked: true,
      enrollmentNumberCheckedAt: new Date().toISOString(),
    };
    setS(optimistic);
    onStudentUpdated?.(optimistic);
    setSaving(true);
    try {
      const updated = await studentsApi.checkEnrollment(s._id, '', { actingAsCenter: isCounselorSwitch });
      setS(updated);
      onStudentUpdated?.(updated);
      toast.success('Enrollment number marked as checked');
      onRefresh();
    } catch(e) {
      setS(prev);
      onStudentUpdated?.(prev);
      toast.error(e.message);
    }
    finally { setSaving(false); }
  }

  const isCancelled = s.applicationStatus === 'Cancelled';
  const canEdit   = !s.coreLocked && !isCancelled;
  const canSubmit = !isCancelled && ['Draft','Changes_Requested'].includes(s.applicationStatus);
  // not submitted (a Draft, or changes requested and not sent again): ask before leaving, so a filled-in admission
  // (and its payment) is not left unsubmitted by mistake
  const goBack = () => {
    if (!canSubmit) return onBack();
    setDraftPayments([]);
    setLeaveAsk(true);
    paymentsApi.get(s._id).then(p => setDraftPayments((p?.transactions || []).filter(t => t.verificationStatus !== 'rejected'))).catch(() => {});
  };
  const st=APP_STATUS[s.applicationStatus]||{label:s.applicationStatus,color:'bg-slate-100 text-slate-600'};
  // submitted: shown at the top right where the Submit button was
  const lastSubmittedAt = [...(s.statusHistory||[])].reverse().find(h => h.status === 'Submitted')?.at;
  const showSubmitted = !canSubmit && !['Cancelled','Rejected','Accountant_Rejected','University_Rejected'].includes(s.applicationStatus)
    && (s.applicationStatus === 'Submitted' || !!lastSubmittedAt);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={goBack} className="text-slate-500 hover:text-slate-800 hover:bg-slate-100 -ml-2">
          <ArrowLeft className="h-4 w-4 mr-1"/>Back
        </Button>
        <div className="flex-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-xl font-bold text-slate-800">{s.name}</h2>
            {s.coreLocked&&<span className="text-xs text-slate-400 flex items-center gap-1">🔒 Core locked</span>}
            <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${st.color}`}>{st.label}</span>
            {s.enrollmentNumber&&(
              <span className="text-xs text-emerald-700 font-bold font-mono bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                {s.enrollmentNumber}
              </span>
            )}
            {s.enrollmentNumberChecked&&(
              <span className="text-xs text-emerald-700 font-semibold bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3"/>Enrollment Checked
              </span>
            )}
          </div>
          <div className="flex gap-4 text-xs text-slate-400 mt-0.5">
            {s.phone&&<span className="flex items-center gap-1"><Phone className="h-3 w-3"/>{s.phone}</span>}
            {s.email&&<span className="flex items-center gap-1"><Mail className="h-3 w-3"/>{s.email}</span>}
          </div>
        </div>
        <div className="flex gap-2">
          {canEdit&&<Button variant="outline" size="sm" onClick={()=>startEdit('details')} className="border-slate-200 text-slate-600 h-8 text-xs"><Edit2 className="h-3.5 w-3.5 mr-1.5"/>Edit</Button>}
          {showSubmitted&&(
            <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 ring-2 ring-emerald-100"
              title={s.applicationStatus==='Submitted' ? 'Submitted — waiting for the counselor' : 'This admission has been submitted'}>
              <CheckCircle2 className="h-3.5 w-3.5"/>Submitted{lastSubmittedAt ? ` · ${fmtDt(lastSubmittedAt)}` : ''}
            </span>
          )}
          {canSubmit&&<Button size="sm" onClick={()=>setSubmitOpen(true)} className="bg-indigo-600 hover:bg-indigo-700 h-8 text-xs"><Send className="h-3.5 w-3.5 mr-1.5"/>Submit</Button>}
          {!admissionOnly && s.applicationStatus === 'Enrolled' && s.enrollmentNumber && !s.enrollmentNumberChecked && (
            <Button size="sm" onClick={checkEnrollmentNumber} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700 h-8 text-xs">
              {saving ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin"/> : <CheckCircle2 className="h-3.5 w-3.5 mr-1.5"/>}
              Enrollment Checked
            </Button>
          )}
        </div>
      </div>

      {s.applicationStatus==='Changes_Requested'&&s.changesRequested&&(
        <div className="flex flex-col gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-800 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0 text-amber-500"/>
            <div><b className="font-semibold">Changes Requested:</b> {s.changesRequested}</div>
          </div>
          <Button size="sm" variant="outline" onClick={()=>startEdit('fee')} className="border-amber-300 bg-white text-amber-700 hover:bg-amber-100">
            <IndianRupee className="h-3.5 w-3.5 mr-1.5"/>Edit Fee & Installments
          </Button>
        </div>
      )}
      {s.applicationStatus==='Rejected'&&s.rejectionReason&&(
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700"><b className="font-semibold">Rejected:</b> {s.rejectionReason}</div>
      )}
      {s.applicationStatus==='University_Rejected'&&(
        <div className="bg-orange-50 border border-orange-200 rounded-xl px-4 py-3 text-sm text-orange-700">
          <b className="font-semibold">Rejected by University</b>{s.rejectionReason ? `: ${s.rejectionReason}` : ''}
        </div>
      )}
      {isCancelled && (
        <CancelledBanner
          student={s}
          onSettlementRequested={() => setS(p => ({ ...p, settlementRequested: true }))}
        />
      )}
      {s.applicationStatus==='Rejected' && s.amountSettled && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-sm text-emerald-700 flex items-center gap-2">
          <span className="text-lg">✅</span>
          <div>
            <b className="font-semibold">Amount Settled</b>
            <span className="text-xs text-emerald-600 ml-2">Refund/adjustment has been processed by accountant</span>
          </div>
        </div>
      )}

      {/* Student Info Card */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="bg-slate-50 px-4 py-2.5 flex items-center justify-between border-b border-slate-200">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <User className="h-3.5 w-3.5"/>Personal Information
          </p>
          {canEdit&&<button onClick={()=>startEdit('details')} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1"><Edit2 className="h-3 w-3"/>Edit</button>}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 divide-x divide-y border-t border-slate-100">
          {[
            ['Full Name',    s.name],
            ['Phone',        s.phone],
            ['Email',        s.email],
            ['Father Name',  s.fatherName],
            ['Mother Name',  s.motherName],
            ['Date of Birth',s.dob ? new Date(s.dob).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}) : null],
            ['Gender',       s.gender],
            ['Aadhaar',      s.aadharNumber],
            ['Address',      s.address],
          ].filter(([,v])=>v).map(([l,v])=>(
            <div key={l} className="px-4 py-3">
              <div className="text-xs text-slate-400 font-medium uppercase tracking-wider">{l}</div>
              <div className="text-sm font-semibold text-slate-800 mt-0.5 break-words">{v}</div>
            </div>
          ))}
        </div>

        <div className="bg-slate-50 px-4 py-2.5 border-t border-b border-slate-200">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <GraduationCap className="h-3.5 w-3.5"/>Academic & Course Details
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 divide-x divide-y border-t border-slate-100">
          {[
            ['Course',       s.courseName],
            ['Year / Batch', s.courseYear],
            ['University',   s.university?.name || s.universityName],
            ['10th %',       s.tenth_percent  ? `${s.tenth_percent}%`  : null],
            ['10th Year',    s.tenth_year     || null],
            ['10th Board',   s.tenth_board    || null],
            ['12th %',       s.twelfth_percent ? `${s.twelfth_percent}%` : null],
            ['12th Year',    s.twelfth_year   || null],
            ['12th Board',   s.twelfth_board  || null],
          ].filter(([,v])=>v).map(([l,v])=>(
            <div key={l} className="px-4 py-3">
              <div className="text-xs text-slate-400 font-medium uppercase tracking-wider">{l}</div>
              <div className="text-sm font-semibold text-slate-800 mt-0.5 break-words">{v}</div>
            </div>
          ))}
        </div>

        {s.enrollmentNumber&&(
          <div className="border-t border-slate-200 px-4 py-3 bg-emerald-50 flex items-center justify-between">
            <div>
              <div className="text-xs text-emerald-600 font-bold uppercase tracking-wider">Enrollment Number</div>
              <div className="text-lg font-mono font-bold text-emerald-700 mt-0.5">{s.enrollmentNumber}</div>
              {s.enrollmentNumberChecked && (
                <div className="text-xs text-emerald-700 font-semibold mt-1 flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3"/>Checked on center portal
                </div>
              )}
            </div>
            <CheckCircle2 className="h-8 w-8 text-emerald-300"/>
          </div>
        )}
      </div>

      {/* Submission docs */}
      {s.submissionDocs?.length>0&&(
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
              <Paperclip className="h-3.5 w-3.5"/>Submitted Documents ({s.submissionDocs.length})
            </p>
            {canEdit&&<button onClick={()=>startEdit('docs')} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1"><Edit2 className="h-3 w-3"/>Edit</button>}
          </div>
          <div className="p-4 flex flex-wrap gap-2">
            {s.submissionDocs.map((d,i)=>(
              <span key={i} className="text-xs flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-full px-3 py-1.5 font-medium text-slate-700">
                <Paperclip className="h-3 w-3 text-slate-400"/>
                {d.fileUrl
                  ?<a href={`${MEDIA}${d.fileUrl}`} target="_blank" rel="noreferrer" className="text-indigo-600 underline flex items-center gap-1"><Download className="h-3 w-3"/>{d.name}</a>
                  :<span>{d.name}</span>
                }
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <Tabs defaultValue="fees">
        <TabsList className="w-full bg-slate-100 p-1 rounded-xl h-auto">
          <TabsTrigger value="fees" className="flex-1 rounded-lg text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-sm py-2">
            <IndianRupee className="h-3.5 w-3.5 mr-1.5"/>Fees
          </TabsTrigger>
          <TabsTrigger value="docs" className="flex-1 rounded-lg text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-sm py-2">
            <FileText className="h-3.5 w-3.5 mr-1.5"/>Documents
          </TabsTrigger>
          <TabsTrigger value="payments" className="flex-1 rounded-lg text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-sm py-2">
            <CreditCard className="h-3.5 w-3.5 mr-1.5"/>Payments
          </TabsTrigger>
          {shownDocs.Marksheet.length>0&&(
            <TabsTrigger value="marksheets" className="flex-1 rounded-lg text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-sm py-2">
              <FileText className="h-3.5 w-3.5 mr-1.5"/>Marksheets
            </TabsTrigger>
          )}
          {shownDocs.Other.length>0&&(
            <TabsTrigger value="otherdocs" className="flex-1 rounded-lg text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-sm py-2">
              <FileText className="h-3.5 w-3.5 mr-1.5"/>Other Documents
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="marksheets" className="mt-4"><StudentDocsPanel studentId={s._id} category="Marksheet" api={studentsApi.addedDocs} canEdit={false} asCentre/></TabsContent>
        <TabsContent value="otherdocs" className="mt-4"><StudentDocsPanel studentId={s._id} category="Other" api={studentsApi.addedDocs} canEdit={false} asCentre/></TabsContent>
        <TabsContent value="fees" className="mt-4"><FeeSection studentId={s._id} appStatus={s.applicationStatus} student={s}/></TabsContent>
        <TabsContent value="docs" className="mt-4">
          {s.submissionDocs?.length>0&&(
            <div className="mb-4 bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  <Paperclip className="h-3.5 w-3.5"/>Submitted Documents ({s.submissionDocs.length})
                </p>
              </div>
              <div className="p-4 flex flex-wrap gap-2">
                {s.submissionDocs.map((d,i)=>(
                  <span key={i} className="text-xs flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full px-3 py-1.5 font-semibold">
                    <CheckCircle2 className="h-3 w-3"/>
                    {d.fileUrl
                      ? <a href={`${MEDIA}${d.fileUrl}`} target="_blank" rel="noreferrer" className="underline">{d.name}</a>
                      : <span>{d.name}</span>
                    }
                  </span>
                ))}
              </div>
            </div>
          )}
          {/* the Admission Marker sees and requests other documents only */}
          <DocsSection studentId={s._id} isEnrolled={s.applicationStatus==='Enrolled'} isCancelled={isCancelled}/>
        </TabsContent>
        <TabsContent value="payments" className="mt-4"><PaymentsSection studentId={s._id}/></TabsContent>
      </Tabs>

      {/* Edit Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-800"><Edit2 className="h-4 w-4"/>Edit Student</DialogTitle>
          </DialogHeader>

          <div className="flex gap-1 bg-slate-100 rounded-xl p-1">
            {[['details','Student Details',User],['fee','Fee',IndianRupee],['docs','Documents',FileText]].map(([key,label,Icon])=>(
              <button key={key} type="button" onClick={()=>setEditTab(key)}
                className={`flex-1 flex items-center justify-center gap-1.5 text-sm py-2 rounded-lg font-semibold transition-all ${
                  editTab===key ? 'bg-white shadow text-indigo-600' : 'text-slate-500 hover:text-slate-700'
                }`}>
                <Icon className="h-3.5 w-3.5"/>{label}
              </button>
            ))}
          </div>

          {editTab==='details'&&(
            <div className="space-y-4">
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Personal Information</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2"><Label className="text-xs font-semibold text-slate-600">Full Name *</Label><Input value={form.name||''} onChange={e=>setForm(p=>({...p,name:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">Father's Name</Label><Input value={form.fatherName||''} onChange={e=>setForm(p=>({...p,fatherName:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">Mother's Name</Label><Input value={form.motherName||''} onChange={e=>setForm(p=>({...p,motherName:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">Date of Birth</Label><Input type="date" value={form.dob?form.dob.split('T')[0]:''} onChange={e=>setForm(p=>({...p,dob:e.target.value}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">Age</Label><Input type="number" value={form.age||''} onChange={e=>setForm(p=>({...p,age:e.target.value}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">Gender</Label>
                    <Select value={form.gender||''} onValueChange={v=>setForm(p=>({...p,gender:v}))}>
                      <SelectTrigger className="mt-1 border-slate-200 h-10"><SelectValue placeholder="Select…"/></SelectTrigger>
                      <SelectContent><SelectItem value="Male">Male</SelectItem><SelectItem value="Female">Female</SelectItem><SelectItem value="Other">Other</SelectItem></SelectContent>
                    </Select>
                  </div>
                  <div><Label className="text-xs font-semibold text-slate-600">Phone</Label><Input value={form.phone||''} onChange={e=>setForm(p=>({...p,phone:e.target.value}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">Email</Label><Input value={form.email||''} onChange={e=>setForm(p=>({...p,email:e.target.value}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">Aadhaar No.</Label><Input value={form.aadharNumber||''} onChange={e=>setForm(p=>({...p,aadharNumber:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10 font-mono"/></div>
                  <div className="col-span-2"><Label className="text-xs font-semibold text-slate-600">Address</Label><Input value={form.address||''} onChange={e=>setForm(p=>({...p,address:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10"/></div>
                </div>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Academic Information</p>
                <div className="grid grid-cols-3 gap-3">
                  <div><Label className="text-xs font-semibold text-slate-600">10th %</Label><Input value={form.tenth_percent||''} onChange={e=>setForm(p=>({...p,tenth_percent:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">10th Year</Label><Input value={form.tenth_year||''} onChange={e=>setForm(p=>({...p,tenth_year:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">10th Board</Label><Input value={form.tenth_board||''} onChange={e=>setForm(p=>({...p,tenth_board:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">12th %</Label><Input value={form.twelfth_percent||''} onChange={e=>setForm(p=>({...p,twelfth_percent:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">12th Year</Label><Input value={form.twelfth_year||''} onChange={e=>setForm(p=>({...p,twelfth_year:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">12th Board</Label><Input value={form.twelfth_board||''} onChange={e=>setForm(p=>({...p,twelfth_board:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div className="col-span-2"><Label className="text-xs font-semibold text-slate-600">Course Name</Label><Input value={form.courseName||''} onChange={e=>setForm(p=>({...p,courseName:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">Session</Label><Input value={form.courseYear||''} onChange={e=>setForm(p=>({...p,courseYear:e.target.value.toUpperCase()}))} className="mt-1 border-slate-200 h-10"/></div>
                  <div className="col-span-3">
                    <Label className="text-xs font-semibold text-slate-600">University</Label>
                    <Select value={form.universityId||''} onValueChange={v=>setForm(p=>({...p,universityId:v}))}>
                      <SelectTrigger className="mt-1 border-slate-200 h-10"><SelectValue placeholder="Select university…"/></SelectTrigger>
                      <SelectContent>{universities.map(u=>(<SelectItem key={u._id} value={u._id}>{u.name}{u.shortName?` (${u.shortName})`:''}</SelectItem>))}</SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={()=>setEditOpen(false)} className="border-slate-200">Cancel</Button>
                <Button onClick={saveDetails} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700">{saving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Save Details</Button>
              </DialogFooter>
            </div>
          )}

          {editTab==='fee'&&(
            <div className="space-y-4">
              {FEE_EDITABLE_STATUSES.includes(s.applicationStatus)?(<>
                <div className="grid grid-cols-2 gap-4">
                  <div><Label className="text-xs font-semibold text-slate-600">Total Fee (₹) *</Label><Input type="number" value={feeForm.totalFee} onChange={e=>setFeeForm(p=>({...p,totalFee:e.target.value}))} placeholder="e.g. 50000" className="text-lg font-bold mt-1 h-12 border-slate-200"/></div>
                  <div><Label className="text-xs font-semibold text-slate-600">Discount (₹)</Label><Input type="number" value={feeForm.discount} onChange={e=>setFeeForm(p=>({...p,discount:e.target.value}))} placeholder="0" className="text-lg font-bold mt-1 h-12 border-slate-200"/></div>
                </div>
                {feeForm.totalFee&&(
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="bg-slate-50 rounded-lg py-2 border border-slate-200"><div className="text-xs text-slate-400">Total</div><div className="font-bold text-slate-700">{fmt(Number(feeForm.totalFee))}</div></div>
                    <div className="bg-amber-50 rounded-lg py-2 border border-amber-200"><div className="text-xs text-amber-500">Discount</div><div className="font-bold text-amber-600">- {fmt(Number(feeForm.discount||0))}</div></div>
                    <div className="bg-emerald-50 rounded-lg py-2 border border-emerald-200"><div className="text-xs text-emerald-600">Net</div><div className="font-bold text-emerald-700">{fmt(Number(feeForm.totalFee)-Number(feeForm.discount||0))}</div></div>
                  </div>
                )}
                <div><Label className="text-xs font-semibold text-slate-600">Notes</Label><Textarea rows={2} value={feeForm.notes} onChange={e=>setFeeForm(p=>({...p,notes:e.target.value}))} placeholder="Payment terms, installments…" className="mt-1 border-slate-200 resize-none"/></div>
                <InstallmentTimelineEditor rows={feeInstallments} setRows={setFeeInstallments} compact expectedAmount={Number(feeForm.totalFee || 0) - Number(feeForm.discount || 0)} />
                <DialogFooter>
                  <Button variant="outline" onClick={()=>setEditOpen(false)} className="border-slate-200">Cancel</Button>
                  <Button onClick={saveFee} disabled={feeSaving} className="bg-indigo-600 hover:bg-indigo-700">{feeSaving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Save Fee</Button>
                </DialogFooter>
              </>):(
                <div className="flex items-start gap-3 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-4">
                  <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5"/>
                  Fee structure is locked at this stage. It can be edited only while correction is pending.
                </div>
              )}
            </div>
          )}

          {editTab==='docs'&&(
            <div className="space-y-3">
              <p className="text-xs text-slate-400">Upload all student documents in one PDF file. Maximum file size: 10 MB.</p>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-700">{SUBMISSION_DOC_NAME}</p>
                    <p className="text-xs text-slate-400">Accepted format: PDF only.</p>
                    {editDocs[0]?.fileUrl&&<div className="text-xs mt-1"><a href={`${MEDIA}${editDocs[0].fileUrl}`} target="_blank" rel="noreferrer" className="text-indigo-600 underline flex items-center gap-1 w-fit"><Download className="h-3 w-3"/>View uploaded PDF</a></div>}
                    {editDocs[0]?.file&&<p className="mt-1 truncate text-xs font-medium text-emerald-700">{editDocs[0].file.name}</p>}
                  </div>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={e=>{
                      const file = e.target.files?.[0] || null;
                      const err = validateSubmissionPdf(file);
                      if (err) {
                        toast.error(err);
                        e.target.value = '';
                        setEditDocs([{ name: SUBMISSION_DOC_NAME, fileUrl: editDocs[0]?.fileUrl || '', file: null }]);
                        return;
                      }
                      setEditDocs([{ name: SUBMISSION_DOC_NAME, fileUrl: editDocs[0]?.fileUrl || '', file }]);
                    }}
                    className="text-xs file:mr-2 file:rounded file:border file:border-slate-200 file:bg-white file:px-3 file:py-1.5 file:text-xs file:text-slate-600"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={()=>setEditOpen(false)} className="border-slate-200">Cancel</Button>
                <Button onClick={saveDocs} disabled={docsSaving} className="bg-indigo-600 hover:bg-indigo-700">{docsSaving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Save Documents</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Submit Dialog */}
      <Dialog open={leaveAsk} onOpenChange={setLeaveAsk}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-800"><AlertTriangle className="h-5 w-5 text-amber-500"/>{s.applicationStatus==='Changes_Requested' ? 'Submit this admission again?' : 'Submit this admission?'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm text-slate-600">
            {s.applicationStatus==='Changes_Requested'
              ? <p>Changes were requested on <b className="text-slate-800">{s.name}</b>'s admission and it has <b className="text-slate-800">not been submitted again</b> — the counselor is waiting for it.</p>
              : <p><b className="text-slate-800">{s.name}</b>'s admission is still a <b className="text-slate-800">Draft</b> — it has not been sent to the counselor yet.</p>}
            {draftPayments.length > 0 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
                {draftPayments.length} payment{draftPayments.length === 1 ? '' : 's'} of {fmt(draftPayments.reduce((n, t) => n + (Number(t.amount) || 0), 0))} recorded on this admission.
              </p>
            )}
            <p>Do you want to submit it now?</p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setLeaveAsk(false); onBack(); }} className="border-slate-200">Go back without submitting</Button>
            <Button onClick={() => { setLeaveAsk(false); setSubmitOpen(true); }} className="bg-indigo-600 hover:bg-indigo-700"><Send className="h-3.5 w-3.5 mr-1.5"/>Submit admission</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={submitOpen} onOpenChange={setSubmitOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="flex items-center gap-2 text-slate-800"><Send className="h-4 w-4 text-indigo-600"/>Submit to Counselor</DialogTitle></DialogHeader>
          <p className="text-sm text-slate-500">Review the details below before submitting for counselor review.</p>

          {!s.university && (
            <div className="border border-amber-300 rounded-xl p-4 text-sm text-amber-800 bg-amber-50 flex items-start gap-3">
              <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5 text-amber-500"/>
              <div>
                <p className="font-semibold">University not selected</p>
                <p className="text-xs mt-0.5">Please go to <strong>Edit → Details</strong>, select a university, and save before submitting.</p>
              </div>
            </div>
          )}

          <div className="border border-slate-200 rounded-xl p-4 space-y-1.5 text-sm bg-slate-50">
            <p className="font-bold text-slate-800">{s.name}</p>
            {s.fatherName&&<p className="text-slate-500 text-xs">Father: {s.fatherName}</p>}
            {s.phone&&<p className="text-slate-500 text-xs">{s.phone}</p>}
            {s.courseName&&<p className="text-slate-500 text-xs">Course: {s.courseName} {s.courseYear}</p>}
            {s.university
              ? <p className="text-xs font-semibold text-emerald-700">🎓 {s.university?.name||s.university}</p>
              : <p className="text-xs text-amber-600">🎓 University: Not selected</p>
            }
            {(s.tenth_percent||s.twelfth_percent)&&<p className="text-slate-400 text-xs">{s.tenth_percent&&`10th: ${s.tenth_percent}%`} {s.twelfth_percent&&`· 12th: ${s.twelfth_percent}%`}</p>}
          </div>

          {s.submissionDocs?.length>0&&(
            <div className="border border-slate-200 rounded-xl p-3">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5"><Paperclip className="h-3.5 w-3.5"/>Documents ({s.submissionDocs.length})</p>
              <div className="flex flex-wrap gap-1.5">
                {s.submissionDocs.map((d,i)=>(
                  <span key={i} className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full px-2.5 py-1 flex items-center gap-1 font-medium">
                    <CheckCircle2 className="h-3 w-3"/>{d.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="border border-blue-200 rounded-xl p-3.5 text-xs text-blue-700 bg-blue-50 space-y-1.5">
            <p className="font-bold text-blue-800">ℹ After submission:</p>
            <p>• Application will go to Counselor for review</p>
            <p>• You cannot edit student details until counselor responds</p>
            <p>• Fee payments can be added anytime from the Fees tab</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={()=>setSubmitOpen(false)} className="border-slate-200">Cancel</Button>
            <Button onClick={submitApp} disabled={saving || !(s.university?._id || s.university || form.universityId)} className="bg-indigo-600 hover:bg-indigo-700">
              {saving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}
              <Send className="h-4 w-4 mr-1.5"/>Confirm & Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}


// ── Helpers ───────────────────────────────────────────────────
function getSubmittedAt(student) {
  const hist = student.statusHistory || [];
  const entry = hist.find(h => h.status === 'Submitted');
  return entry?.at ? new Date(entry.at) : null;
}
function getAdmissionExpiry(student) {
  const at = getSubmittedAt(student);
  if (!at) return null;
  const exp = new Date(at);
  exp.setDate(exp.getDate() + 15);
  return exp;
}
function isPaymentPending(student) {
  const statuses = ['Submitted','Counselor_Approved','Accountant_Pending','Accountant_Rejected','University_Rejected','Sent_To_University'];
  if (!statuses.includes(student.applicationStatus)) return false;
  const expiry = getAdmissionExpiry(student);
  if (!expiry) return false;
  if (new Date() > expiry) return false;
  // Hide if any payment exists (paidAmount on student object if populated, else assume pending)
  if (student.paidAmount && student.paidAmount > 0) return false;
  return true;
}


// ── MAIN PAGE ────────────────────────────────────────────────
export default function CenterPortalPage() {
  const {user, switchedCenter, switchBackToCounselor}=useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isPhd = location.pathname.startsWith('/center/phd');   // the PhD section of this panel
  const isCounselorSwitch = !!(CENTRE_SWITCH_ROLES.includes(user?.role) && switchedCenter?._id);
  const centerId = isCounselorSwitch ? switchedCenter._id : user?.centerId;
  const [phdCount, setPhdCount] = useState(null);   // the number on the PhD switch
  const [students,setStudents]=useState([]); const [centerInfo,setCenterInfo]=useState(null);
  const [defCounselor,setDef]=useState(null); const [loading,setLoading]=useState(true);
  const [search,setSearch]=useState(''); const [selected,setSelected]=useState(null);
  const [addOpen,setAddOpen]=useState(false);

  // ── Change Own Password ──────────────────────────────────
  const [pwdOpen, setPwdOpen]         = useState(false);
  const [pwdSaving, setPwdSaving]     = useState(false);
  const [pwdForm, setPwdForm]         = useState({ current: '', newPwd: '', confirm: '' });
  const [paidStudentIds, setPaidStudentIds] = useState(new Set());
  const [timeline, setTimeline] = useState([]);   // unpaid submitted admissions with their colour stage
  const [timelineFrom, setTimelineFrom] = useState(null);   // admissions submitted from this date are auto-cancelled at day 50

  function returnToCounselor() {
    switchBackToCounselor?.();
    navigate(user?.role === 'AdmissionMarker' ? '/admissions' : '/counselor');
  }

  async function handleChangePassword() {
    if (!pwdForm.current) return toast.error('Please enter your current password');
    if (pwdForm.newPwd.length < 6) return toast.error('New password must be at least 6 characters');
    if (pwdForm.newPwd !== pwdForm.confirm) return toast.error('Passwords do not match');
    try {
      setPwdSaving(true);
      await authApi.changeOwnPassword(pwdForm.current, pwdForm.newPwd);
      toast.success('Password changed successfully!');
      setPwdOpen(false);
      setPwdForm({ current: '', newPwd: '', confirm: '' });
    } catch(e) { toast.error(e.message || 'Failed to change password'); }
    finally { setPwdSaving(false); }
  }

   const loadAll=useCallback(async(quiet)=>{
    if (!centerId) { setLoading(false); return; }
    try{
      if (quiet !== true) setLoading(true);
      const [studs,center,counselors,tl]=await Promise.all([
        studentsApi.getAll({ centerId }),
        centerId?centersApi.getOne(centerId):Promise.resolve(null),
        counselorsApi.getAll(),
        studentsApi.admissionTimeline({ centerId }).catch(()=>({ rows: [] })),
      ]);
      const mine = studs.filter(s => String(s.center?._id || s.center) === String(centerId));
      setStudents(mine);setCenterInfo(center);
      // the open student page gets the fresh copy too (status changed by the counselor, submitted…)
      setSelected(prev => { if (!prev) return prev; const fresh = mine.find(x => String(x._id) === String(prev._id)); return fresh ? { ...prev, ...fresh } : prev; });
      setTimeline(tl?.rows || []);
      setTimelineFrom(tl?.autoCancelFrom || null);
      const linked=counselors.find(c=>c.centers?.some(cx=>String(cx._id||cx)===String(centerId)));
      setDef(linked?._id||counselors[0]?._id);
      // Check which students have payments
      const paid = mine.length ? await paymentsApi.bulkGet(mine.map(s => s._id), { only: 'paid' }).catch(() => []) : [];
      setPaidStudentIds(new Set(paid.filter(p => p.paidAmount > 0).map(p => String(p.student))));
    } catch{toast.error('Problem loading data');} finally{setLoading(false);}
  },[centerId]);
  useEffect(()=>{loadAll();},[loadAll]);
  // how many PhD scholars the centre has (asked again when a PhD admission changes anywhere)
  const [phdTick, setPhdTick] = useState(0);
  useEffect(() => {
    if (!centerId) return undefined;
    let alive = true;
    phdApi.count(centerId).then(r => { if (alive) setPhdCount(r?.count ?? 0); }).catch(() => {});
    return () => { alive = false; };
  }, [centerId, phdTick]);
  useLiveRefresh(['phd'], () => setPhdTick(t => t + 1));
  // live: an admission or a payment of this centre changed in another login (counselor, accountant, another tab)
  useLiveRefresh(['students','payments'], () => loadAll(true), msg => !msg.studentId || students.some(x => String(x._id) === msg.studentId));

  async function deleteDraftStudent(student) {
    if (student.applicationStatus !== 'Draft') return toast.error('Only draft students can be deleted');
    if (!confirm(`Delete draft student "${student.name}"? This will permanently remove this draft record.`)) return;
    try {
      await studentsApi.delete(student._id, { actingAsCenter: isCounselorSwitch });
      toast.success('Draft student deleted');
      setStudents(prev => prev.filter(s => String(s._id) !== String(student._id)));
      if (selected?._id === student._id) setSelected(null);
    } catch (e) {
      toast.error(e.message || 'Failed to delete draft student');
    }
  }

  if (CENTRE_SWITCH_ROLES.includes(user?.role) && !centerId) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-800">
        <h2 className="text-lg font-semibold">No center selected</h2>
        <p className="mt-1 text-sm">Please switch from your dashboard to open a center dashboard.</p>
        <Button className="mt-4" onClick={returnToCounselor}>Back to Dashboard</Button>
      </div>
    );
  }

  const filtered=students.filter(s=>s.name?.toLowerCase().includes(search.toLowerCase())||s.phone?.includes(search)||s.email?.toLowerCase().includes(search.toLowerCase()));

  // Centre name, buttons and the Regular / PhD switch. In the PhD section the add button opens the PhD form (onAddPhd).
  const pageHeader = onAddPhd => (
    <>
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          {isCounselorSwitch && (
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              {({ ViewerCounselor: 'Viewer counselor', AdmissionMarker: 'Admission marker' })[user?.role] || 'Counselor'} center view
            </div>
          )}
          <h1 className="text-2xl font-bold text-slate-800">{centerInfo?.name||'Center Portal'}</h1>
          {(centerInfo?.city||centerInfo?.state) && (
            <p className="text-sm text-slate-400 mt-0.5 flex items-center gap-1">
              <span className="text-slate-300">📍</span>
              {centerInfo.city}{centerInfo.state?`, ${centerInfo.state}`:''}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isCounselorSwitch ? (
            <Button variant="outline" size="sm" onClick={returnToCounselor} className="border-indigo-200 text-indigo-700 hover:bg-indigo-50">
              <ArrowLeft className="h-4 w-4 mr-1.5"/>Switch Back
            </Button>
          ) : !isPhd && (   /* its dialog is on the regular list */
          <Button variant="outline" size="sm" onClick={()=>setPwdOpen(true)} className="border-slate-200 text-slate-600 hover:bg-slate-50">
            <KeyRound className="h-4 w-4 mr-1.5"/>Change Password
          </Button>
          )}
          {isPhd ? (
            <Button onClick={onAddPhd} className="bg-teal-700 hover:bg-teal-800 text-white">
              <Plus className="h-4 w-4 mr-1.5"/>Add PhD Scholar
            </Button>
          ) : (
            <Button onClick={()=>setAddOpen(true)} className="bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-200">
              <Plus className="h-4 w-4 mr-1.5"/>Add Student
            </Button>
          )}
        </div>
      </div>
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-sm font-semibold" role="group" aria-label="Admissions section">
        <button type="button" aria-pressed={!isPhd} onClick={()=>navigate('/center')}
          className={`rounded-lg px-3.5 py-1.5 transition-colors ${!isPhd ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
          Regular Admissions{loading ? '' : ` · ${students.length}`}
        </button>
        <button type="button" aria-pressed={isPhd} onClick={()=>navigate('/center/phd')}
          className={`rounded-lg px-3.5 py-1.5 transition-colors ${isPhd ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
          PhD{phdCount == null ? '' : ` · ${phdCount}`}
        </button>
      </div>
    </>
  );

  // the PhD section: its own list, form and scholar pages (it does not wait for the regular students to load)
  if (isPhd) return (
    <Suspense fallback={<div className="flex h-64 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-teal-600"/></div>}>
      <CentrePhdSection key={centerId} centerId={centerId} header={pageHeader} onCount={setPhdCount}/>
    </Suspense>
  );

  if(loading) return (
    <div className="flex h-64 items-center justify-center">
      <div className="text-center">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-400 mx-auto mb-2"/>
        <p className="text-sm text-slate-400">Loading portal…</p>
      </div>
    </div>
  );
  if(selected) return <StudentDetail
    student={selected}
    onBack={()=>setSelected(null)}
    onRefresh={() => loadAll(true)}
    onStudentUpdated={(updated) => {
      setSelected(updated);
      setStudents(prev => prev.map(s => String(s._id) === String(updated._id) ? { ...s, ...updated } : s));
    }}
  />;

  const statusCounts=students.reduce((acc,s)=>{acc[s.applicationStatus]=(acc[s.applicationStatus]||0)+1;return acc;},{});
  const timelineById=new Map(timeline.map(r=>[String(r._id),r]));
  const openTimelineStudent=row=>{ const st=students.find(x=>String(x._id)===String(row._id)); if(st) setSelected(st); };

  return (
    <div className="space-y-5">
      {pageHeader()}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {[
          { label:'Total Students', caption:'All admissions',                   icon: Users,         tone:'bg-slate-100 text-slate-600',     value: students.length },
          { label:'Action Needed',  caption:'Submitted or changes requested',   icon: AlertCircle,   tone:'bg-amber-50 text-amber-600',      value: (statusCounts['Submitted']||0)+(statusCounts['Changes_Requested']||0) },
          { label:'In Process',     caption:'With counselor, accounts or university', icon: Hourglass, tone:'bg-indigo-50 text-indigo-600', value: (statusCounts['Counselor_Approved']||0)+(statusCounts['Accountant_Pending']||0)+(statusCounts['Accountant_Rejected']||0)+(statusCounts['Sent_To_University']||0)+(statusCounts['University_Rejected']||0) },
          { label:'Enrolled',       caption:'Enrollment number received',       icon: GraduationCap, tone:'bg-emerald-50 text-emerald-600',  value: statusCounts['Enrolled']||0 },
          { label:'Rejected',       caption:'Applications rejected',            icon: XCircle,       tone:'bg-red-50 text-red-600',          value: statusCounts['Rejected']||0 },
          { label:'Cancelled',      caption:'Admissions cancelled',             icon: Ban,           tone:'bg-slate-100 text-slate-500',     value: statusCounts['Cancelled']||0 },
        ].map(card=>{ const { label, caption, icon: Icon, tone, value } = card; return (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-medium text-slate-500">{label}</span>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="h-4 w-4"/></span>
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">{value}</div>
            <div className="mt-0.5 truncate text-[11px] text-slate-400" title={caption}>{caption}</div>
          </div>
        ); })}
      </div>

      {/* Payment timeline: unpaid admissions by days since submission */}
      <AdmissionTimeline rows={timeline} onOpen={openTimelineStudent} autoCancelFrom={timelineFrom}/>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"/>
        <Input className="pl-10 border-slate-200 bg-white h-10 text-sm placeholder:text-slate-400 focus:border-indigo-300 focus:ring-indigo-100"
          placeholder="Search by name, phone or email…" value={search} onChange={e=>setSearch(e.target.value)}/>
      </div>

      {/* Student List */}
      {filtered.length===0?(
        <div className="text-center py-16 border-2 border-dashed border-slate-200 rounded-2xl">
          <div className="h-14 w-14 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-4">
            <GraduationCap className="h-7 w-7 text-slate-400"/>
          </div>
          <p className="text-sm font-semibold text-slate-600">
            {students.length===0 ? 'No students yet' : 'No results found'}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {students.length===0 ? 'Click Add Student to get started' : `No match for "${search}"`}
          </p>
          {students.length===0 && (
            <Button className="mt-4 bg-indigo-600 hover:bg-indigo-700" onClick={()=>setAddOpen(true)}>
              <Plus className="h-4 w-4 mr-1.5"/>Add First Student
            </Button>
          )}
        </div>
      ):(
        <div className="space-y-2">
          {filtered.map(s=>{
            const st=APP_STATUS[s.applicationStatus]||{label:s.applicationStatus,color:'bg-slate-100 text-slate-600'};
            const isChanges = s.applicationStatus === 'Changes_Requested';
            const isEnrolled = s.applicationStatus === 'Enrolled';
            const tl = timelineById.get(String(s._id));
            const tlStage = tl && tl.stage !== 'none' ? stageOf(tl.stage) : null;
            return (
              <div key={s._id}
                className={`bg-white rounded-xl border cursor-pointer hover:shadow-md transition-all group ${
                  isChanges ? 'border-amber-300 hover:border-amber-400' :
                  isEnrolled ? 'border-emerald-200 hover:border-emerald-300' :
                  'border-slate-200 hover:border-indigo-300'
                } ${tlStage ? `border-l-4 ${tlStage.bar}` : ''} ${tl?.cancelDue ? 'ring-2 ring-red-300' : ''}`}
                onClick={()=>setSelected(s)}>
                <div className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    {/* Avatar */}
                    <div className={`h-10 w-10 rounded-xl flex items-center justify-center text-sm font-bold flex-shrink-0 ${
                      isEnrolled ? 'bg-emerald-100 text-emerald-700' :
                      isChanges ? 'bg-amber-100 text-amber-700' :
                      'bg-indigo-100 text-indigo-700'
                    }`}>
                      {s.name?.charAt(0)?.toUpperCase() || '?'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-slate-800 text-sm">{s.name}</span>
                        <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${st.color}`}>{st.label}</span>
                        {s.enrollmentNumber&&(
                          <span className="text-xs text-emerald-700 font-bold font-mono bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            {s.enrollmentNumber}
                          </span>
                        )}
                        {s.enrollmentNumberChecked&&(
                          <span className="text-xs text-emerald-700 font-semibold bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3"/>Enrollment Checked
                          </span>
                        )}
                        {s.amountSettled&&(
                          <span className="text-xs text-emerald-700 font-semibold bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            ✅ Amount Settled
                          </span>
                        )}
                      </div>
                      <div className="flex gap-3 mt-0.5 text-xs text-slate-400 flex-wrap">
                        {s.phone&&<span className="flex items-center gap-1"><Phone className="h-3 w-3"/>{s.phone}</span>}
                        {s.fatherName&&<span>Father: {s.fatherName}</span>}
                        {s.courseName&&<span className="font-medium text-slate-500">{s.courseName}</span>}
                        {s.tenth_percent&&<span>10th: {s.tenth_percent}%</span>}
                        {s.twelfth_percent&&<span>12th: {s.twelfth_percent}%</span>}
                      </div>
                      <TimelineBadge row={tl}/>
                      {isPaymentPending(s) && !paidStudentIds.has(s._id) && (
                        <div className="mt-2 flex items-center gap-2 bg-amber-50 border border-amber-300 rounded-lg px-3 py-1.5 text-xs font-semibold text-amber-700">
                          <span>⚡</span>
                          <span>Please complete first payment</span>
                          <span className="ml-auto text-amber-500 font-normal">
                            Expires: {fmtDt(getAdmissionExpiry(s))}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {s.applicationStatus === 'Draft' && user?.role !== 'AdmissionMarker' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteDraftStudent(s);
                        }}
                        className="rounded-lg p-2 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-500"
                        title="Delete draft student"
                      >
                        <Trash2 className="h-4 w-4"/>
                      </button>
                    )}
                    <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-slate-500 transition-colors"/>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Student Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2.5 text-slate-800">
              <div className="h-8 w-8 rounded-lg bg-indigo-100 flex items-center justify-center">
                <GraduationCap className="h-4 w-4 text-indigo-600"/>
              </div>
              Add New Student
            </DialogTitle>
          </DialogHeader>
          <AddStudentWizard
            onClose={()=>setAddOpen(false)}
            onSaved={loadAll}
            defCounselor={defCounselor}
            centerId={centerId}
            actingAsCenter={isCounselorSwitch}
          />
        </DialogContent>
      </Dialog>

      {/* ── Change Password Dialog ─────────────────────── */}
      <Dialog open={pwdOpen} onOpenChange={open=>{ if(!open){setPwdForm({current:'',newPwd:'',confirm:''});} setPwdOpen(open); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-800">
              <div className="h-8 w-8 rounded-lg bg-indigo-100 flex items-center justify-center">
                <KeyRound className="h-4 w-4 text-indigo-600"/>
              </div>
              Change Password
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Current Password *</Label>
              <Input
                type="password"
                className="mt-1 h-10 border-slate-200 focus:border-indigo-400 focus:ring-indigo-100"
                placeholder="Enter your current password"
                value={pwdForm.current}
                onChange={e=>setPwdForm(p=>({...p,current:e.target.value}))}
              />
            </div>
            <div>
              <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">New Password *</Label>
              <Input
                type="password"
                className="mt-1 h-10 border-slate-200 focus:border-indigo-400 focus:ring-indigo-100"
                placeholder="Min 6 characters"
                value={pwdForm.newPwd}
                onChange={e=>setPwdForm(p=>({...p,newPwd:e.target.value}))}
              />
            </div>
            <div>
              <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Confirm New Password *</Label>
              <Input
                type="password"
                className="mt-1 h-10 border-slate-200 focus:border-indigo-400 focus:ring-indigo-100"
                placeholder="Re-enter new password"
                value={pwdForm.confirm}
                onChange={e=>setPwdForm(p=>({...p,confirm:e.target.value}))}
              />
              {pwdForm.confirm && pwdForm.newPwd !== pwdForm.confirm && (
                <p className="text-xs text-red-500 mt-1">Passwords do not match</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={()=>{ setPwdOpen(false); setPwdForm({current:'',newPwd:'',confirm:''}); }} className="border-slate-200">
              Cancel
            </Button>
            <Button onClick={handleChangePassword} disabled={pwdSaving} className="bg-indigo-600 hover:bg-indigo-700">
              {pwdSaving && <Loader2 className="h-4 w-4 mr-1 animate-spin"/>}
              Update Password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
