import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, Key, Loader2, Users, UserPlus, Shield, ToggleLeft, ToggleRight, CreditCard, Pencil, Building2, UsersRound, Star } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { authApi, centersApi, universitiesApi, paymentAccountsApi, teamGroupsApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

const ROLE_COLORS = {
  Admin:'bg-red-100 text-red-700', Counselor:'bg-indigo-100 text-indigo-700',
  ViewerCounselor:'bg-slate-100 text-slate-700',
  Center:'bg-sky-100 text-sky-700', Accountant:'bg-amber-100 text-amber-700',
  University:'bg-purple-100 text-purple-700', Dispatch:'bg-teal-100 text-teal-700', Inventory:'bg-violet-100 text-violet-700',
  PaymentCoordinator:'bg-cyan-100 text-cyan-700', Payment:'bg-sky-100 text-sky-700',
  AdmissionMarker:'bg-lime-100 text-lime-700',
  Monitoring:'bg-rose-100 text-rose-700',
};

const ROLE_OPTIONS = [
  { value: 'Admin', label: 'Admin' },
  { value: 'Counselor', label: 'Counselor' },
  { value: 'ViewerCounselor', label: 'Viewer Counselor' },
  { value: 'Center', label: 'Center' },
  { value: 'Accountant', label: 'Accountant' },
  { value: 'PaymentCoordinator', label: 'Payment Coordinator' },
  { value: 'Payment', label: 'Payment Adjust' },
  { value: 'AdmissionMarker', label: 'Admission Marker' },
  { value: 'University', label: 'University' },
  { value: 'Inventory', label: 'Inventory' },
  { value: 'Dispatch', label: 'Dispatch' },
  { value: 'Monitoring', label: 'Monitoring' },
];
const ALL_ROLES = ROLE_OPTIONS.map(r => r.value);
const roleLabel = role => ROLE_OPTIONS.find(r => r.value === role)?.label || role;
// Logins that can be in a team group. A group: any number of counselors, one Viewer Counselor, one Admission Marker.
const GROUP_ROLES = ['Counselor', 'ViewerCounselor', 'AdmissionMarker'];
const ONE_PER_GROUP = ['ViewerCounselor', 'AdmissionMarker'];

const settingsPageCache = {
  users: null,
  centers: null,
  universities: null,
  accounts: null,
  groups: null,
};

function clearSettingsPageCache() {
  settingsPageCache.users = null;
  settingsPageCache.centers = null;
  settingsPageCache.universities = null;
  settingsPageCache.accounts = null;
  settingsPageCache.groups = null;
}

// Team groups: Admin makes a named group; a centre added by one member goes to the group's counselor, viewer
// counselor and admission marker automatically.
function TeamGroupsCard({ groups, onNew, onRename, onDelete }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-2"><UsersRound className="h-4 w-4 text-indigo-600"/>Team Groups</CardTitle>
          <Button size="sm" onClick={onNew}><Plus className="h-4 w-4 mr-1"/>New Group</Button>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          Counselor, Viewer Counselor and Admission Marker of one team. When one of them adds a new centre, the others are assigned to it automatically.
          Add people from their login card below.
        </p>
      </CardHeader>
      <CardContent className="space-y-2">
        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground italic text-center py-4">No groups yet — make one above</p>
        ) : groups.map(g => (
          <div key={g._id} className="flex items-start justify-between gap-3 rounded-lg border px-3 py-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold">{g.name} <span className="font-normal text-muted-foreground">({g.members.length})</span></div>
              <div className="mt-1 flex flex-wrap gap-1">
                {g.members.length === 0
                  ? <span className="text-xs text-muted-foreground">No members yet</span>
                  : g.members.map(m => (
                    <span key={m._id} className={`rounded-full px-2 py-0.5 text-xs font-medium ${ROLE_COLORS[m.role]} ${m.isActive === false ? 'opacity-50 line-through' : ''}`}
                      title={`${roleLabel(m.role)}${m.isActive === false ? ' (inactive)' : ''}`}>
                      {m.name} · {roleLabel(m.role)}
                    </span>
                  ))}
              </div>
            </div>
            <div className="flex flex-shrink-0 gap-1">
              <Button size="icon" variant="ghost" className="h-7 w-7" title="Rename" onClick={() => onRename(g)}><Pencil className="h-3.5 w-3.5"/></Button>
              <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" title="Delete group" onClick={() => onDelete(g)}><Trash2 className="h-3.5 w-3.5"/></Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export default function SettingsPage() {
  const { user: me } = useAuth();
  const navigate = useNavigate();

  const [users,        setUsers]        = useState([]);
  const [centers,      setCenters]      = useState([]);
  const [universities, setUniversities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [pwdOpen,    setPwdOpen]    = useState(null);
  const [saving,     setSaving]     = useState(false);
  const [form,  setForm]  = useState({ name:'', email:'', password:'', role:'', centerId:'', centerIds:[], universityId:'' });
  const [pwd,   setPwd]   = useState('');

  // Payment Accounts
  // Admin own password change
  const [ownPwdOpen,  setOwnPwdOpen]  = useState(false);
  const [ownPwdForm,  setOwnPwdForm]  = useState({ current: '', newPwd: '', confirm: '' });
  const [ownPwdSaving,setOwnPwdSaving]= useState(false);

  async function handleChangeOwnPassword() {
    if (!ownPwdForm.current) return toast.error('Current password required');
    if (ownPwdForm.newPwd.length < 6) return toast.error('New password must be at least 6 characters');
    if (ownPwdForm.newPwd !== ownPwdForm.confirm) return toast.error('Passwords do not match');
    setOwnPwdSaving(true);
    try {
      await authApi.changeOwnPassword(ownPwdForm.current, ownPwdForm.newPwd);
      toast.success('Password changed successfully!');
      setOwnPwdOpen(false);
      setOwnPwdForm({ current: '', newPwd: '', confirm: '' });
    } catch(e) { toast.error(e.message || 'Failed to change password'); }
    finally { setOwnPwdSaving(false); }
  }

  // Payment Accounts
  const [accounts,     setAccounts]     = useState([]);
  const [accOpen,      setAccOpen]      = useState(false);
  const [editAcc,      setEditAcc]      = useState(null);
  const EMPTY_ACC = { label:'', mode:'UPI', upiId:'', upiName:'', bankName:'', accountHolder:'', accountNumber:'', ifscCode:'', branch:'' };
  const [accForm,      setAccForm]      = useState({ ...EMPTY_ACC });

  // Team groups
  const [groups,       setGroups]       = useState([]);
  const [groupForm,    setGroupForm]    = useState(null);   // { group?, name } — new group / rename
  const [memberOf,     setMemberOf]     = useState(null);   // the login whose group is being set
  const [groupPick,    setGroupPick]    = useState('');
  const [newGroupName, setNewGroupName] = useState('');

  useEffect(() => {
    if (me && me.role !== 'Admin') { toast.error('Admin access only'); navigate('/'); }
  }, [me, navigate]);

  const load = useCallback(async () => {
    if (settingsPageCache.users) {
      setUsers(settingsPageCache.users);
      setCenters(settingsPageCache.centers || []);
      setUniversities(settingsPageCache.universities || []);
      setAccounts(settingsPageCache.accounts || []);
      setGroups(settingsPageCache.groups || []);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const [u, g] = await Promise.all([authApi.listUsers(), teamGroupsApi.list().catch(() => [])]);
      setUsers(u); setGroups(g);
      settingsPageCache.users = u;
      settingsPageCache.groups = g;
      setLoading(false);
      const [c, unis, accs] = await Promise.all([
        centersApi.getAll().catch(() => []),
        universitiesApi.getAll().catch(() => []),
        paymentAccountsApi.listAll().catch(() => []),
      ]);
      setCenters(c); setUniversities(unis); setAccounts(accs);
      settingsPageCache.centers = c;
      settingsPageCache.universities = unis;
      settingsPageCache.accounts = accs;
    } catch { toast.error('Failed to load'); } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function createUser() {
    if (!form.name || !form.email || !form.password || !form.role) return toast.error('All fields required');
    if (form.role === 'Center' && !form.centerId) return toast.error('Center required for Center role');
    if (form.role === 'University' && !form.universityId) return toast.error('University required for University role');
    setSaving(true);
    try {
      await authApi.createUser(form);
      toast.success('User created'); setCreateOpen(false);
      setForm({ name:'', email:'', password:'', role:'', centerId:'', centerIds:[], universityId:'' });
      clearSettingsPageCache();
      load();
    } catch(e) { toast.error(e.message); } finally { setSaving(false); }
  }

  async function resetPwd() {
    if (!pwd || pwd.length < 6) return toast.error('Min 6 characters');
    setSaving(true);
    try { await authApi.resetPassword(pwdOpen._id, pwd); toast.success('Password updated'); setPwdOpen(null); setPwd(''); }
    catch(e) { toast.error(e.message); } finally { setSaving(false); }
  }

  async function toggleUser(u) {
    const action = u.isActive === false ? 'activate' : 'deactivate';
    const msg = u.isActive === false
      ? `Activate "${u.name}"? They will be able to login again.`
      : `Deactivate "${u.name}"? They will not be able to login until reactivated.`;
    if (!confirm(msg)) return;
    try { await authApi.toggleUser(u._id); toast.success(u.isActive===false?'Activated':'Deactivated'); clearSettingsPageCache(); load(); }
    catch(e) { toast.error(e.message); }
  }

  async function deleteUser(u) {
    const counselorNote = u.isMainCounselor
      ? '\n\nThey are the MAIN counselor: their counselor profile is deleted and every centre goes to Admin until you choose another main counselor.'
      : ['Counselor', 'ViewerCounselor'].includes(u.role)
        ? '\n\nTheir counselor profile is deleted too.'
        : '';
    if (!confirm(`Delete ${u.name || 'this user'} permanently?${counselorNote}`)) return;
    try { await authApi.deleteUser(u._id); toast.success('Deleted'); clearSettingsPageCache(); load(); }
    catch(e) { toast.error(e.message); }
  }

  if (loading) return <div className="flex h-64 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground"/></div>;

  async function saveGroupForm() {
    const name = groupForm.name.trim();
    if (!name) return toast.error('Group name required');
    setSaving(true);
    try {
      if (groupForm.group) { await teamGroupsApi.rename(groupForm.group._id, name); toast.success('Group renamed'); }
      else { await teamGroupsApi.create(name); toast.success(`Group "${name}" made — now add people from their login card`); }
      setGroupForm(null); clearSettingsPageCache(); load();
    } catch(e) { toast.error(e.message); } finally { setSaving(false); }
  }

  async function deleteGroup(g) {
    if (!confirm(`Delete group "${g.name}"?\n\nIts ${g.members.length} member(s) leave the group. Centres already assigned stay as they are.`)) return;
    try { await teamGroupsApi.remove(g._id); toast.success('Group deleted'); clearSettingsPageCache(); load(); }
    catch(e) { toast.error(e.message); }
  }

  function openMemberDialog(u) {
    setMemberOf(u); setGroupPick(u.teamGroup?._id ? String(u.teamGroup._id) : ''); setNewGroupName('');
  }

  // the group already has someone else in this role (one Viewer Counselor / one Admission Marker per group)
  const takenBy = (g, u) => ONE_PER_GROUP.includes(u.role) ? g.members.find(m => m.role === u.role && String(m._id) !== String(u._id)) : null;

  async function saveMember(groupId) {
    if (!memberOf) return;
    setSaving(true);
    try {
      let target = groupId;
      const name = newGroupName.trim();
      if (target === undefined && name) target = (await teamGroupsApi.create(name))._id;   // a new group, made here
      await authApi.setTeamGroup(memberOf._id, target || '');
      toast.success(target ? `${memberOf.name} added to the group` : `${memberOf.name} taken out of the group`);
      setMemberOf(null); clearSettingsPageCache(); load();
    } catch(e) { toast.error(e.message); clearSettingsPageCache(); load(); } finally { setSaving(false); }
  }

  async function saveAcc() {
    if (!accForm.label.trim()) return toast.error('Account label required');
    if (!accForm.mode) return toast.error('Select payment mode');
    if (accForm.mode === 'UPI' && !accForm.upiId.trim()) return toast.error('UPI ID required');
    if (accForm.mode === 'Bank Transfer' && !accForm.bankName.trim()) return toast.error('Bank name required');
    if (accForm.mode === 'Bank Transfer' && !accForm.accountNumber.trim()) return toast.error('Account number required');
    setSaving(true);
    try {
      if (editAcc) { await paymentAccountsApi.update(editAcc._id, accForm); toast.success('Account updated'); }
      else         { await paymentAccountsApi.create(accForm);               toast.success('Account added'); }
      setAccOpen(false); setEditAcc(null); setAccForm({ ...EMPTY_ACC });
      clearSettingsPageCache();
      load();
    } catch(e) { toast.error(e.message); } finally { setSaving(false); }
  }

  async function deleteAcc(acc) {
    if (!confirm(`Remove "${acc.label}"?`)) return;
    try { await paymentAccountsApi.remove(acc._id); toast.success('Removed'); clearSettingsPageCache(); load(); }
    catch(e) { toast.error(e.message); }
  }

  // the main counselor first in the Counselor list
  const grouped = ALL_ROLES.reduce((acc, r) => { acc[r] = users.filter(u => u.role === r).sort((a, b) => Number(!!b.isMainCounselor) - Number(!!a.isMainCounselor)); return acc; }, {});
  const mainCounselor = users.find(u => u.role === 'Counselor' && u.isMainCounselor);

  // the one main counselor: works on every centre, every centre's students are under them
  async function makeMain(u) {
    const msg = `Make ${u.name} the main counselor?\n\nThey will work on every centre, and the students of every centre will be under them.`
      + (mainCounselor ? `\n\n${mainCounselor.name} stops being the main counselor and keeps the centres they had before.` : '');
    if (!confirm(msg)) return;
    setSaving(true);
    try {
      const r = await authApi.makeMainCounselor(u._id);
      toast.success(`${r.name} is now the main counselor`, { description: `${r.centres} centres · ${r.studentsMoved} student(s) moved under them` });
      clearSettingsPageCache(); load();
    } catch(e) { toast.error(e.message); } finally { setSaving(false); }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold flex items-center gap-2"><Shield className="h-5 w-5"/>User Management</h1>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => { setOwnPwdForm({ current:'', newPwd:'', confirm:'' }); setOwnPwdOpen(true); }}>
            <Key className="h-4 w-4 mr-1"/>Change My Password
          </Button>
          <Button size="sm" onClick={() => { setForm({ name:'', email:'', password:'', role:'', centerId:'', centerIds:[], universityId:'' }); setCreateOpen(true); }}>
            <UserPlus className="h-4 w-4 mr-1"/>Create User
          </Button>
        </div>
      </div>

      <div className="text-sm text-muted-foreground">{users.length} total users across {ALL_ROLES.length} roles</div>

      <TeamGroupsCard groups={groups}
        onNew={() => setGroupForm({ name: '' })}
        onRename={g => setGroupForm({ group: g, name: g.name })}
        onDelete={deleteGroup}/>

      {ALL_ROLES.map(role => {
        const roleUsers = grouped[role] || [];
        if (roleUsers.length === 0) return null;
        return (
          <Card key={role}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${ROLE_COLORS[role]}`}>{roleLabel(role)}</span>
                <span className="text-muted-foreground font-normal">({roleUsers.length})</span>
                {role === 'Counselor' && (mainCounselor
                  ? <span className="ml-auto text-xs font-normal text-muted-foreground">Main counselor: <b className="text-amber-700">{mainCounselor.name}</b> — on every centre</span>
                  : <span className="ml-auto text-xs font-normal text-amber-700">No main counselor yet — choose one below</span>)}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {roleUsers.map(u => (
                <div key={u._id} className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 ${u.isActive===false?'opacity-60 bg-muted/30':'bg-muted/20'}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium">{u.name}</span>
                      {u.role === 'Counselor' && u.isMainCounselor && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800">
                          <Star className="h-3 w-3 fill-amber-500 text-amber-500"/>Main Counselor
                        </span>
                      )}
                      {String(u._id)===String(me._id||me.id) && <span className="text-xs text-muted-foreground">(you)</span>}
                      {u.isActive===false && <span className="text-xs bg-red-100 text-red-600 px-1.5 py-0.5 rounded font-medium">Inactive</span>}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">{u.email}</div>
                    {u.centerId?.name && <div className="text-xs text-sky-600">{u.centerId.name}</div>}
                    {u.universityId?.name && <div className="text-xs text-purple-600">🎓 {u.universityId.name}</div>}
                    {GROUP_ROLES.includes(u.role) && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {u.teamGroup?.name ? (
                          <button type="button" onClick={() => openMemberDialog(u)} title="Change team group"
                            className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100">
                            <UsersRound className="h-3 w-3"/>{u.teamGroup.name}
                          </button>
                        ) : (
                          <button type="button" onClick={() => openMemberDialog(u)}
                            className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-xs text-slate-500 hover:border-indigo-300 hover:text-indigo-700">
                            <Plus className="h-3 w-3"/>Add to group
                          </button>
                        )}
                        {u.role === 'Counselor' && !u.isMainCounselor && u.isActive !== false && (
                          <button type="button" onClick={() => makeMain(u)} disabled={saving}
                            className="inline-flex items-center gap-1 rounded-full border border-dashed border-amber-300 px-2 py-0.5 text-xs text-amber-700 hover:bg-amber-50 disabled:opacity-50">
                            <Star className="h-3 w-3"/>Make main counselor
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {String(u._id) !== String(me._id||me.id) && (
                    <div className="flex gap-1 flex-shrink-0">
                      <Button variant="ghost" size="sm" title={u.isActive===false?'Activate':'Deactivate'} onClick={()=>toggleUser(u)}>
                        {u.isActive===false ? <ToggleLeft className="h-4 w-4 text-gray-400"/> : <ToggleRight className="h-4 w-4 text-green-600"/>}
                      </Button>
                      <Button variant="ghost" size="sm" title="Reset Password" onClick={()=>{ setPwdOpen(u); setPwd(''); }}>
                        <Key className="h-3.5 w-3.5"/>
                      </Button>
                      <Button variant="ghost" size="sm" title="Delete" className="text-red-500 hover:text-red-700 hover:bg-red-50" onClick={()=>deleteUser(u)}>
                        <Trash2 className="h-3.5 w-3.5"/>
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        );
      })}

      {/* ── Payment Accounts Section ─────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-indigo-600"/>Payment Accounts
            </CardTitle>
            <Button size="sm" onClick={() => { setEditAcc(null); setAccForm({ ...EMPTY_ACC }); setAccOpen(true); }}>
              <Plus className="h-4 w-4 mr-1"/>Add Account
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-1">Company accounts shown to centers when recording payments</p>
        </CardHeader>
        <CardContent className="space-y-2">
          {accounts.length === 0
            ? <p className="text-sm text-muted-foreground italic text-center py-4">No payment accounts yet — add one above</p>
            : accounts.map(acc => (
              <div key={acc._id} className={`flex items-center justify-between rounded-lg border px-4 py-3 ${acc.isActive ? 'bg-background' : 'bg-muted/30 opacity-60'}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0 ${acc.mode === 'UPI' ? 'bg-blue-100' : 'bg-emerald-100'}`}>
                    <CreditCard className={`h-4 w-4 ${acc.mode === 'UPI' ? 'text-blue-600' : 'text-emerald-600'}`}/>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm">{acc.label}</span>
                      <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${acc.mode === 'UPI' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>{acc.mode}</span>
                      {!acc.isActive && <span className="text-xs bg-red-100 text-red-600 px-1.5 py-0.5 rounded">Inactive</span>}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {acc.mode === 'UPI' && acc.upiId && <span>UPI: <span className="font-mono font-medium">{acc.upiId}</span>{acc.upiName ? ` — ${acc.upiName}` : ''}</span>}
                      {acc.mode === 'Bank Transfer' && <span>{acc.bankName}{acc.accountNumber ? ` · A/C: ${acc.accountNumber}` : ''}{acc.ifscCode ? ` · ${acc.ifscCode}` : ''}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex gap-1 flex-shrink-0 items-center">
                  <Button size="sm" variant="ghost" className={`h-7 px-2 text-xs font-medium ${acc.isActive ? 'text-green-600 hover:text-green-700' : 'text-gray-400 hover:text-gray-600'}`}
                    title={acc.isActive ? 'Click to deactivate' : 'Click to activate'}
                    onClick={async () => {
                      try {
                        await paymentAccountsApi.update(acc._id, { isActive: !acc.isActive });
                        toast.success(acc.isActive ? 'Account deactivated — hidden from centers' : 'Account activated');
                        clearSettingsPageCache();
                        load();
                      } catch(e) { toast.error(e.message); }
                    }}>
                    {acc.isActive ? <ToggleRight className="h-4 w-4 mr-1"/> : <ToggleLeft className="h-4 w-4 mr-1"/>}
                    {acc.isActive ? 'Active' : 'Inactive'}
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { setEditAcc(acc); setAccForm({ label:acc.label, mode:acc.mode, upiId:acc.upiId||'', upiName:acc.upiName||'', bankName:acc.bankName||'', accountHolder:acc.accountHolder||'', accountNumber:acc.accountNumber||'', ifscCode:acc.ifscCode||'', branch:acc.branch||'' }); setAccOpen(true); }}>
                    <Pencil className="h-3.5 w-3.5"/>
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => deleteAcc(acc)}>
                    <Trash2 className="h-3.5 w-3.5"/>
                  </Button>
                </div>
              </div>
            ))
          }
        </CardContent>
      </Card>

      {/* Create User Dialog */}
      {/* ── Admin Change Own Password Dialog ─────────────── */}
      <Dialog open={ownPwdOpen} onOpenChange={v => { setOwnPwdOpen(v); if (!v) setOwnPwdForm({ current:'', newPwd:'', confirm:'' }); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Key className="h-4 w-4 text-indigo-600"/>Change My Password
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Current Password *</Label>
              <Input type="password" className="mt-1 h-10" placeholder="Enter current password"
                value={ownPwdForm.current} onChange={e => setOwnPwdForm(p => ({...p, current: e.target.value}))}/>
            </div>
            <div>
              <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">New Password *</Label>
              <Input type="password" className="mt-1 h-10" placeholder="Min 6 characters"
                value={ownPwdForm.newPwd} onChange={e => setOwnPwdForm(p => ({...p, newPwd: e.target.value}))}/>
            </div>
            <div>
              <Label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Confirm New Password *</Label>
              <Input type="password" className="mt-1 h-10" placeholder="Re-enter new password"
                value={ownPwdForm.confirm} onChange={e => setOwnPwdForm(p => ({...p, confirm: e.target.value}))}/>
              {ownPwdForm.confirm && ownPwdForm.newPwd !== ownPwdForm.confirm && (
                <p className="text-xs text-red-500 mt-1">Passwords do not match</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOwnPwdOpen(false)}>Cancel</Button>
            <Button onClick={handleChangeOwnPassword} disabled={ownPwdSaving} className="bg-indigo-600 hover:bg-indigo-700">
              {ownPwdSaving && <Loader2 className="h-4 w-4 mr-1 animate-spin"/>}
              Update Password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create User Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create User</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Full Name *</Label><Input value={form.name} onChange={e=>setForm(p=>({...p,name:e.target.value}))}/></div>
            <div><Label>Email *</Label><Input type="email" value={form.email} onChange={e=>setForm(p=>({...p,email:e.target.value}))}/></div>
            <div><Label>Password *</Label><Input type="password" value={form.password} onChange={e=>setForm(p=>({...p,password:e.target.value}))} placeholder="Min 6 characters"/></div>
            <div>
              <Label>Role *</Label>
              <Select value={form.role} onValueChange={v=>setForm(p=>({...p,role:v,centerId:'',centerIds:[],universityId:''}))}>
                <SelectTrigger><SelectValue placeholder="Select role…"/></SelectTrigger>
                <SelectContent>{ROLE_OPTIONS.map(r=><SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {form.role === 'Center' && (
              <div>
                <Label>Assign to Center *</Label>
                <Select value={form.centerId} onValueChange={v=>setForm(p=>({...p,centerId:v}))}>
                  <SelectTrigger><SelectValue placeholder="Select center…"/></SelectTrigger>
                  <SelectContent>{centers.map(c=><SelectItem key={c._id} value={c._id}>{c.name} — {c.city}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            {form.role === 'ViewerCounselor' && (
              <div>
                <Label>Viewer Access Centers</Label>
                <div className="mt-1 max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2">
                  {centers.length === 0 ? (
                    <div className="px-2 py-6 text-center text-sm text-muted-foreground">No centers found</div>
                  ) : centers.map(c => {
                    const checked = form.centerIds.includes(c._id);
                    return (
                      <label key={c._id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-indigo-600"
                          checked={checked}
                          onChange={e => setForm(p => ({
                            ...p,
                            centerIds: e.target.checked
                              ? [...p.centerIds, c._id]
                              : p.centerIds.filter(id => id !== c._id),
                          }))}
                        />
                        <span className="font-medium">{c.name}</span>
                        {c.city && <span className="text-xs text-muted-foreground">{c.city}</span>}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
            {form.role === 'University' && (
              <div>
                <Label>Assign to University *</Label>
                <Select value={form.universityId} onValueChange={v=>setForm(p=>({...p,universityId:v}))}>
                  <SelectTrigger><SelectValue placeholder="Select university…"/></SelectTrigger>
                  <SelectContent>{universities.map(u=><SelectItem key={u._id} value={u._id}>{u.name}{u.shortName?` (${u.shortName})`:''}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={()=>setCreateOpen(false)}>Cancel</Button>
            <Button onClick={createUser} disabled={saving}>{saving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* New / rename team group */}
      <Dialog open={!!groupForm} onOpenChange={v => { if (!v) setGroupForm(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><UsersRound className="h-4 w-4 text-indigo-600"/>{groupForm?.group ? 'Rename group' : 'New team group'}</DialogTitle></DialogHeader>
          <div>
            <Label>Group name *</Label>
            <Input className="mt-1" autoFocus placeholder="e.g. Team Asha" maxLength={60} value={groupForm?.name || ''}
              onChange={e => setGroupForm(p => ({ ...p, name: e.target.value }))}
              onKeyDown={e => { if (e.key === 'Enter') saveGroupForm(); }}/>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGroupForm(null)}>Cancel</Button>
            <Button onClick={saveGroupForm} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-1 animate-spin"/>}{groupForm?.group ? 'Rename' : 'Make group'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* A login's team group */}
      <Dialog open={!!memberOf} onOpenChange={v => { if (!v) setMemberOf(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><UsersRound className="h-4 w-4 text-indigo-600"/>Team group — {memberOf?.name}</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">
            {roleLabel(memberOf?.role)}. When someone in the group adds a new centre, the group's counselor, viewer counselor and admission marker get it automatically.
            A group has one Viewer Counselor and one Admission Marker.
          </p>
          {groups.length > 0 && (
            <div className="max-h-64 space-y-1.5 overflow-y-auto">
              {groups.map(g => {
                const taken = memberOf ? takenBy(g, memberOf) : null;
                const picked = groupPick === String(g._id);
                return (
                  <label key={g._id} className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${picked ? 'border-indigo-400 bg-indigo-50' : ''} ${taken ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-muted/40'}`}>
                    <input type="radio" name="team-group" className="mt-1 h-4 w-4 accent-indigo-600" disabled={!!taken} checked={picked}
                      onChange={() => { setGroupPick(String(g._id)); setNewGroupName(''); }}/>
                    <div className="min-w-0">
                      <div className="text-sm font-medium">{g.name}{String(memberOf?.teamGroup?._id || '') === String(g._id) && <span className="ml-1 text-xs text-indigo-600">(now)</span>}</div>
                      <div className="text-xs text-muted-foreground">{g.members.length ? g.members.map(m => `${m.name} (${roleLabel(m.role)})`).join(', ') : 'No members yet'}</div>
                      {taken && <div className="text-xs text-amber-700">Already has {memberOf.role === 'AdmissionMarker' ? 'an' : 'a'} {roleLabel(memberOf.role)}: {taken.name}</div>}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
          <div>
            <Label className="text-xs">{groups.length ? 'Or make a new group' : 'Make a group'}</Label>
            <Input className="mt-1" placeholder="Group name, e.g. Team Asha" maxLength={60} value={newGroupName}
              onChange={e => { setNewGroupName(e.target.value); if (e.target.value.trim()) setGroupPick(''); }}/>
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            {memberOf?.teamGroup?._id
              ? <Button variant="ghost" className="text-red-600 hover:text-red-700 hover:bg-red-50" disabled={saving} onClick={() => saveMember('')}>Take out of group</Button>
              : <span/>}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setMemberOf(null)}>Cancel</Button>
              <Button disabled={saving || (!newGroupName.trim() && (!groupPick || groupPick === String(memberOf?.teamGroup?._id || '')))}
                onClick={() => saveMember(newGroupName.trim() ? undefined : groupPick)}>
                {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Save
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={!!pwdOpen} onOpenChange={()=>setPwdOpen(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Reset Password: {pwdOpen?.name}</DialogTitle></DialogHeader>
          <div><Label>New Password *</Label><Input type="password" value={pwd} onChange={e=>setPwd(e.target.value)} placeholder="Min 6 characters"/></div>
          <DialogFooter>
            <Button variant="outline" onClick={()=>setPwdOpen(null)}>Cancel</Button>
            <Button onClick={resetPwd} disabled={saving}>{saving&&<Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Reset</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add/Edit Payment Account Dialog */}
      <Dialog open={accOpen} onOpenChange={v => { setAccOpen(v); if (!v) { setEditAcc(null); setAccForm({ ...EMPTY_ACC }); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-indigo-600"/>
              {editAcc ? 'Edit Payment Account' : 'Add Payment Account'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Display Label *</Label>
              <Input value={accForm.label} onChange={e=>setAccForm(p=>({...p,label:e.target.value}))} placeholder="e.g. Main SBI Account, Company UPI" className="mt-1"/>
            </div>
            <div>
              <Label>Payment Mode *</Label>
              <Select value={accForm.mode} onValueChange={v=>setAccForm(p=>({...p,mode:v}))}>
                <SelectTrigger className="mt-1"><SelectValue/></SelectTrigger>
                <SelectContent>
                  <SelectItem value="UPI">UPI</SelectItem>
                  <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {accForm.mode === 'UPI' && (
              <div className="space-y-2 p-3 bg-blue-50 border border-blue-200 rounded-xl">
                <p className="text-xs font-bold text-blue-700 uppercase tracking-wider">UPI Details</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs">UPI ID *</Label>
                    <Input value={accForm.upiId} onChange={e=>setAccForm(p=>({...p,upiId:e.target.value}))} placeholder="name@bank" className="mt-0.5 h-9 text-sm font-mono"/>
                  </div>
                  <div>
                    <Label className="text-xs">UPI Name</Label>
                    <Input value={accForm.upiName} onChange={e=>setAccForm(p=>({...p,upiName:e.target.value}))} placeholder="Account name" className="mt-0.5 h-9 text-sm"/>
                  </div>
                </div>
              </div>
            )}
            {accForm.mode === 'Bank Transfer' && (
              <div className="space-y-2 p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                <p className="text-xs font-bold text-emerald-700 uppercase tracking-wider">Bank Details</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs">Bank Name *</Label>
                    <Input value={accForm.bankName} onChange={e=>setAccForm(p=>({...p,bankName:e.target.value}))} placeholder="e.g. SBI, HDFC" className="mt-0.5 h-9 text-sm"/>
                  </div>
                  <div>
                    <Label className="text-xs">Account Holder *</Label>
                    <Input value={accForm.accountHolder} onChange={e=>setAccForm(p=>({...p,accountHolder:e.target.value}))} placeholder="As per bank" className="mt-0.5 h-9 text-sm"/>
                  </div>
                  <div>
                    <Label className="text-xs">Account Number *</Label>
                    <Input value={accForm.accountNumber} onChange={e=>setAccForm(p=>({...p,accountNumber:e.target.value}))} placeholder="Account no." className="mt-0.5 h-9 text-sm font-mono"/>
                  </div>
                  <div>
                    <Label className="text-xs">IFSC Code</Label>
                    <Input value={accForm.ifscCode} onChange={e=>setAccForm(p=>({...p,ifscCode:e.target.value}))} placeholder="e.g. SBIN0001234" className="mt-0.5 h-9 text-sm font-mono"/>
                  </div>
                  <div className="col-span-2">
                    <Label className="text-xs">Branch</Label>
                    <Input value={accForm.branch} onChange={e=>setAccForm(p=>({...p,branch:e.target.value}))} placeholder="Branch name" className="mt-0.5 h-9 text-sm"/>
                  </div>
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setAccOpen(false); setEditAcc(null); setAccForm({ ...EMPTY_ACC }); }}>Cancel</Button>
            <Button onClick={saveAcc} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700">
              {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin"/>}
              {editAcc ? 'Save Changes' : 'Add Account'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
