import { useState, useEffect, useCallback } from 'react';
import { usePagedFetch } from '@/lib/usePagedFetch';
import { PagerBar } from '@/components/PagerBar';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, Loader2, GraduationCap, ChevronRight, Download, X, CheckSquare, Square, Trash2, ArrowRightLeft, CheckCircle2, Upload, FileText } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { studentsApi, centersApi, counselorsApi, paymentsApi, docsApi, universitiesApi, paymentAccountsApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { activeUniversities } from '@/lib/universities';
import { getStudentListFilters, setStudentListFilters } from '@/lib/studentListState';

const STATUS_COLORS = {
  Draft: 'bg-gray-100 text-gray-700', Submitted: 'bg-blue-100 text-blue-700',
  Changes_Requested: 'bg-amber-100 text-amber-700', Counselor_Approved: 'bg-indigo-100 text-indigo-700',
  Rejected: 'bg-red-100 text-red-700', Accountant_Pending: 'bg-amber-100 text-amber-700',
  Sent_To_University: 'bg-purple-100 text-purple-700', Enrolled: 'bg-emerald-100 text-emerald-700',
  University_Rejected: 'bg-orange-100 text-orange-700',
  Cancelled: 'bg-slate-100 text-slate-600',
};
const STATUS_LABELS = {
  Draft: 'Draft', Submitted: 'Submitted', Changes_Requested: 'Changes Needed',
  Counselor_Approved: 'Approved', Rejected: 'Rejected', Accountant_Pending: 'Fee Pending',
  Sent_To_University: 'At University', Enrolled: 'Enrolled', University_Rejected: 'Uni Rejected',
  Cancelled: 'Cancelled',
};
const ALL_STATUSES = Object.keys(STATUS_LABELS);

const fmtDate = d => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const fmtAmt  = n => n != null && n !== '' ? Number(n).toString() : '';

// Earliest 'Submitted' entry in statusHistory — same rule the server uses for the submitted-date filter
function firstSubmittedAt(student) {
  const times = (student.statusHistory || [])
    .filter(h => h.status === 'Submitted' && h.at)
    .map(h => new Date(h.at).getTime());
  return times.length ? new Date(Math.min(...times)) : null;
}

function getSubmittedDate(student) {
  const at = firstSubmittedAt(student);
  return at ? fmtDate(at) : '';
}

function inSubmittedRange(student, from, to) {
  if (!from && !to) return true;
  const at = firstSubmittedAt(student);
  if (!at) return false;
  if (from && at < new Date(`${from}T00:00:00`)) return false;
  if (to   && at > new Date(`${to}T23:59:59.999`)) return false;
  return true;
}

// Picked days are local (IST) — send exact start/end-of-day instants so the server doesn't shift them to UTC
function submittedRangeParams(from, to) {
  const params = {};
  if (from) params.submittedFrom = new Date(`${from}T00:00:00`).toISOString();
  if (to)   params.submittedTo   = new Date(`${to}T23:59:59.999`).toISOString();
  return params;
}

function emptyExistingForm() {
  return {
    student: {
      name: '', fatherName: '', motherName: '', dob: '', gender: '', phone: '', email: '',
      address: '', aadharNumber: '', courseName: '', courseYear: '', university: '',
      center: '', counselor: '', enrollmentNumber: '', enrollmentNumberChecked: true,
      applicationStatus: 'Enrolled', tenth_percent: '', tenth_year: '', tenth_board: '',
      twelfth_percent: '', twelfth_year: '', twelfth_board: '', note: '',
    },
    fee: { totalFee: '', discount: '', notes: '' },
    transaction: {
      amount: '', mode: 'UPI', upiId: '', utrRef: '', bankName: '', accountHolder: '',
      accountNumber: '', ifscCode: '', paidAt: '', verifiedAt: '', paidToAccount: '',
      paidToAccountLabel: '', note: '',
    },
    documents: [],
  };
}

export default function StudentsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const initialFilters = getStudentListFilters();

  const [centers,    setCenters]    = useState([]);
  const [counselors, setCounselors] = useState([]);
  const [universities, setUniversities] = useState([]);
  const [paymentAccounts, setPaymentAccounts] = useState([]);

  // Filters
  const [search,    setSearch]    = useState(initialFilters.search);
  const [statusF,   setStatusF]   = useState(initialFilters.status);
  const [centerF,   setCenterF]   = useState(initialFilters.center);
  const [submittedFrom, setSubmittedFrom] = useState(initialFilters.submittedFrom);
  const [submittedTo,   setSubmittedTo]   = useState(initialFilters.submittedTo);

  useEffect(() => {
    setStudentListFilters({ search, status: statusF, center: centerF, submittedFrom, submittedTo });
  }, [search, statusF, centerF, submittedFrom, submittedTo]);

  // Selection
  const [selected, setSelected] = useState(new Set());

  // CSV dialog state
  const [csvOpen,    setCsvOpen]    = useState(false);
  const [csvLoading, setCsvLoading] = useState(false);
  const [dateFrom,   setDateFrom]   = useState('');
  const [dateTo,     setDateTo]     = useState('');

  // Add student dialog
  const [addOpen, setAddOpen] = useState(false);
  const [form,    setForm]    = useState({ name:'', phone:'', email:'', courseName:'', courseYear:'', center:'', counselor:'' });
  const [saving,  setSaving]  = useState(false);
  const [existingOpen, setExistingOpen] = useState(false);
  const [existingSaving, setExistingSaving] = useState(false);
  const [existingForm, setExistingForm] = useState(() => emptyExistingForm());
  const [existingCenterSearch, setExistingCenterSearch] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteStudent, setDeleteStudent] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferStudent, setTransferStudent] = useState(null);
  const [transferCenterId, setTransferCenterId] = useState('');
  const [transferCenterSearch, setTransferCenterSearch] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferLoading, setTransferLoading] = useState(false);

  async function handleDelete() {
    if (!deleteStudent) return;
    setDeleteLoading(true);
    try {
      await studentsApi.delete(deleteStudent._id);
      toast.success(`${deleteStudent.name} and all related records deleted`);
      setDeleteOpen(false);
      setDeleteStudent(null);
      load();
    } catch(e) { toast.error(e.message); }
    finally { setDeleteLoading(false); }
  }

  const transferTargetCenter = centers.find(c => c._id === transferCenterId);

  function openTransfer(student) {
    setTransferStudent(student);
    setTransferCenterId('');
    setTransferCenterSearch('');
    setTransferNote('');
    setTransferOpen(true);
  }

  async function handleTransfer() {
    if (!transferStudent) return;
    if (!transferCenterId) return toast.error('Target center required');
    if (String(transferStudent.center?._id || transferStudent.center) === String(transferCenterId)) {
      return toast.error('Student is already in this center');
    }
    if (!transferTargetCenter?.assignedCounselor?._id && !transferTargetCenter?.assignedCounselor) {
      return toast.error('Selected center has no assigned counselor');
    }
    setTransferLoading(true);
    try {
      await studentsApi.transferCenter(transferStudent._id, transferCenterId, transferNote);
      toast.success(`${transferStudent.name} transferred to ${transferTargetCenter?.name || 'selected center'}`);
      setTransferOpen(false);
      setTransferStudent(null);
      setTransferCenterId('');
      setTransferCenterSearch('');
      setTransferNote('');
      load();
    } catch(e) { toast.error(e.message); }
    finally { setTransferLoading(false); }
  }

  const fetchStudentsPage = useCallback((page, limit) => {
    const params = { page, limit, ...submittedRangeParams(submittedFrom, submittedTo) };
    if (statusF && statusF !== 'all') params.status   = statusF;
    if (centerF && centerF !== 'all') params.centerId = centerF;
    if (search)                        params.search   = search;
    return studentsApi.getAll(params);
  }, [search, statusF, centerF, submittedFrom, submittedTo]);

  const PAGE_SIZE = 40;
  const { items: students, total: studentsTotal, page, setPage, pages, loading, reload: load } =
    usePagedFetch(fetchStudentsPage, { cacheKey: 'students', limit: PAGE_SIZE, deps: [search, statusF, centerF, submittedFrom, submittedTo] });

  useEffect(() => {
    // the centre filter needs names only; the full centre records, the counselors and the payment accounts are for
    // Admin's dialogs (add an old admission, shift students)
    Promise.all([
      isAdmin ? centersApi.getAll() : centersApi.getNames(),
      isAdmin ? counselorsApi.getAll() : Promise.resolve([]),
      universitiesApi.getAll(),
      isAdmin ? paymentAccountsApi.listAll().catch(() => []) : Promise.resolve([]),
    ])
      .then(([c, co, u, accounts]) => {
        setCenters(c);
        setCounselors(co);
        setUniversities(activeUniversities(u));
        setPaymentAccounts(accounts);
      })
      .catch(() => toast.error('Failed to load setup data'));
  }, [isAdmin]);

  useEffect(() => { setSelected(new Set()); }, [students]);

  // CSV export filters: current list filters + the dialog's submitted-date range
  const exportParams = submittedRangeParams(dateFrom, dateTo);
  if (statusF && statusF !== 'all') exportParams.status   = statusF;
  if (centerF && centerF !== 'all') exportParams.centerId = centerF;
  if (search)                        exportParams.search   = search;

  // Live count of students the CSV will contain ("export all" mode only — selected rows are counted locally)
  const csvCountKey = csvOpen && selected.size === 0 ? JSON.stringify(exportParams) : null;
  const [csvCount, setCsvCount] = useState({ key: null, total: null });
  useEffect(() => {
    if (!csvCountKey) return;
    let cancelled = false;
    studentsApi.getAll({ ...JSON.parse(csvCountKey), page: 1, limit: 1 })
      .then(res => { if (!cancelled) setCsvCount({ key: csvCountKey, total: res?.total ?? 0 }); })
      .catch(() => { if (!cancelled) setCsvCount({ key: csvCountKey, total: null }); });
    return () => { cancelled = true; };
  }, [csvCountKey]);
  const selectedInRange = students.filter(s => selected.has(s._id) && inSubmittedRange(s, dateFrom, dateTo)).length;
  const csvTotal = selected.size > 0 ? selectedInRange : (csvCount.key === csvCountKey ? csvCount.total : undefined);
  // undefined = still counting, null = count failed (export still allowed)

  function openCsvDialog() {
    setDateFrom(submittedFrom);
    setDateTo(submittedTo);
    setCsvOpen(true);
  }

  // ── Selection helpers ──────────────────────────────────────
  const allSelected  = students.length > 0 && students.every(s => selected.has(s._id));
  const someSelected = selected.size > 0;

  function toggleAll() {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(students.map(s => s._id)));
  }
  function toggleOne(id) {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  // ── CSV Export ─────────────────────────────────────────────
  async function doExportCSV() {
    setCsvLoading(true);
    try {
      // Selected rows come from the current page; "export all" pulls the full
      // filtered list from the server (the on-screen list is paginated).
      // The submitted-date range is applied before payments/docs are fetched, so only matching students are loaded.
      let toExport;
      if (selected.size > 0) {
        toExport = students.filter(s => selected.has(s._id) && inSubmittedRange(s, dateFrom, dateTo));
      } else {
        const all = await studentsApi.getAll(exportParams);
        toExport = Array.isArray(all) ? all : (all?.students || []);
      }
      if (toExport.length === 0) {
        toast.error(dateFrom || dateTo ? 'No students submitted in this date range' : 'No students to export');
        setCsvLoading(false);
        return;
      }

      const enriched = await Promise.all(toExport.map(async s => {
        let pay = null, docs = [];
        try { pay  = await paymentsApi.get(s._id); }  catch {}
        try { docs = await docsApi.list({ studentId: s._id, all: '1' }); } catch {}
        return { s, pay, docs };
      }));

      const headers = [
        // Student basic
        'S.No','Name', 'Father Name', 'Mother Name', 'DOB', 'Gender', 'Phone', 'Email', 'Aadhaar', 'Address',
        'Course', 'Session', 'University', 'Center', 'Counselor', 'Status', 'Enrollment No',
        'Submitted Date', 'Admission Expiry Date',                                       // ← new column
        '10th %', '10th Year', '10th Board', '12th %', '12th Year', '12th Board',
        // Fees
        'Total Fee', 'Discount', 'Net Fee', 'Total Paid', 'Balance Due',
        // Transactions (up to 5)
        'Tx1 Amount', 'Tx1 Mode', 'Tx1 UTR', 'Tx1 Paid Date', 'Tx1 Verified Date', 'Tx1 Status', 'Tx1 Paid To Account',
        'Tx2 Amount', 'Tx2 Mode', 'Tx2 UTR', 'Tx2 Paid Date', 'Tx2 Verified Date', 'Tx2 Status', 'Tx2 Paid To Account',
        'Tx3 Amount', 'Tx3 Mode', 'Tx3 UTR', 'Tx3 Paid Date', 'Tx3 Verified Date', 'Tx3 Status', 'Tx3 Paid To Account',
        'Tx4 Amount', 'Tx4 Mode', 'Tx4 UTR', 'Tx4 Paid Date', 'Tx4 Verified Date', 'Tx4 Status', 'Tx4 Paid To Account',
        'Tx5 Amount', 'Tx5 Mode', 'Tx5 UTR', 'Tx5 Paid Date', 'Tx5 Verified Date', 'Tx5 Status', 'Tx5 Paid To Account',
        'Last Payment Verified Date',
        // Documents (up to 3)
        'Doc1 Name', 'Doc1 Current Status', 'Doc1 Charge', 'Doc1 Paid', 'Doc1 Requested Date', 'Doc1 Request Expiry', 'Doc1 Uni Dispatched Date', 'Doc1 Dispatch Received Date', 'Doc1 Center Dispatched Date', 'Doc1 Center Received Date',
        'Doc2 Name', 'Doc2 Current Status', 'Doc2 Charge', 'Doc2 Paid', 'Doc2 Requested Date', 'Doc2 Request Expiry', 'Doc2 Uni Dispatched Date', 'Doc2 Dispatch Received Date', 'Doc2 Center Dispatched Date', 'Doc2 Center Received Date',
        'Doc3 Name', 'Doc3 Current Status', 'Doc3 Charge', 'Doc3 Paid', 'Doc3 Requested Date', 'Doc3 Request Expiry', 'Doc3 Uni Dispatched Date', 'Doc3 Dispatch Received Date', 'Doc3 Center Dispatched Date', 'Doc3 Center Received Date',
        'Doc4 Name', 'Doc4 Current Status', 'Doc4 Charge', 'Doc4 Paid', 'Doc4 Requested Date', 'Doc4 Request Expiry', 'Doc4 Uni Dispatched Date', 'Doc4 Dispatch Received Date', 'Doc4 Center Dispatched Date', 'Doc4 Center Received Date',
      ];

      const rows = enriched.map((item, rowIdx) => {
        const { s, pay, docs } = item;
        const txs = pay?.transactions || [];
        const verifiedTxs = txs.filter(t => t.verificationStatus === 'verified' && t.verifiedAt);
        const lastVerifiedDate = verifiedTxs.length > 0
          ? fmtDate(verifiedTxs.sort((a,b) => new Date(b.verifiedAt) - new Date(a.verifiedAt))[0].verifiedAt)
          : '';

        const txCols = [];
        for (let i = 0; i < 5; i++) {
          const t = txs[i];
          txCols.push(
            t ? fmtAmt(t.amount)      : '',
            t ? t.mode || ''          : '',
            t ? t.utrRef || ''        : '',
            t ? fmtDate(t.paidAt)     : '',
            t ? fmtDate(t.verifiedAt) : '',
            t ? (t.verificationStatus || '') : '',
            t ? (t.paidToAccountLabel || '') : '',
          );
        }

        const docCols = [];
        for (let i = 0; i < 4; i++) {
          const d = docs[i];
          const docExpiry = (() => {
            if (!d?.createdAt) return '';
            const exp = new Date(d.createdAt);
            exp.setDate(exp.getDate() + 25);
            return fmtDate(exp);
          })();
          docCols.push(
            d ? d.name || ''                       : '',
            d ? (d.status || '').replace(/_/g,' ') : '',
            d ? fmtAmt(d.chargeFee)                : '',
            d ? fmtAmt(d.totalPaid)                : '',
            d ? fmtDate(d.createdAt)               : '',
            d ? docExpiry                          : '',
            (() => {
              if (!d) return '';
              const hist = d.statusHistory || [];
              const entry = hist.find(h => h.status === 'University_Dispatched');
              return entry?.at ? fmtDate(entry.at) : fmtDate(d.courierInfo?.dispatchDate);
            })(),
            (() => {
              if (!d) return '';
              const hist = d.statusHistory || [];
              const entry = hist.find(h => h.status === 'Dispatch_Received');
              return entry?.at ? fmtDate(entry.at) : '';
            })(),
            d ? fmtDate(d.centerCourierInfo?.dispatchDate || '') : '',
            d ? fmtDate(d.deliveredAt || (d.status === 'Delivered' ? d.updatedAt : '')) : '',
          );
        }

        return [
          String(rowIdx + 1),
          s.name || '', s.fatherName || '', s.motherName || '',
          fmtDate(s.dob), s.gender || '', s.phone || '', s.email || '',
          s.aadharNumber || '', s.address || '',
          s.courseName || '', s.courseYear || '',
          s.university?.name || s.universityName || '',
          s.center?.name || '', s.counselor?.name || '',
          STATUS_LABELS[s.applicationStatus] || s.applicationStatus || '',
          s.enrollmentNumber || '',
          getSubmittedDate(s), 
          (() => {
            const at = firstSubmittedAt(s);
            if (!at) return '';
            const exp = new Date(at);
            exp.setDate(exp.getDate() + 16);
            return fmtDate(exp);
          })(),                                  // ← new value
          s.tenth_percent || '', s.tenth_year || '', s.tenth_board || '',
          s.twelfth_percent || '', s.twelfth_year || '', s.twelfth_board || '',
          // Fee
          fmtAmt(pay?.totalFee), fmtAmt(pay?.discount), fmtAmt(pay?.netFee),
          fmtAmt(pay?.paidAmount), fmtAmt(pay?.dueAmount),
          // Transactions
          ...txCols,
          lastVerifiedDate,
          // Docs
          ...docCols,
        ];
      });

      const escape = v => `"${String(v).replace(/"/g, '""')}"`;
      const csv = [headers, ...rows].map(r => r.map(escape).join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      const suffix     = centerF !== 'all' ? `_${centers.find(c=>c._id===centerF)?.name||'center'}` : '';
      const dateSuffix = dateFrom || dateTo ? `_${dateFrom||''}to${dateTo||''}` : '';
      a.download = `students${suffix}${dateSuffix}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`CSV downloaded — ${enriched.length} student${enriched.length > 1 ? 's' : ''}`);
      setCsvOpen(false);
    } catch(e) { toast.error('Export failed: ' + e.message); }
    finally { setCsvLoading(false); }
  }

  async function addStudent() {
    if (!form.name || !form.center || !form.counselor) return toast.error('Name, center and counselor required');
    setSaving(true);
    try {
      await studentsApi.create(form);
      toast.success('Student added'); setAddOpen(false);
      setForm({ name:'', phone:'', email:'', courseName:'', courseYear:'', center:'', counselor:'' });
      load();
    } catch(e) { toast.error(e.message); } finally { setSaving(false); }
  }

  function updateExisting(section, key, value) {
    setExistingForm(prev => ({
      ...prev,
      [section]: { ...prev[section], [key]: value },
    }));
  }

  function updateExistingDoc(index, key, value) {
    setExistingForm(prev => ({
      ...prev,
      documents: prev.documents.map((doc, i) => i === index ? { ...doc, [key]: value } : doc),
    }));
  }

  function addExistingDocRow() {
    setExistingForm(prev => ({
      ...prev,
      documents: [...prev.documents, { name: '', type: 'Academic', status: 'Requested', requestType: 'Hard Copy', chargeFee: '', note: '', file: null }],
    }));
  }

  function removeExistingDocRow(index) {
    setExistingForm(prev => ({
      ...prev,
      documents: prev.documents.filter((_, i) => i !== index),
    }));
  }

  function openExistingAdmission() {
    setExistingForm(emptyExistingForm());
    setExistingCenterSearch('');
    setExistingOpen(true);
  }

  async function saveExistingAdmission() {
    const selectedCenter = centers.find(c => c._id === existingForm.student.center);
    const selectedCounselor = existingForm.student.counselor || selectedCenter?.assignedCounselor?._id || selectedCenter?.assignedCounselor || '';
    if (!existingForm.student.name || !existingForm.student.center) return toast.error('Student name and center are required');
    if (!selectedCounselor) return toast.error('Selected center has no counselor. Assign counselor first.');
    if (existingForm.student.applicationStatus === 'Enrolled' && !existingForm.student.enrollmentNumber) {
      return toast.error('Enrollment number is required for enrolled student');
    }

    const details = {
      student: { ...existingForm.student, counselor: selectedCounselor },
      fee: existingForm.fee,
      transaction: existingForm.transaction,
      documents: existingForm.documents.map(({ file, ...doc }) => doc),
    };
    const fd = new FormData();
    fd.append('details', JSON.stringify(details));
    existingForm.documents.forEach((doc, index) => {
      if (doc.file) fd.append(`documentFile_${index}`, doc.file);
    });

    setExistingSaving(true);
    try {
      const created = await studentsApi.createExistingAdmission(fd);
      toast.success('Existing admission added');
      setExistingOpen(false);
      setExistingForm(emptyExistingForm());
      load();
      navigate(`/students/${created._id}`);
    } catch(e) { toast.error(e.message); }
    finally { setExistingSaving(false); }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold flex items-center gap-2">
          Students ({studentsTotal})
          {loading && (
            <span className="flex items-center gap-1.5 text-xs font-normal text-slate-400">
              <Loader2 className="h-3 w-3 animate-spin"/>Loading…
            </span>
          )}
          {someSelected && <span className="ml-2 text-sm font-normal text-indigo-600">{selected.size} selected</span>}
        </h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={openCsvDialog}>
            <Download className="h-4 w-4 mr-1"/>CSV
          </Button>
          {isAdmin && (
            <>
              <Button variant="outline" size="sm" onClick={openExistingAdmission}>
                <FileText className="h-4 w-4 mr-1"/>Add Existing Admission
              </Button>
              <Button size="sm" onClick={() => setAddOpen(true)}><Plus className="h-4 w-4 mr-1"/>Add Student</Button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9 pr-9" placeholder="Search name, phone, email, enrollment, university..." value={search}
            onChange={e => setSearch(e.target.value)} />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <Select value={statusF} onValueChange={setStatusF}>
          <SelectTrigger className="w-44"><SelectValue placeholder="All Statuses" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            {ALL_STATUSES.map(s => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}
          </SelectContent>
        </Select>
        {isAdmin && (
          <Select value={centerF} onValueChange={setCenterF}>
            <SelectTrigger className="w-40"><SelectValue placeholder="All Centers" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Centers</SelectItem>
              {centers.map(c => <SelectItem key={c._id} value={c._id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        <div className="flex items-center gap-2" title="Filter by the date the admission was first submitted">
          <span className="whitespace-nowrap text-xs font-medium text-muted-foreground">Submitted</span>
          <Input type="date" className="w-36" aria-label="Submitted from" value={submittedFrom}
            max={submittedTo || undefined} onChange={e => setSubmittedFrom(e.target.value)} />
          <span className="text-xs text-muted-foreground">to</span>
          <Input type="date" className="w-36" aria-label="Submitted to" value={submittedTo}
            min={submittedFrom || undefined} onChange={e => setSubmittedTo(e.target.value)} />
          {(submittedFrom || submittedTo) && (
            <button
              type="button"
              aria-label="Clear submitted date filter"
              onClick={() => { setSubmittedFrom(''); setSubmittedTo(''); }}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Select All bar */}
      {!loading && students.length > 0 && (
        <div className="flex items-center gap-3 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
          <button onClick={toggleAll} className="flex items-center gap-2 text-sm text-slate-600 hover:text-indigo-600 transition-colors">
            {allSelected
              ? <CheckSquare className="h-4 w-4 text-indigo-600"/>
              : <Square className="h-4 w-4"/>}
            {allSelected ? 'Deselect page' : 'Select page'}
          </button>
          {someSelected && (
            <>
              <span className="text-xs text-slate-400">|</span>
              <span className="text-xs text-slate-500">{selected.size} of {students.length} on this page selected for CSV</span>
              <button onClick={() => setSelected(new Set())} className="ml-auto text-xs text-slate-400 hover:text-red-500 flex items-center gap-1">
                <X className="h-3 w-3"/>Clear
              </button>
            </>
          )}
          {!someSelected && <span className="text-xs text-slate-400 ml-2">Select students for CSV, or leave unselected to export all</span>}
        </div>
      )}

      {loading ? (
        <div className="flex h-48 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground"/></div>
      ) : students.length === 0 ? (
        <div className="text-center py-16 border border-dashed rounded-lg">
          <GraduationCap className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
          <p className="text-muted-foreground">No students found</p>
        </div>
      ) : (
        <div className="space-y-2">
          {students.map(s => (
            <Card key={s._id}
              className={`transition-colors cursor-pointer ${selected.has(s._id) ? 'border-indigo-400 bg-indigo-50/30' : 'hover:border-primary/50'}`}>
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={e => { e.stopPropagation(); toggleOne(s._id); }}
                    className="flex-shrink-0 text-slate-300 hover:text-indigo-500 transition-colors"
                  >
                    {selected.has(s._id)
                      ? <CheckSquare className="h-4 w-4 text-indigo-600"/>
                      : <Square className="h-4 w-4"/>}
                  </button>
                  {isAdmin && (
                    <>
                      <button
                        onClick={e => { e.stopPropagation(); openTransfer(s); }}
                        className="flex-shrink-0 text-slate-300 hover:text-indigo-600 transition-colors p-1"
                        title="Transfer student to another center"
                      >
                        <ArrowRightLeft className="h-4 w-4"/>
                      </button>
                      <button
                        onClick={e => { e.stopPropagation(); setDeleteStudent(s); setDeleteOpen(true); }}
                        className="flex-shrink-0 text-slate-300 hover:text-red-500 transition-colors p-1"
                        title="Delete student"
                      >
                        <Trash2 className="h-4 w-4"/>
                      </button>
                    </>
                  )}
                  <div className="flex-1 min-w-0 flex items-center justify-between gap-3"
                    onClick={() => navigate(`/students/${s._id}`)}>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium">{s.name}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[s.applicationStatus] || 'bg-gray-100 text-gray-700'}`}>
                          {STATUS_LABELS[s.applicationStatus] || s.applicationStatus}
                        </span>
                        {s.enrollmentNumber && <span className="text-xs font-mono text-emerald-700 font-medium bg-emerald-50 px-2 py-0.5 rounded">{s.enrollmentNumber}</span>}
                        {s.enrollmentNumberChecked && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            <CheckCircle2 className="h-3 w-3"/>Enrollment Checked
                          </span>
                        )}
                      </div>
                      <div className="flex gap-3 mt-0.5 text-xs text-muted-foreground flex-wrap">
                        {s.center?.name    && <span>{s.center.name}</span>}
                        {s.counselor?.name && <span>· {s.counselor.name}</span>}
                        {s.courseName      && <span>· {s.courseName} {s.courseYear}</span>}
                        {s.phone           && <span>· {s.phone}</span>}
                        {getSubmittedDate(s) && <span>· Submitted {getSubmittedDate(s)}</span>}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <PagerBar page={page} pages={pages} total={studentsTotal} loading={loading} onPage={setPage} />

      {/* ── CSV Export Dialog ────────────────────────────────── */}
      <Dialog open={csvOpen} onOpenChange={v => { setCsvOpen(v); if (!v) { setDateFrom(''); setDateTo(''); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="h-4 w-4"/>Export CSV
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm space-y-1">
              <div className="font-medium text-slate-700">Students to export:</div>
              <div className="text-slate-500">
                {csvTotal === undefined
                  ? <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin"/>Counting students…</span>
                  : csvTotal === null
                    ? <span>All students matching the current filters</span>
                    : <span>
                        <b className={csvTotal > 0 ? 'text-indigo-600' : 'text-red-600'}>{csvTotal}</b> student{csvTotal === 1 ? '' : 's'} will be downloaded
                        {selected.size > 0 && <span className="text-slate-400"> (from {selected.size} selected)</span>}
                      </span>}
              </div>
              {centerF !== 'all' && <div className="text-xs text-slate-400">Center: {centers.find(c=>c._id===centerF)?.name}</div>}
              {statusF !== 'all' && <div className="text-xs text-slate-400">Status: {STATUS_LABELS[statusF]}</div>}
              {(dateFrom || dateTo) && <div className="text-xs text-slate-400">Submitted: {dateFrom ? fmtDate(`${dateFrom}T00:00:00`) : 'Start'} to {dateTo ? fmtDate(`${dateTo}T00:00:00`) : 'Today'}</div>}
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                Filter by Admission Submitted Date <span className="text-slate-400 font-normal normal-case">(optional)</span>
              </Label>
              <p className="text-xs text-slate-400 mt-0.5 mb-2">Only students whose admission was first submitted in this date range will be downloaded.</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs text-slate-500">From</Label>
                  <Input type="date" className="mt-1 h-9" value={dateFrom} max={dateTo || undefined} onChange={e => setDateFrom(e.target.value)}/>
                </div>
                <div>
                  <Label className="text-xs text-slate-500">To</Label>
                  <Input type="date" className="mt-1 h-9" value={dateTo} min={dateFrom || undefined} onChange={e => setDateTo(e.target.value)}/>
                </div>
              </div>
              {(dateFrom || dateTo) && (
                <button onClick={() => { setDateFrom(''); setDateTo(''); }} className="mt-1.5 text-xs text-red-400 hover:text-red-600 flex items-center gap-1">
                  <X className="h-3 w-3"/>Clear date filter
                </button>
              )}
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5 text-xs text-emerald-700 space-y-1">
              <div className="font-semibold">CSV includes:</div>
              <div>✓ Student details (name, DOB, phone, address, marks…)</div>
              <div>✓ Submitted Date (when application was first submitted)</div>
              <div>✓ Fee summary (total, paid, due, discount)</div>
              <div>✓ All payment transactions (amount, mode, UTR, dates)</div>
              <div>✓ Last payment verified date</div>
              <div>✓ Document requests (name, status, charge, paid)</div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCsvOpen(false)}>Cancel</Button>
            <Button onClick={doExportCSV} disabled={csvLoading || csvTotal === 0} className="bg-indigo-600 hover:bg-indigo-700">
              {csvLoading ? <><Loader2 className="h-4 w-4 mr-1.5 animate-spin"/>Preparing…</> : <><Download className="h-4 w-4 mr-1.5"/>Download CSV{csvTotal ? ` (${csvTotal})` : ''}</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Transfer Student Dialog */}
      <Dialog open={transferOpen} onOpenChange={v => { setTransferOpen(v); if (!v) { setTransferStudent(null); setTransferCenterId(''); setTransferNote(''); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4"/>Transfer Student Center
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="font-semibold text-slate-800">{transferStudent?.name}</div>
              <div className="mt-1 text-sm text-slate-500">
                Current: <span className="font-medium text-slate-700">{transferStudent?.center?.name || 'No center'}</span>
                {transferStudent?.counselor?.name && <span> · {transferStudent.counselor.name}</span>}
              </div>
              {transferStudent?.enrollmentNumber && (
                <div className="mt-1 text-xs font-mono text-emerald-700">{transferStudent.enrollmentNumber}</div>
              )}
            </div>

            <div>
              <Label>New Center *</Label>
              <div className="relative mt-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  className="pl-9"
                  value={transferCenterSearch}
                  onChange={e => setTransferCenterSearch(e.target.value)}
                  placeholder="Search center name, city, counselor..."
                />
              </div>
              <Select value={transferCenterId} onValueChange={setTransferCenterId}>
                <SelectTrigger className="mt-2"><SelectValue placeholder="Select target center..." /></SelectTrigger>
                <SelectContent>
                  {centers.filter(c => {
                    const q = transferCenterSearch.trim().toLowerCase();
                    if (!q) return true;
                    return [c.name, c.city, c.state, c.assignedCounselor?.name]
                      .some(v => String(v || '').toLowerCase().includes(q));
                  }).map(c => {
                    const current = String(c._id) === String(transferStudent?.center?._id || transferStudent?.center);
                    return (
                      <SelectItem key={c._id} value={c._id} disabled={current}>
                        {c.name}{current ? ' (Current)' : ''}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {transferCenterId && (
              <div className={`rounded-xl border px-4 py-3 text-sm ${transferTargetCenter?.assignedCounselor ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'}`}>
                New counselor: <span className="font-semibold">{transferTargetCenter?.assignedCounselor?.name || 'No counselor assigned'}</span>
              </div>
            )}

            <div>
              <Label>Note</Label>
              <Input
                className="mt-1"
                value={transferNote}
                onChange={e => setTransferNote(e.target.value)}
                placeholder="Optional reason for transfer"
              />
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
              This will move the student, fee payment record, document requests, and document inventory to the new center and its assigned counselor.
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferOpen(false)}>Cancel</Button>
            <Button onClick={handleTransfer} disabled={transferLoading || !transferCenterId || !transferTargetCenter?.assignedCounselor} className="bg-indigo-600 hover:bg-indigo-700">
              {transferLoading && <Loader2 className="h-4 w-4 mr-1 animate-spin"/>}
              Transfer Student
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Student Dialog */}
      {/* ── Delete Confirm Dialog ─────────────────────────── */}
      <Dialog open={existingOpen} onOpenChange={setExistingOpen}>
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-4 w-4"/>Add Existing Admission
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="md:col-span-2"><Label>Student Name *</Label><Input value={existingForm.student.name} onChange={e => updateExisting('student', 'name', e.target.value)} /></div>
              <div><Label>Phone</Label><Input value={existingForm.student.phone} onChange={e => updateExisting('student', 'phone', e.target.value)} /></div>
              <div><Label>Email</Label><Input value={existingForm.student.email} onChange={e => updateExisting('student', 'email', e.target.value)} /></div>
              <div><Label>Father Name</Label><Input value={existingForm.student.fatherName} onChange={e => updateExisting('student', 'fatherName', e.target.value)} /></div>
              <div><Label>Mother Name</Label><Input value={existingForm.student.motherName} onChange={e => updateExisting('student', 'motherName', e.target.value)} /></div>
              <div><Label>Date of Birth</Label><Input type="date" value={existingForm.student.dob} onChange={e => updateExisting('student', 'dob', e.target.value)} /></div>
              <div>
                <Label>Gender</Label>
                <Select value={existingForm.student.gender || 'none'} onValueChange={v => updateExisting('student', 'gender', v === 'none' ? '' : v)}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not Set</SelectItem>
                    <SelectItem value="Male">Male</SelectItem>
                    <SelectItem value="Female">Female</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="md:col-span-2"><Label>Address</Label><Input value={existingForm.student.address} onChange={e => updateExisting('student', 'address', e.target.value)} /></div>
              <div><Label>Aadhaar Number</Label><Input value={existingForm.student.aadharNumber} onChange={e => updateExisting('student', 'aadharNumber', e.target.value)} /></div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div>
                <Label>Center *</Label>
                <div className="relative mt-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    className="h-9 pl-8"
                    placeholder="Search center, city, counselor..."
                    value={existingCenterSearch}
                    onChange={e => setExistingCenterSearch(e.target.value)}
                  />
                </div>
                <Select value={existingForm.student.center} onValueChange={v => {
                  const c = centers.find(row => row._id === v);
                  updateExisting('student', 'center', v);
                  updateExisting('student', 'counselor', c?.assignedCounselor?._id || c?.assignedCounselor || '');
                }}>
                  <SelectTrigger className="mt-2"><SelectValue placeholder="Select center" /></SelectTrigger>
                  <SelectContent>
                    {(() => {
                      const q = existingCenterSearch.trim().toLowerCase();
                      const matched = centers.filter(c => !q || [c.name, c.organisationName, c.city, c.state, c.assignedCounselor?.name]
                        .some(v => String(v || '').toLowerCase().includes(q)));
                      if (matched.length === 0) {
                        return <div className="px-2 py-3 text-center text-xs text-muted-foreground">No centers found</div>;
                      }
                      return matched.map(c => (
                        <SelectItem key={c._id} value={c._id}>
                          {c.name}{c.city ? ` · ${c.city}` : ''}
                        </SelectItem>
                      ));
                    })()}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Counselor</Label>
                <Select value={existingForm.student.counselor || 'auto'} onValueChange={v => updateExisting('student', 'counselor', v === 'auto' ? '' : v)}>
                  <SelectTrigger><SelectValue placeholder="Auto from center" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto from center</SelectItem>
                    {counselors.map(c => <SelectItem key={c._id} value={c._id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>University</Label>
                <Select value={existingForm.student.university || 'none'} onValueChange={v => updateExisting('student', 'university', v === 'none' ? '' : v)}>
                  <SelectTrigger><SelectValue placeholder="Select university" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not Set</SelectItem>
                    {universities.map(u => <SelectItem key={u._id} value={u._id}>{u.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Current Flow Status</Label>
                <Select value={existingForm.student.applicationStatus} onValueChange={v => updateExisting('student', 'applicationStatus', v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Submitted">Submitted</SelectItem>
                    <SelectItem value="Counselor_Approved">Counselor Approved</SelectItem>
                    <SelectItem value="Sent_To_University">Sent To University</SelectItem>
                    <SelectItem value="Enrolled">Enrolled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div><Label>Course</Label><Input value={existingForm.student.courseName} onChange={e => updateExisting('student', 'courseName', e.target.value)} /></div>
              <div><Label>Session / Year</Label><Input value={existingForm.student.courseYear} onChange={e => updateExisting('student', 'courseYear', e.target.value)} /></div>
              <div><Label>Enrollment Number</Label><Input value={existingForm.student.enrollmentNumber} onChange={e => updateExisting('student', 'enrollmentNumber', e.target.value)} /></div>
              <label className="flex items-end gap-2 text-sm text-slate-600 pb-2">
                <input type="checkbox" checked={existingForm.student.enrollmentNumberChecked} onChange={e => updateExisting('student', 'enrollmentNumberChecked', e.target.checked)} />
                Mark enrollment checked
              </label>
              <div><Label>10th %</Label><Input value={existingForm.student.tenth_percent} onChange={e => updateExisting('student', 'tenth_percent', e.target.value)} /></div>
              <div><Label>10th Year</Label><Input value={existingForm.student.tenth_year} onChange={e => updateExisting('student', 'tenth_year', e.target.value)} /></div>
              <div><Label>12th %</Label><Input value={existingForm.student.twelfth_percent} onChange={e => updateExisting('student', 'twelfth_percent', e.target.value)} /></div>
              <div><Label>12th Year</Label><Input value={existingForm.student.twelfth_year} onChange={e => updateExisting('student', 'twelfth_year', e.target.value)} /></div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <div><Label>Total Fee</Label><Input type="number" value={existingForm.fee.totalFee} onChange={e => updateExisting('fee', 'totalFee', e.target.value)} /></div>
              <div><Label>Discount</Label><Input type="number" value={existingForm.fee.discount} onChange={e => updateExisting('fee', 'discount', e.target.value)} /></div>
              <div><Label>Approved Paid Amount</Label><Input type="number" value={existingForm.transaction.amount} onChange={e => updateExisting('transaction', 'amount', e.target.value)} /></div>
              <div>
                <Label>Mode</Label>
                <Select value={existingForm.transaction.mode} onValueChange={v => updateExisting('transaction', 'mode', v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label>UTR</Label><Input value={existingForm.transaction.utrRef} onChange={e => updateExisting('transaction', 'utrRef', e.target.value)} /></div>
              <div><Label>Paid Date</Label><Input type="date" value={existingForm.transaction.paidAt} onChange={e => updateExisting('transaction', 'paidAt', e.target.value)} /></div>
              <div><Label>Verified Date</Label><Input type="date" value={existingForm.transaction.verifiedAt} onChange={e => updateExisting('transaction', 'verifiedAt', e.target.value)} /></div>
              <div>
                <Label>Paid To Account</Label>
                <Select value={existingForm.transaction.paidToAccount || 'none'} onValueChange={v => {
                  const acc = paymentAccounts.find(a => a._id === v);
                  updateExisting('transaction', 'paidToAccount', v === 'none' ? '' : v);
                  updateExisting('transaction', 'paidToAccountLabel', acc?.displayName || acc?.accountName || acc?.upiId || '');
                }}>
                  <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not Set</SelectItem>
                    {paymentAccounts.map(a => <SelectItem key={a._id} value={a._id}>{a.displayName || a.accountName || a.upiId || 'Account'}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="md:col-span-2"><Label>Payment Note</Label><Input value={existingForm.transaction.note} onChange={e => updateExisting('transaction', 'note', e.target.value)} /></div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">Certificates / Marksheets / Documents</Label>
                <Button type="button" variant="outline" size="sm" onClick={addExistingDocRow}><Plus className="h-4 w-4 mr-1"/>Add Document</Button>
              </div>
              {existingForm.documents.length === 0 && (
                <div className="rounded-lg border border-dashed border-slate-200 px-4 py-5 text-center text-sm text-slate-500">
                  No document will be added unless you add a document row.
                </div>
              )}
              {existingForm.documents.map((doc, index) => (
                <div key={index} className="grid grid-cols-1 md:grid-cols-12 gap-2 rounded-lg border border-slate-200 p-3">
                  <div className="md:col-span-3"><Label>Name</Label><Input value={doc.name} onChange={e => updateExistingDoc(index, 'name', e.target.value)} /></div>
                  <div className="md:col-span-2"><Label>Type</Label><Input value={doc.type} onChange={e => updateExistingDoc(index, 'type', e.target.value)} /></div>
                  <div className="md:col-span-2">
                    <Label>Status</Label>
                    <Select value={doc.status} onValueChange={v => updateExistingDoc(index, 'status', v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Requested">Requested</SelectItem>
                        <SelectItem value="Sent_To_University">Sent To University</SelectItem>
                        <SelectItem value="Dispatch_Received">Inventory Received</SelectItem>
                        <SelectItem value="Payment_Verified">Payment Verified</SelectItem>
                        <SelectItem value="Dispatched">Dispatched</SelectItem>
                        <SelectItem value="Delivered">Delivered</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="md:col-span-2"><Label>Charge</Label><Input type="number" value={doc.chargeFee} onChange={e => updateExistingDoc(index, 'chargeFee', e.target.value)} /></div>
                  <div className="md:col-span-2">
                    <Label>Upload</Label>
                    <label className="mt-0 flex h-10 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-sm text-slate-500">
                      <Upload className="h-4 w-4"/>
                      <span className="truncate">{doc.file?.name || 'Choose file'}</span>
                      <input type="file" className="hidden" onChange={e => updateExistingDoc(index, 'file', e.target.files?.[0] || null)} />
                    </label>
                  </div>
                  <div className="md:col-span-1 flex items-end justify-end">
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeExistingDocRow(index)}><Trash2 className="h-4 w-4 text-red-500"/></Button>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <Label>Admin Note</Label>
              <Textarea className="mt-1" value={existingForm.student.note} onChange={e => updateExisting('student', 'note', e.target.value)} placeholder="Optional note for history" />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setExistingOpen(false)}>Cancel</Button>
            <Button onClick={saveExistingAdmission} disabled={existingSaving} className="bg-indigo-600 hover:bg-indigo-700">
              {existingSaving && <Loader2 className="h-4 w-4 mr-1 animate-spin"/>}
              Save Existing Admission
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={v => { setDeleteOpen(v); if (!v) setDeleteStudent(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-4 w-4"/>Delete Student Record
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              <p className="text-sm font-bold text-red-700">{deleteStudent?.name}</p>
              {deleteStudent?.phone && <p className="text-xs text-red-500 mt-0.5">{deleteStudent.phone}</p>}
              {deleteStudent?.courseName && <p className="text-xs text-red-500">{deleteStudent.courseName} {deleteStudent.courseYear}</p>}
              {deleteStudent?.center?.name && <p className="text-xs text-red-500">Center: {deleteStudent.center.name}</p>}
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 space-y-1.5">
              <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">Following will be permanently deleted:</p>
              <div className="space-y-1 text-xs text-slate-600">
                <div className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-red-400 flex-shrink-0"/>Student profile & application data</div>
                <div className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-red-400 flex-shrink-0"/>All fee payment records & transactions</div>
                <div className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-red-400 flex-shrink-0"/>All document requests & payments</div>
                <div className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-red-400 flex-shrink-0"/>Status history & audit trail</div>
              </div>
            </div>
            <p className="text-xs text-red-600 font-semibold">⚠ This action cannot be undone.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button onClick={handleDelete} disabled={deleteLoading} className="bg-red-600 hover:bg-red-700">
              {deleteLoading && <Loader2 className="h-4 w-4 mr-1 animate-spin"/>}
              <Trash2 className="h-4 w-4 mr-1"/>Delete Permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Student Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Add Student</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><Label>Full Name *</Label><Input value={form.name} onChange={e=>setForm(p=>({...p,name:e.target.value}))} /></div>
            <div><Label>Phone</Label><Input value={form.phone} onChange={e=>setForm(p=>({...p,phone:e.target.value}))} /></div>
            <div><Label>Email</Label><Input value={form.email} onChange={e=>setForm(p=>({...p,email:e.target.value}))} /></div>
            <div><Label>Course</Label><Input value={form.courseName} onChange={e=>setForm(p=>({...p,courseName:e.target.value}))} /></div>
            <div><Label>Year / Batch</Label><Input value={form.courseYear} onChange={e=>setForm(p=>({...p,courseYear:e.target.value}))} /></div>
            <div>
              <Label>Center *</Label>
              <Select value={form.center} onValueChange={v=>setForm(p=>({...p,center:v}))}>
                <SelectTrigger><SelectValue placeholder="Select…"/></SelectTrigger>
                <SelectContent>{centers.map(c=><SelectItem key={c._id} value={c._id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Counselor *</Label>
              <Select value={form.counselor} onValueChange={v=>setForm(p=>({...p,counselor:v}))}>
                <SelectTrigger><SelectValue placeholder="Select…"/></SelectTrigger>
                <SelectContent>{counselors.map(c=><SelectItem key={c._id} value={c._id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={()=>setAddOpen(false)}>Cancel</Button>
            <Button onClick={addStudent} disabled={saving}>{saving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Add Student</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
