import { useEffect, useState } from 'react';
import { CreditCard, KeyRound, Landmark, Loader2, Pencil, Plus, ToggleLeft, ToggleRight, Trash2, UserCog } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { phdBanksApi, phdLoginsApi } from '@/lib/api';
import { PHD_ROLES, phdRoleLabel } from '@/lib/phd';

const EMPTY_BANK = { label: '', mode: 'Bank Transfer', upiId: '', upiName: '', bankName: '', accountHolder: '', accountNumber: '', ifscCode: '', branch: '' };

function bankProblem(b) {
  if (!b.label.trim()) return 'Write a name for this bank';
  if (!b.mode) return 'Select UPI or Bank Transfer';
  if (b.mode === 'UPI' && !b.upiId.trim()) return 'UPI ID required';
  if (b.mode === 'Bank Transfer' && !b.bankName.trim()) return 'Bank name required';
  if (b.mode === 'Bank Transfer' && !b.accountNumber.trim()) return 'Account number required';
  return '';
}

function Field({ id, label, className = '', ...props }) {
  return (
    <div className={className}>
      <Label htmlFor={id} className="text-xs font-semibold text-slate-600">{label}</Label>
      <Input id={id} className="mt-1 h-10 border-slate-200" {...props} />
    </div>
  );
}

const EMPTY_LOGIN = { name: '', email: '', password: '', role: PHD_ROLES[0].value };

function loginProblem(l) {
  if (!l.name.trim()) return 'Write the name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(l.email.trim())) return 'Enter a valid email';
  if (l.password.length < 6) return 'Password must be at least 6 characters';
  return '';
}

