import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2, LifeBuoy, Loader2, MessageSquare, Plus, Search, Send, Users,
  Trash2, Palette, Paperclip, Mic, Square, Receipt, X, FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { authApi, chatApi, studentsApi } from '@/lib/api';
import { AVATAR_OPTIONS, avatarForSeed } from '@/lib/avatarOptions';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import { compressImage, fmtSize } from '@/lib/compress';
import { MessageAttachments, MessageBill, BillPicker } from '@/components/ChatAttachments';

const STATUS_TONE = {
  Open: 'bg-blue-50 text-blue-700 border-blue-200',
  In_Progress: 'bg-amber-50 text-amber-700 border-amber-200',
  Resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Closed: 'bg-slate-100 text-slate-600 border-slate-200',
};

function fmtTime(v) {
  return v ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
}

function avatarSeed(user) {
  return String(user?.avatarSeed || user?._id || user?.id || user?.name || 'user');
}

// files that can be sent: photos (made smaller first), audio, PDF — at most 5 at a time, 25 MB each
const MAX_FILES = 5;
const MAX_BYTES = 25 * 1024 * 1024;
const kindOfFile = file => (/^image\/(jpeg|png|webp|gif)$/i.test(file.type) ? 'image'
  : /^audio\//i.test(file.type) || /\.(mp3|m4a|aac|ogg|oga|opus|webm|weba|wav)$/i.test(file.name) ? 'audio'
  : file.type === 'application/pdf' || /\.pdf$/i.test(file.name) ? 'pdf' : null);
// who can attach a bill (the bills of their students / centres)
const BILL_ROLES = ['Admin', 'Accountant', 'Counselor', 'ViewerCounselor'];

function Avatar({ user, size = 'h-8 w-8' }) {
  const avatar = avatarForSeed(avatarSeed(user));
  return (
    <div
      className={cn(size, 'flex shrink-0 items-center justify-center rounded-full border bg-muted text-lg shadow-sm')}
      style={{ background: avatar.bg }}
      title={user?.name || avatar.label}
      aria-label={user?.name || avatar.label}
    >
      <span className="leading-none">{avatar.emoji}</span>
    </div>
  );
}

function myUserId(user) {
  return String(user?.id || user?._id || '');
}

function otherParticipants(conversation, user) {
  const mine = myUserId(user);
  return (conversation?.participants || []).filter(p => String(p._id || p.id) !== mine);
}

function isDirectChat(conversation) {
  return conversation?.kind === 'internal' && (conversation.participants || []).length <= 2;
}

function membersText(conversation, user) {
  if (!conversation) return '';
  if (conversation.kind === 'ticket') {
    const student = conversation.ticket?.student?.name ? ` - Student: ${conversation.ticket.student.name}` : '';
    return `${conversation.ticket?.center?.name || 'Center'}${student} - ${conversation.ticket?.priority || 'Normal'} priority`;
  }
  const others = otherParticipants(conversation, user);
  if (isDirectChat(conversation)) return others[0]?.role || 'Team member';
  return `${(conversation.participants || []).length} members: ${(conversation.participants || []).map(p => p.name).join(', ')}`;
}

function titleFor(conversation, user) {
  if (!conversation) return '';
  if (conversation.kind === 'ticket') return conversation.ticket?.subject || conversation.title || 'Help Ticket';
  if (isDirectChat(conversation)) return otherParticipants(conversation, user)[0]?.name || 'Team Chat';
  return conversation.title || (conversation.participants || []).map(p => p.name).join(', ') || 'Team Chat';
}

function canDeleteConversation(conversation, user) {
  if (!conversation || conversation.kind !== 'internal') return false;
  if (user?.role === 'Admin') return true;
  return String(conversation.createdBy?._id || conversation.createdBy) === String(user?.id || user?._id);
}