// PhD Logins: the logins of the PhD team. They are made here only (the regular Settings neither lists nor makes them)
// and they work only in the PhD flow.
function PhdLogins() {
  const [logins, setLogins] = useState(null);   // null while the first load runs
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_LOGIN });
  const [pwdFor, setPwdFor] = useState(null);   // the login whose password is being reset
  const [pwd, setPwd] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key, v) => setForm(p => ({ ...p, [key]: v }));
  const reload = () => setTick(t => t + 1);

  useEffect(() => {
    let alive = true;
    phdLoginsApi.list()
      .then(list => { if (alive) setLogins(list || []); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading PhD logins'); setLogins(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);

  async function create() {
    const problem = loginProblem(form);
    if (problem) return toast.error(problem);
    setSaving(true);
    try {
      await phdLoginsApi.create({ ...form, name: form.name.trim(), email: form.email.trim() });
      toast.success(phdRoleLabel(form.role) + ' login made');
      setOpen(false);
      reload();
    } catch (e) { toast.error(e.message || 'Could not make the login'); }
    finally { setSaving(false); }
  }
  async function resetPassword() {
    if (pwd.length < 6) return toast.error('Password must be at least 6 characters');
    setSaving(true);
    try { await phdLoginsApi.resetPassword(pwdFor._id, pwd); toast.success('Password changed for ' + pwdFor.name); setPwdFor(null); }
    catch (e) { toast.error(e.message || 'Could not change the password'); }
    finally { setSaving(false); }
  }
  async function toggle(login) {
    try {
      await phdLoginsApi.toggle(login._id);
      toast.success(login.isActive ? 'Switched off: ' + login.name + ' can no longer sign in' : 'Switched on');
      reload();
    } catch (e) { toast.error(e.message || 'Could not change'); }
  }
  async function remove(login) {
    if (!confirm('Delete the login of "' + login.name + '"? They will not be able to sign in.')) return;
    try { await phdLoginsApi.remove(login._id); toast.success('Login deleted'); reload(); }
    catch (e) { toast.error(e.message || 'Could not delete'); }
  }

  return (
    <>
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base"><UserCog className="h-4 w-4 text-teal-700" />PhD Logins</CardTitle>
            <Button size="sm" onClick={() => { setForm({ ...EMPTY_LOGIN }); setOpen(true); }} className="bg-teal-700 text-white hover:bg-teal-800"><Plus className="mr-1 h-4 w-4" />Add PhD Login</Button>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Logins of the PhD team. They are made only here and they open only the PhD pages: regular admissions are closed to them.
            A PhD Coordinator checks the PhD admissions of every centre; a PhD Accountant checks the payments and approves them for the university; PhD Inventory keeps the demands, deliverables and letters.
          </p>
        </CardHeader>
        <CardContent className="space-y-2">
          {!logins ? (
            <div className="flex h-24 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-teal-600" /></div>
          ) : logins.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center">
              <p className="text-sm font-semibold text-slate-600">No PhD login yet</p>
              <p className="mt-1 text-xs text-slate-400">Add a PhD Coordinator to start.</p>
            </div>
          ) : logins.map(login => (
            <div key={login._id} className={'flex flex-col gap-2 rounded-lg border border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between ' + (login.isActive ? 'bg-white' : 'bg-slate-50 opacity-70')}>
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white">{login.name?.charAt(0)?.toUpperCase() || '?'}</div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-800">{login.name}</span>
                    <span className="rounded bg-teal-50 px-1.5 py-0.5 text-xs font-medium text-teal-700">{phdRoleLabel(login.role)}</span>
                    {!login.isActive && <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-600">Off</span>}
                  </div>
                  <div className="mt-0.5 break-all text-xs text-slate-500">{login.email}<span className="text-slate-400"> · All centres</span></div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button size="sm" variant="ghost" onClick={() => toggle(login)} aria-pressed={login.isActive}
                  className={'h-8 px-2 text-xs font-medium ' + (login.isActive ? 'text-green-600 hover:text-green-700' : 'text-slate-400 hover:text-slate-600')}>
                  {login.isActive ? <ToggleRight className="mr-1 h-4 w-4" /> : <ToggleLeft className="mr-1 h-4 w-4" />}{login.isActive ? 'On' : 'Off'}
                </Button>
                <Button size="sm" variant="ghost" className="h-8 px-2 text-xs font-medium text-slate-600" onClick={() => { setPwd(''); setPwdFor(login); }}><KeyRound className="mr-1 h-3.5 w-3.5" />Reset password</Button>
                <Button size="icon" variant="ghost" className="h-8 w-8 text-red-500 hover:text-red-600" onClick={() => remove(login)} aria-label={'Delete the login of ' + login.name}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={v => { if (!saving) setOpen(v); }}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add PhD login</DialogTitle>
            <DialogDescription>This login opens only the PhD pages.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs font-semibold text-slate-600">Role *</Label>
              <Select value={form.role} onValueChange={v => set('role', v)}>
                <SelectTrigger className="mt-1 h-10 border-slate-200" aria-label="Role"><SelectValue /></SelectTrigger>
                <SelectContent>{PHD_ROLES.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
              </Select>
              <p className="mt-1 text-xs text-slate-500">{PHD_ROLES.find(r => r.value === form.role)?.about}</p>
            </div>
            <Field id="phd-login-name" label="Name *" value={form.name} onChange={e => set('name', e.target.value)} maxLength={120} autoComplete="off" />
            <Field id="phd-login-email" label="Email (used to sign in) *" type="email" value={form.email} onChange={e => set('email', e.target.value)} autoComplete="off" />
            <Field id="phd-login-password" label="Password * (at least 6 characters)" type="password" value={form.password} onChange={e => set('password', e.target.value)} autoComplete="new-password" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving} className="border-slate-200">Cancel</Button>
            <Button onClick={create} disabled={saving} className="bg-teal-700 text-white hover:bg-teal-800">
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Add PhD login
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!pwdFor} onOpenChange={v => { if (!saving && !v) setPwdFor(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset password</DialogTitle>
            <DialogDescription>{pwdFor ? pwdFor.name + ' · ' + pwdFor.email : ''}</DialogDescription>
          </DialogHeader>
          <Field id="phd-login-newpwd" label="New password * (at least 6 characters)" type="password" value={pwd} onChange={e => setPwd(e.target.value)} autoComplete="new-password" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPwdFor(null)} disabled={saving} className="border-slate-200">Cancel</Button>
            <Button onClick={resetPassword} disabled={saving} className="bg-teal-700 text-white hover:bg-teal-800">
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Change password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// PhD Settings (Admin): what the PhD flow keeps apart from the regular admissions.
// PhD logins: the PhD team's logins (see PhdLogins above).
// PhD banks: the accounts PhD payments are paid into. A list of their own, so PhD money is counted and reconciled
// separately — the same real account may be in both lists, as two records.
// embedded: shown as a tab of Admin's PhD page, which has the heading already.
export default function PhdSettingsPage({ embedded = false }) {
  const [banks, setBanks] = useState(null);   // null while the first load runs
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ ...EMPTY_BANK });
  const [saving, setSaving] = useState(false);
  const set = (key, v) => setForm(p => ({ ...p, [key]: v }));
  const reload = () => setTick(t => t + 1);

  useEffect(() => {
    let alive = true;
    phdBanksApi.listAll()
      .then(list => { if (alive) setBanks(list || []); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading PhD banks'); setBanks(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);

  function openNew() { setEditing(null); setForm({ ...EMPTY_BANK }); setOpen(true); }
  function openEdit(bank) {
    setEditing(bank);
    setForm(Object.fromEntries(Object.keys(EMPTY_BANK).map(k => [k, bank[k] || ''])));
    setOpen(true);
  }
  async function save() {
    const problem = bankProblem(form);
    if (problem) return toast.error(problem);
    setSaving(true);
    try {
      if (editing) { await phdBanksApi.update(editing._id, form); toast.success('PhD bank updated'); }
      else { await phdBanksApi.create(form); toast.success('PhD bank added'); }
      setOpen(false);
      reload();
    } catch (e) { toast.error(e.message || 'Could not save'); }
    finally { setSaving(false); }
  }
  async function toggle(bank) {
    try {
      await phdBanksApi.update(bank._id, { isActive: !bank.isActive });
      toast.success(bank.isActive ? 'Switched off: centres no longer see it' : 'Switched on');
      reload();
    } catch (e) { toast.error(e.message || 'Could not change'); }
  }
  async function remove(bank) {
    if (!confirm(`Delete the PhD bank "${bank.label}"?`)) return;
    try { await phdBanksApi.remove(bank._id); toast.success('PhD bank deleted'); reload(); }
    catch (e) { toast.error(e.message || 'Could not delete'); }
  }

  return (
    <div className="max-w-4xl space-y-5">
      {!embedded && (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-800">PhD Settings</h1>
            <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">PhD</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">Settings of the PhD flow. They are kept apart from the regular admissions.</p>
        </div>
      )}

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base"><Landmark className="h-4 w-4 text-teal-700" />PhD Banks</CardTitle>
            <Button size="sm" onClick={openNew} className="bg-teal-700 text-white hover:bg-teal-800"><Plus className="mr-1 h-4 w-4" />Add PhD Bank</Button>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Centres choose one of these when they enter a PhD payment. PhD payments are counted and reconciled only against these banks.
            If PhD uses the same bank or UPI as the regular admissions, add it here too: it is kept as a separate bank for PhD.
          </p>
        </CardHeader>
        <CardContent className="space-y-2">
          {!banks ? (
            <div className="flex h-24 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-teal-600" /></div>
          ) : banks.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center">
              <p className="text-sm font-semibold text-slate-600">No PhD bank yet</p>
              <p className="mt-1 text-xs text-slate-400">Add the bank or UPI that PhD payments are paid into.</p>
            </div>
          ) : banks.map(bank => (
            <div key={bank._id} className={`flex flex-col gap-2 rounded-lg border border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${bank.isActive ? 'bg-white' : 'bg-slate-50 opacity-70'}`}>
              <div className="flex min-w-0 items-center gap-3">
                <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${bank.mode === 'UPI' ? 'bg-blue-100' : 'bg-emerald-100'}`}>
                  <CreditCard className={`h-4 w-4 ${bank.mode === 'UPI' ? 'text-blue-600' : 'text-emerald-600'}`} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-800">{bank.label}</span>
                    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${bank.mode === 'UPI' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>{bank.mode}</span>
                    {!bank.isActive && <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-600">Off</span>}
                  </div>
                  <div className="mt-0.5 break-words text-xs text-slate-500">
                    {bank.mode === 'UPI'
                      ? <>UPI: <span className="font-mono font-medium">{bank.upiId}</span>{bank.upiName ? ` · ${bank.upiName}` : ''}</>
                      : <>{bank.bankName}{bank.accountNumber ? ` · A/C ${bank.accountNumber}` : ''}{bank.ifscCode ? ` · ${bank.ifscCode}` : ''}</>}
                    <span className="text-slate-400"> · {bank.paymentCount ? `${bank.paymentCount} PhD payment${bank.paymentCount === 1 ? '' : 's'}` : 'no payment yet'}</span>
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button size="sm" variant="ghost" onClick={() => toggle(bank)} aria-pressed={bank.isActive}
                  className={`h-8 px-2 text-xs font-medium ${bank.isActive ? 'text-green-600 hover:text-green-700' : 'text-slate-400 hover:text-slate-600'}`}>
                  {bank.isActive ? <ToggleRight className="mr-1 h-4 w-4" /> : <ToggleLeft className="mr-1 h-4 w-4" />}{bank.isActive ? 'On' : 'Off'}
                </Button>
                <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => openEdit(bank)} aria-label={`Edit ${bank.label}`}><Pencil className="h-3.5 w-3.5" /></Button>
                {/* a bank with payments stays for the record: it can only be switched off */}
                {!bank.paymentCount && (
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-red-500 hover:text-red-600" onClick={() => remove(bank)} aria-label={`Delete ${bank.label}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <PhdLogins />

      <Dialog open={open} onOpenChange={v => { if (!saving) setOpen(v); }}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit PhD bank' : 'Add PhD bank'}</DialogTitle>
            <DialogDescription>Only PhD payments are paid into it. It can be the same real account as a regular one.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field id="phd-bank-label" label="Name shown to centres *" value={form.label} onChange={e => set('label', e.target.value)} maxLength={120} />
            <div>
              <Label className="text-xs font-semibold text-slate-600">Type *</Label>
              <Select value={form.mode} onValueChange={v => set('mode', v)}>
                <SelectTrigger className="mt-1 h-10 border-slate-200" aria-label="Type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Bank Transfer">Bank account</SelectItem>
                  <SelectItem value="UPI">UPI</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.mode === 'UPI' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field id="phd-bank-upi" label="UPI ID *" value={form.upiId} onChange={e => set('upiId', e.target.value)} className="font-mono" />
                <Field id="phd-bank-upiname" label="UPI name" value={form.upiName} onChange={e => set('upiName', e.target.value)} />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field id="phd-bank-name" label="Bank name *" value={form.bankName} onChange={e => set('bankName', e.target.value)} />
                <Field id="phd-bank-holder" label="Account holder" value={form.accountHolder} onChange={e => set('accountHolder', e.target.value)} />
                <Field id="phd-bank-accno" label="Account number *" value={form.accountNumber} onChange={e => set('accountNumber', e.target.value)} inputMode="numeric" />
                <Field id="phd-bank-ifsc" label="IFSC code" value={form.ifscCode} onChange={e => set('ifscCode', e.target.value.toUpperCase())} />
                <Field id="phd-bank-branch" label="Branch" value={form.branch} onChange={e => set('branch', e.target.value)} className="sm:col-span-2" />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving} className="border-slate-200">Cancel</Button>
            <Button onClick={save} disabled={saving} className="bg-teal-700 text-white hover:bg-teal-800">
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{editing ? 'Save changes' : 'Add PhD bank'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