export default function ChatPage() {
  const { user, updateUser } = useAuth();
  const isCenter = user?.role === 'Center';
  const [loading, setLoading] = useState(true);
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState('');
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState('');
  const [teamUsers, setTeamUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [centerStudents, setCenterStudents] = useState([]);
  const [statusDialog, setStatusDialog] = useState(null);
  const [statusNote, setStatusNote] = useState('');
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [chatForm, setChatForm] = useState({ title: '', participantIds: [] });
  const [ticketForm, setTicketForm] = useState({ subject: '', priority: 'Normal', studentId: '', message: '' });
  const bottomRef = useRef(null);
  // what goes with the next message: files (photos already made smaller) and a bill
  const [pending, setPending] = useState([]);       // [{ key, file, kind, originalSize, width, height, duration, preview }]
  const [pendingBill, setPendingBill] = useState(null);
  const [billPickerOpen, setBillPickerOpen] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [sending, setSending] = useState(false);
  const [recSecs, setRecSecs] = useState(null);      // a voice note being recorded: its seconds so far
  const recRef = useRef(null);
  const fileInputRef = useRef(null);

  const loadConversations = useCallback(async () => {
    const rows = await chatApi.conversations();
    setConversations(rows);
    setActiveId(prev => prev || rows[0]?._id || '');
    return rows;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const [rows, users, students] = await Promise.all([
          loadConversations(),
          isCenter ? Promise.resolve([]) : chatApi.users(),
          isCenter ? studentsApi.getAll({ centerId: user?.centerId || '' }) : Promise.resolve([]),
        ]);
        setTeamUsers(users);
        setCenterStudents(students);
        if (rows[0]?._id) setActiveId(prev => prev || rows[0]._id);
      } catch (e) {
        toast.error(e.message || 'Failed to load chat');
      } finally {
        setLoading(false);
      }
    })();
  }, [isCenter, loadConversations]);

  useEffect(() => {
    if (!activeId) { setMessages([]); return undefined; }
    let cancelled = false;
    async function loadMessages() {
      try {
        const rows = await chatApi.messages(activeId);
        if (!cancelled) {
          setMessages(rows);
          setConversations(prev => prev.map(c => c._id === activeId ? { ...c, unreadCount: 0 } : c));
        }
      } catch (e) {
        if (!cancelled) toast.error(e.message || 'Failed to load messages');
      }
    }
    loadMessages();
    const iv = setInterval(loadMessages, 5000);
    return () => { cancelled = true; clearInterval(iv); };
  }, [activeId]);

  useEffect(() => {
    const iv = setInterval(() => {
      loadConversations().catch(() => {});
    }, 10000);
    return () => clearInterval(iv);
  }, [loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, activeId]);

  const active = conversations.find(c => c._id === activeId);
  const myId = String(user?.id || user?._id || '');
  const ticketWaitingForAccept = isCenter && active?.kind === 'ticket' && active.ticket?.status === 'Open';
  const chatLocked = active?.kind === 'ticket' && (active.ticket?.status === 'Closed' || ticketWaitingForAccept);
  const q = search.toLowerCase().trim();
  const filtered = useMemo(() => conversations.filter(c => {
    if (!q) return true;
    return [
      titleFor(c, user),
      c.kind,
      c.ticket?.status,
      c.ticket?.center?.name,
      c.ticket?.student?.name,
      c.ticket?.student?.enrollmentNumber,
      c.ticket?.student?.courseName,
      c.lastMessagePreview,
    ].some(v => String(v || '').toLowerCase().includes(q));
  }), [conversations, q, user]);

  async function createChat() {
    if (chatForm.participantIds.length === 0) return toast.error('Select at least one team member');
    if (chatForm.participantIds.length > 1 && !chatForm.title.trim()) return toast.error('Group name required');
    setSaving(true);
    try {
      const conversation = await chatApi.createChat(chatForm);
      toast.success('Chat created');
      setNewChatOpen(false);
      setChatForm({ title: '', participantIds: [] });
      await loadConversations();
      setActiveId(conversation._id);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function createTicket() {
    if (!ticketForm.subject.trim() || !ticketForm.message.trim()) return toast.error('Subject and message required');
    setSaving(true);
    try {
      const conversation = await chatApi.createTicket(ticketForm);
      toast.success('Ticket raised');
      setTicketOpen(false);
      setTicketForm({ subject: '', priority: 'Normal', studentId: '', message: '' });
      await loadConversations();
      setActiveId(conversation._id);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  // add files to the next message: a photo is made smaller first (see lib/compress.js)
  async function addFiles(list) {
    const files = Array.from(list || []);
    if (!files.length) return;
    if (pending.length + files.length > MAX_FILES) return toast.error(`At most ${MAX_FILES} files in one message`);
    setPreparing(true);
    try {
      const out = [];
      for (const file of files) {
        const kind = kindOfFile(file);
        if (!kind) { toast.error(`${file.name}: only photos, audio and PDF files can be sent`); continue; }
        const done = kind === 'image' ? await compressImage(file) : { file, originalSize: file.size };
        if (done.file.size > MAX_BYTES) { toast.error(`${file.name} is too big — at most 25 MB`); continue; }
        out.push({ key: `${Date.now()}-${Math.random()}`, kind, ...done, preview: kind === 'image' ? URL.createObjectURL(done.file) : '' });
      }
      setPending(prev => [...prev, ...out]);
    } finally { setPreparing(false); }
  }
  function removePending(key) {
    setPending(prev => { const p = prev.find(x => x.key === key); if (p?.preview) URL.revokeObjectURL(p.preview); return prev.filter(x => x.key !== key); });
  }

  // a voice note, recorded small (Opus, about 24 kbit/s)
  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return toast.error('Recording is not supported in this browser');
    if (pending.length >= MAX_FILES) return toast.error(`At most ${MAX_FILES} files in one message`);
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return toast.error('Allow the microphone to record a voice note'); }
    const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
    const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 24000 });
    const chunks = [];
    const startedAt = Date.now();
    rec.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      clearInterval(recRef.current?.timer);
      recRef.current = null;
      setRecSecs(null);
      if (rec.cancelled || !chunks.length) return;
      const blobType = (rec.mimeType || type || 'audio/webm').split(';')[0];
      const ext = blobType.includes('ogg') ? 'ogg' : blobType.includes('mp4') ? 'm4a' : 'webm';
      const file = new File(chunks, `voice-note-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.${ext}`, { type: blobType });
      setPending(prev => [...prev, { key: `${Date.now()}`, kind: 'audio', file, originalSize: file.size, duration: Math.round((Date.now() - startedAt) / 1000), preview: '' }]);
    };
    rec.start();
    recRef.current = { rec, timer: setInterval(() => setRecSecs(Math.round((Date.now() - startedAt) / 1000)), 500) };
    setRecSecs(0);
  }
  function stopRecording(cancel = false) {
    const r = recRef.current?.rec;
    if (!r) return;
    r.cancelled = cancel;
    r.stop();
  }

  async function sendMessage() {
    if (!activeId || sending || recSecs !== null) return;
    const body = message.trim();
    if (!body && !pending.length && !pendingBill) return;
    const current = conversations.find(c => c._id === activeId);
    if (current?.kind === 'ticket' && current.ticket?.status === 'Open' && isCenter) return toast.error('Counselor must accept this ticket before chat starts');
    if (current?.kind === 'ticket' && current.ticket?.status === 'Closed') return toast.error('Ticket is closed');
    setSending(true);
    try {
      let payload = body;
      if (pending.length || pendingBill) {
        payload = new FormData();
        payload.append('body', body);
        pending.forEach(p => payload.append('files', p.file, p.file.name));
        payload.append('meta', JSON.stringify(pending.map(p => ({ originalSize: p.originalSize, width: p.width, height: p.height, duration: p.duration }))));
        if (pendingBill) { payload.append('billKind', pendingBill.kind); payload.append('billId', pendingBill.ref); }
      }
      const saved = await chatApi.sendMessage(activeId, payload);
      setMessages(prev => [...prev, saved]);
      setMessage('');
      pending.forEach(p => p.preview && URL.revokeObjectURL(p.preview));
      setPending([]);
      setPendingBill(null);
      loadConversations().catch(() => {});
    } catch (e) {
      toast.error(e.message);
    } finally { setSending(false); }
  }

  function openStatusDialog(status) {
    setStatusNote('');
    setStatusDialog({ status });
  }

  async function updateTicket(status, data = {}) {
    if (!active) return;
    setSaving(true);
    try {
      const updated = await chatApi.updateTicket(active._id, status, data);
      setConversations(prev => prev.map(c => c._id === updated._id ? updated : c));
      toast.success(status === 'In_Progress' ? 'Ticket accepted' : `Ticket marked ${status.replace(/_/g, ' ')}`);
      const rows = await chatApi.messages(active._id);
      setMessages(rows);
      return true;
    } catch (e) {
      toast.error(e.message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function submitTicketStatus() {
    if (!statusDialog || !active) return;
    const text = statusNote.trim();
    const closingUnresolved = statusDialog.status === 'Closed' && active.ticket?.status !== 'Resolved' && !active.ticket?.resolvedAt;
    if (statusDialog.status === 'Resolved' && !text) return toast.error('Resolution details required');
    if (closingUnresolved && !text) return toast.error('Close reason required for unresolved ticket');
    const payload = closingUnresolved ? { reason: text } : { note: text };
    const ok = await updateTicket(statusDialog.status, payload);
    if (ok) {
      setStatusDialog(null);
      setStatusNote('');
    }
  }

  async function chooseAvatar(seed) {
    setSaving(true);
    try {
      const res = await authApi.updateAvatar(seed);
      updateUser?.(res.user);
      toast.success('Avatar updated');
      setAvatarOpen(false);
      await loadConversations();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteChat(conversation) {
    if (!conversation || conversation.kind !== 'internal') return;
    if (!confirm(`Delete "${titleFor(conversation, user)}"? All messages in this group will be removed.`)) return;
    setSaving(true);
    try {
      await chatApi.deleteChat(conversation._id);
      toast.success('Chat deleted');
      const rows = await loadConversations();
      setActiveId(rows[0]?._id || '');
      setMessages([]);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  function toggleUser(id) {
    setChatForm(prev => ({
      ...prev,
      participantIds: prev.participantIds.includes(id)
        ? prev.participantIds.filter(v => v !== id)
        : [...prev.participantIds, id],
    }));
  }

  if (loading) {
    return <div className="flex h-64 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground"/></div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold flex items-center gap-2">
            {isCenter ? <LifeBuoy className="h-5 w-5"/> : <MessageSquare className="h-5 w-5"/>}
            {isCenter ? 'Help & Tickets' : 'Team Chat'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isCenter ? 'Raise issues and chat with your assigned counselor.' : 'Internal chat for admin, counselors, accountant, inventory and dispatch teams.'}
          </p>
        </div>
        {isCenter ? (
          <Button onClick={() => setTicketOpen(true)}><Plus className="h-4 w-4 mr-1"/>Raise Ticket</Button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAvatarOpen(true)}><Palette className="h-4 w-4 mr-1"/>Choose Avatar</Button>
            <Button onClick={() => setNewChatOpen(true)}><Plus className="h-4 w-4 mr-1"/>New Chat</Button>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr] h-[calc(100vh-220px)] min-h-[380px]">
        <div className="rounded-lg border bg-card overflow-hidden flex min-h-0 flex-col">
          <div className="p-3 border-b">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/>
              <Input value={search} onChange={e => setSearch(e.target.value)} placeholder={isCenter ? 'Search tickets...' : 'Search chats...'} className="pl-9"/>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                {isCenter ? 'No tickets yet' : 'No chats yet'}
              </div>
            ) : filtered.map(c => {
              const other = otherParticipants(c, user)[0] || (c.participants || [])[0];
              const unreadCount = Number(c.unreadCount || 0);
              return (
              <button
                key={c._id}
                onClick={() => setActiveId(c._id)}
                className={cn(
                  'w-full text-left border-b px-3 py-3 hover:bg-accent transition-colors',
                  unreadCount > 0 && activeId !== c._id && 'bg-indigo-50 border-l-4 border-l-indigo-500',
                  activeId === c._id && 'bg-accent'
                )}
              >
                <div className="flex items-start gap-2">
                  {c.kind === 'internal' && !isDirectChat(c) ? (
                    <div className="flex -space-x-2 pt-0.5">
                      {(c.participants || []).slice(0, 3).map(p => <Avatar key={p._id || p.id} user={p} size="h-8 w-8" />)}
                    </div>
                  ) : (
                    <Avatar user={c.kind === 'ticket' ? c.ticket?.assignedTo || other : other} />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className={cn('font-medium text-sm line-clamp-1', unreadCount > 0 && 'font-bold text-indigo-900')}>{titleFor(c, user)}</div>
                      <div className="flex shrink-0 items-center gap-1">
                        {unreadCount > 0 && (
                          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">
                            {unreadCount > 9 ? '9+' : unreadCount}
                          </span>
                        )}
                        {c.kind === 'ticket' && <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-semibold', STATUS_TONE[c.ticket?.status])}>{c.ticket?.status?.replace(/_/g, ' ')}</span>}
                      </div>
                    </div>
                    <div className="text-xs text-muted-foreground mt-1 line-clamp-1">
                      {membersText(c, user)}
                    </div>
                    {c.kind === 'ticket' && c.ticket?.student?.name && (
                      <div className="mt-1 text-xs font-medium text-indigo-700 line-clamp-1">
                        Student: {c.ticket.student.name}{c.ticket.student.enrollmentNumber ? ` - ${c.ticket.student.enrollmentNumber}` : ''}
                      </div>
                    )}
                    {c.lastMessagePreview && <div className="text-xs text-muted-foreground mt-1 line-clamp-1">{c.lastMessagePreview}</div>}
                    <div className="text-[11px] text-muted-foreground mt-1">{fmtTime(c.lastMessageAt || c.updatedAt)}</div>
                  </div>
                </div>
              </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-lg border bg-card flex min-h-0 flex-col overflow-hidden">
          {!active ? (
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              {isCenter ? 'Raise a ticket to start help chat.' : 'Select or create a chat.'}
            </div>
          ) : (
            <>
              <div className="border-b p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      {active.kind === 'ticket' && (
                        <Avatar user={active.ticket?.assignedTo || active.participants?.[0]} size="h-9 w-9" />
                      )}
                      {active.kind === 'internal' && isDirectChat(active) && (
                        <Avatar user={otherParticipants(active, user)[0] || active.participants?.[0]} size="h-9 w-9" />
                      )}
                      {active.kind === 'internal' && !isDirectChat(active) && (
                        <div className="flex -space-x-2">
                          {(active.participants || []).slice(0, 4).map(p => <Avatar key={p._id || p.id} user={p} size="h-7 w-7" />)}
                        </div>
                      )}
                      <div>
                        {active.kind === 'ticket' && <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Help Ticket</div>}
                        <div className="font-semibold">{titleFor(active, user)}</div>
                        {active.kind === 'ticket' ? (
                          <div className="mt-1 flex flex-wrap gap-2 text-xs">
                            <span className="rounded-full border bg-slate-50 px-2 py-0.5 text-slate-600">{active.ticket?.center?.name || 'Center'}</span>
                            <span className="rounded-full border bg-amber-50 px-2 py-0.5 text-amber-700">Priority: {active.ticket?.priority || 'Normal'}</span>
                            {active.ticket?.student?.name && (
                              <span className="rounded-full border bg-indigo-50 px-2 py-0.5 text-indigo-700">
                                Student: {active.ticket.student.name}{active.ticket.student.enrollmentNumber ? ` - ${active.ticket.student.enrollmentNumber}` : ''}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="text-sm text-muted-foreground">
                            {membersText(active, user)}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  {canDeleteConversation(active, user) && (
                    <Button size="sm" variant="outline" className="text-red-600 hover:text-red-700" onClick={() => deleteChat(active)} disabled={saving}>
                      <Trash2 className="h-3.5 w-3.5 mr-1"/>Delete
                    </Button>
                  )}
                  {active.kind === 'ticket' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn('rounded-full border px-3 py-1 text-xs font-semibold', STATUS_TONE[active.ticket?.status])}>Status: {active.ticket?.status?.replace(/_/g, ' ')}</span>
                      {!isCenter && active.ticket?.status === 'Open' && <Button size="sm" onClick={() => updateTicket('In_Progress')} disabled={saving}>Accept</Button>}
                      {!isCenter && ['Open', 'In_Progress'].includes(active.ticket?.status) && <Button size="sm" variant="outline" onClick={() => openStatusDialog('Resolved')} disabled={saving}><CheckCircle2 className="h-3.5 w-3.5 mr-1"/>Resolve</Button>}
                      {active.ticket?.status !== 'Closed' && <Button size="sm" variant="outline" onClick={() => openStatusDialog('Closed')} disabled={saving}>Close</Button>}
                    </div>
                  )}
                </div>
                {active.kind === 'ticket' && (active.ticket?.resolutionNote || active.ticket?.closeReason || active.ticket?.closeNote || active.ticket?.closedAt) && (
                  <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                    {active.ticket?.resolutionNote && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800">
                        <div className="font-semibold">Resolution Details</div>
                        <div className="mt-1 whitespace-pre-wrap">{active.ticket.resolutionNote}</div>
                        {active.ticket?.resolvedAt && <div className="mt-1 text-emerald-700">Resolved at {fmtTime(active.ticket.resolvedAt)}</div>}
                        {active.ticket?.resolvedBy?.name && <div className="mt-1 text-emerald-700">By {active.ticket.resolvedBy.name}</div>}
                      </div>
                    )}
                    {active.ticket?.closedAt && (
                      <div className={cn(
                        'rounded-lg border px-3 py-2',
                        active.ticket?.closedWithoutResolution ? 'border-red-200 bg-red-50 text-red-800' : 'border-slate-200 bg-slate-50 text-slate-700'
                      )}>
                        <div className="font-semibold">{active.ticket?.closedWithoutResolution ? 'Closed Without Resolution' : 'Close Details'}</div>
                        {(active.ticket?.closeReason || active.ticket?.closeNote) && <div className="mt-1 whitespace-pre-wrap">{active.ticket.closeReason || active.ticket.closeNote}</div>}
                        <div className="mt-1">Closed at {fmtTime(active.ticket.closedAt)}</div>
                        {active.ticket?.closedBy?.name && <div className="mt-1">By {active.ticket.closedBy.name}</div>}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-muted/20">
                {ticketWaitingForAccept ? (
                  <div className="flex h-full items-center justify-center">
                    <div className="max-w-md rounded-xl border bg-card px-5 py-4 text-center shadow-sm">
                      <div className="text-sm font-semibold">Waiting for counselor acceptance</div>
                      <div className="mt-1 text-sm text-muted-foreground">
                        Your ticket has been raised. Chat will open here after your assigned counselor accepts it.
                      </div>
                    </div>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-16 text-center text-sm text-muted-foreground">No messages yet</div>
                ) : messages.map(m => {
                  const mine = String(m.sender?._id || m.sender) === myId;
                  return (
                    <div key={m._id} className={cn('flex items-end gap-2', mine ? 'justify-end' : 'justify-start')}>
                      {!mine && <Avatar user={m.sender} size="h-8 w-8" />}
                      <div className={cn('max-w-[78%] rounded-lg border px-3 py-2 shadow-sm', mine ? 'bg-primary text-primary-foreground border-primary' : 'bg-card')}>
                        <div className={cn('text-[11px] mb-1', mine ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                          {m.sender?.name || 'User'} - {m.sender?.role || ''} - {fmtTime(m.createdAt)}
                        </div>
                        {m.body && <div className="whitespace-pre-wrap text-sm leading-relaxed">{m.body}</div>}
                        <MessageAttachments attachments={m.attachments} mine={mine}/>
                        <MessageBill message={m} mine={mine}/>
                      </div>
                      {mine && <Avatar user={m.sender || user} size="h-8 w-8" />}
                    </div>
                  );
                })}
                <div ref={bottomRef}/>
              </div>

              <div className="border-t p-3">
                {(pending.length > 0 || pendingBill || preparing) && !chatLocked && (
                  <div className="mb-2 flex flex-wrap gap-2">
                    {pending.map(p => (
                      <div key={p.key} className="flex items-center gap-2 rounded-lg border bg-muted/40 py-1 pl-1 pr-2 text-xs">
                        {p.kind === 'image'
                          ? <img src={p.preview} alt="" className="h-10 w-10 rounded object-cover"/>
                          : <span className="flex h-10 w-10 items-center justify-center rounded bg-white">{p.kind === 'audio' ? <Mic className="h-4 w-4 text-indigo-600"/> : <FileText className="h-4 w-4 text-red-600"/>}</span>}
                        <span className="max-w-[160px]">
                          <span className="block truncate font-medium">{p.kind === 'audio' && p.duration ? `Voice note · ${p.duration}s` : p.file.name}</span>
                          <span className="block text-muted-foreground">
                            {p.originalSize > p.file.size ? <>{fmtSize(p.originalSize)} → <b className="text-emerald-700">{fmtSize(p.file.size)}</b></> : fmtSize(p.file.size)}
                          </span>
                        </span>
                        <button type="button" aria-label="Remove" onClick={() => removePending(p.key)} className="rounded p-0.5 text-muted-foreground hover:bg-white hover:text-foreground"><X className="h-3.5 w-3.5"/></button>
                      </div>
                    ))}
                    {pendingBill && (
                      <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 py-1 pl-2 pr-2 text-xs">
                        <Receipt className="h-4 w-4 text-indigo-600"/>
                        <span><b>{pendingBill.billNo}</b> · {pendingBill.title}</span>
                        <button type="button" aria-label="Remove bill" onClick={() => setPendingBill(null)} className="rounded p-0.5 text-muted-foreground hover:bg-white hover:text-foreground"><X className="h-3.5 w-3.5"/></button>
                      </div>
                    )}
                    {preparing && <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin"/>Making the photo smaller…</span>}
                  </div>
                )}
                {recSecs !== null && (
                  <div className="mb-2 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                    <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600"/>Recording… {Math.floor(recSecs / 60)}:{String(recSecs % 60).padStart(2, '0')}
                    <Button size="sm" className="ml-auto h-8 bg-red-600 hover:bg-red-700" onClick={() => stopRecording(false)}><Square className="mr-1 h-3.5 w-3.5"/>Stop</Button>
                    <Button size="sm" variant="ghost" className="h-8" onClick={() => stopRecording(true)}>Cancel</Button>
                  </div>
                )}
                <input ref={fileInputRef} type="file" multiple hidden accept="image/jpeg,image/png,image/webp,image/gif,audio/*,application/pdf,.pdf,.mp3,.m4a,.ogg,.opus,.wav"
                  onChange={e => { addFiles(e.target.files); e.target.value = ''; }}/>
                <div className="flex gap-2">
                  <div className="flex flex-col justify-end gap-1">
                    <Button type="button" variant="outline" size="icon" className="h-9 w-9" title="Attach a photo, audio or PDF" aria-label="Attach a file"
                      disabled={chatLocked || preparing || recSecs !== null} onClick={() => fileInputRef.current?.click()}><Paperclip className="h-4 w-4"/></Button>
                    <Button type="button" variant="outline" size="icon" className="h-9 w-9" title="Record a voice note" aria-label="Record a voice note"
                      disabled={chatLocked || recSecs !== null} onClick={startRecording}><Mic className="h-4 w-4"/></Button>
                  </div>
                  {BILL_ROLES.includes(user?.role) && (
                    <Button type="button" variant="outline" size="icon" className="h-9 w-9 self-end" title="Attach a bill" aria-label="Attach a bill"
                      disabled={chatLocked || recSecs !== null} onClick={() => setBillPickerOpen(true)}><Receipt className="h-4 w-4"/></Button>
                  )}
                  <Textarea
                    rows={2}
                    value={message}
                    onChange={e => setMessage(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendMessage();
                      }
                    }}
                    disabled={chatLocked}
                    onPaste={e => { const files = Array.from(e.clipboardData?.files || []); if (files.length) { e.preventDefault(); addFiles(files); } }}
                    placeholder={ticketWaitingForAccept ? 'Waiting for counselor to accept...' : active.kind === 'ticket' && active.ticket?.status === 'Closed' ? 'Ticket is closed' : 'Type your message, or attach a photo, audio, PDF or bill...'}
                  />
                  <Button onClick={sendMessage} disabled={(!message.trim() && !pending.length && !pendingBill) || chatLocked || sending || preparing || recSecs !== null} className="self-end">
                    {sending ? <Loader2 className="h-4 w-4 animate-spin"/> : <Send className="h-4 w-4"/>}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <BillPicker open={billPickerOpen} onClose={() => setBillPickerOpen(false)} onPick={b => { setPendingBill(b); setBillPickerOpen(false); }}/>

      <Dialog open={newChatOpen} onOpenChange={setNewChatOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>New Team Chat</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Group name</Label>
              <Input
                value={chatForm.title}
                onChange={e => setChatForm(p => ({ ...p, title: e.target.value }))}
                placeholder={chatForm.participantIds.length > 1 ? 'Required for group' : 'Direct chat uses member name'}
              />
              <p className="text-xs text-muted-foreground mt-1">Select one member for direct chat. Select multiple members to create a group.</p>
            </div>
            <div>
              <Label>Team members</Label>
              <div className="mt-2 max-h-72 overflow-y-auto rounded-lg border divide-y">
                {teamUsers.length === 0 ? (
                  <div className="p-4 text-sm text-muted-foreground">No team users found</div>
                ) : teamUsers.map(u => (
                  <label key={u._id} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-accent">
                    <input type="checkbox" checked={chatForm.participantIds.includes(u._id)} onChange={() => toggleUser(u._id)}/>
                    <Avatar user={u} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{u.name}</div>
                      <div className="text-xs text-muted-foreground truncate">{u.role}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewChatOpen(false)}>Cancel</Button>
            <Button onClick={createChat} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={ticketOpen} onOpenChange={setTicketOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Raise Help Ticket</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Subject *</Label><Input value={ticketForm.subject} onChange={e => setTicketForm(p => ({ ...p, subject: e.target.value }))} placeholder="e.g. Payment verification issue"/></div>
            <div>
              <Label>Priority</Label>
              <Select value={ticketForm.priority} onValueChange={v => setTicketForm(p => ({ ...p, priority: v }))}>
                <SelectTrigger><SelectValue/></SelectTrigger>
                <SelectContent>
                  {['Low', 'Normal', 'High', 'Urgent'].map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Student Reference</Label>
              <Select value={ticketForm.studentId || 'none'} onValueChange={v => setTicketForm(p => ({ ...p, studentId: v === 'none' ? '' : v }))}>
                <SelectTrigger><SelectValue placeholder="Select student if this query is student-related"/></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No student reference</SelectItem>
                  {centerStudents.map(s => (
                    <SelectItem key={s._id} value={s._id}>
                      {s.name}{s.enrollmentNumber ? ` - ${s.enrollmentNumber}` : ''}{s.courseName ? ` - ${s.courseName}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">Select a student only when the query is related to a specific student.</p>
            </div>
            <div><Label>Message *</Label><Textarea rows={5} value={ticketForm.message} onChange={e => setTicketForm(p => ({ ...p, message: e.target.value }))} placeholder="Describe the issue clearly..."/></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTicketOpen(false)}>Cancel</Button>
            <Button onClick={createTicket} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-1 animate-spin"/>}Submit Ticket</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(statusDialog)} onOpenChange={open => {
        if (!open) {
          setStatusDialog(null);
          setStatusNote('');
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {statusDialog?.status === 'Resolved'
                ? 'Resolve Ticket'
                : active?.ticket?.status === 'Resolved' || active?.ticket?.resolvedAt
                  ? 'Close Ticket'
                  : 'Close Without Resolution'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>
              {statusDialog?.status === 'Resolved'
                ? 'Resolution details *'
                : active?.ticket?.status === 'Resolved' || active?.ticket?.resolvedAt
                  ? 'Close note'
                  : 'Reason *'}
            </Label>
            <Textarea
              rows={5}
              value={statusNote}
              onChange={e => setStatusNote(e.target.value)}
              placeholder={
                statusDialog?.status === 'Resolved'
                  ? 'Write what solution was given...'
                  : active?.ticket?.status === 'Resolved' || active?.ticket?.resolvedAt
                    ? 'Optional final close note...'
                    : 'Write proper reason why this ticket is being closed without resolution...'
              }
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusDialog(null)}>Cancel</Button>
            <Button onClick={submitTicketStatus} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin"/>}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={avatarOpen} onOpenChange={setAvatarOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Choose Avatar</DialogTitle></DialogHeader>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
            {AVATAR_OPTIONS.map(opt => {
              const selected = (user?.avatarSeed || '') === opt.seed;
              return (
                <button
                  key={opt.seed}
                  type="button"
                  onClick={() => chooseAvatar(opt.seed)}
                  disabled={saving}
                  className={cn(
                    'rounded-lg border p-3 text-center transition hover:bg-accent',
                    selected && 'border-primary bg-primary/10 ring-2 ring-primary/30'
                  )}
                >
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border bg-muted text-3xl shadow-sm" style={{ background: opt.bg }}>
                    <span className="leading-none">{opt.emoji}</span>
                  </div>
                  <div className="mt-2 text-xs font-medium">{opt.label}</div>
                </button>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAvatarOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
