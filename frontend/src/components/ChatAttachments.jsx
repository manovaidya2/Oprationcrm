import { useEffect, useState } from 'react';
import { Download, FileText, Loader2, Receipt, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { chatApi, MEDIA } from '@/lib/api';
import { openBill, openCentreBill } from '@/lib/billPrint';
import { fmtSize } from '@/lib/compress';

// Team chat: the files and the bill of a message, and the "attach a bill" picker.
const money = v => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;
const fmtDt = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

export function MessageAttachments({ attachments, mine }) {
  if (!attachments?.length) return null;
  const images = attachments.filter(a => a.kind === 'image');
  const others = attachments.filter(a => a.kind !== 'image');
  return (
    <div className="mt-1 space-y-2">
      {images.length > 0 && (
        <div className={`grid gap-1.5 ${images.length > 1 ? 'grid-cols-2' : ''}`}>
          {images.map(a => (
            <a key={a._id || a.url} href={`${MEDIA}${a.url}`} target="_blank" rel="noreferrer" title={a.name} className="block overflow-hidden rounded-lg border border-black/10 bg-white">
              <img src={`${MEDIA}${a.url}`} alt={a.name} loading="lazy" className="max-h-64 w-full object-cover"/>
            </a>
          ))}
        </div>
      )}
      {others.map(a => a.kind === 'audio' ? (
        <div key={a._id || a.url} className="space-y-1">
          <audio controls preload="none" src={`${MEDIA}${a.url}`} className="h-10 w-64 max-w-full"/>
          <div className={`text-[11px] ${mine ? 'text-primary-foreground/75' : 'text-muted-foreground'}`}>{a.name} · {fmtSize(a.size)}</div>
        </div>
      ) : (
        <a key={a._id || a.url} href={`${MEDIA}${a.url}`} target="_blank" rel="noreferrer"
          className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm ${mine ? 'border-white/30 bg-white/10 hover:bg-white/20' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
          <FileText className={`h-5 w-5 shrink-0 ${mine ? '' : 'text-red-600'}`}/>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{a.name}</span>
            <span className={`block text-[11px] ${mine ? 'text-primary-foreground/75' : 'text-muted-foreground'}`}>PDF · {fmtSize(a.originalSize || a.size)}{a.gzip ? ` (stored ${fmtSize(a.size)})` : ''}</span>
          </span>
          <Download className="h-4 w-4 shrink-0 opacity-70"/>
        </a>
      ))}
    </div>
  );
}

export function MessageBill({ message, mine }) {
  const [busy, setBusy] = useState(false);
  const b = message.bill;
  if (!b) return null;
  async function open() {
    setBusy(true);
    try {
      const bill = await chatApi.messageBill(message._id);
      if (b.kind === 'centre') openCentreBill(bill); else openBill(bill);
    } catch (e) { toast.error(e.message || 'Could not open the bill'); } finally { setBusy(false); }
  }
  return (
    <div className={`mt-1 flex items-center gap-3 rounded-lg border px-3 py-2 ${mine ? 'border-white/30 bg-white/10' : 'border-indigo-200 bg-indigo-50'}`}>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${mine ? 'bg-white/20' : 'bg-indigo-600 text-white'}`}><Receipt className="h-4 w-4"/></span>
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-semibold">{b.billNo} · {money(b.grandDue)} due</div>
        <div className={`truncate text-xs ${mine ? 'text-primary-foreground/80' : 'text-slate-600'}`}>{b.title}{b.sub ? ` · ${b.sub}` : ''}</div>
      </div>
      <Button type="button" size="sm" variant={mine ? 'secondary' : 'outline'} className="h-8 shrink-0" disabled={busy} onClick={open}>
        {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin"/>}Open bill
      </Button>
    </div>
  );
}

// choose one of the bills this login can share (students' bills and centre bills)
export function BillPicker({ open, onClose, onPick }) {
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState(null);
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    const t = setTimeout(() => {
      chatApi.bills(search.trim()).then(r => { if (alive) setRows(r); }).catch(e => { if (alive) { setRows([]); toast.error(e.message); } });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [open, search]);
  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Receipt className="h-5 w-5 text-indigo-600"/>Attach a bill</DialogTitle></DialogHeader>
        <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-slate-400">
          <Search className="h-4 w-4"/>
          <input autoFocus value={search} onChange={e => setSearch(e.target.value)} placeholder="Bill no., student, enrollment or centre" className="flex-1 bg-transparent text-sm text-slate-900 outline-none"/>
        </label>
        <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200">
          {rows === null ? (
            <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-slate-400"/></div>
          ) : rows.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">{search ? `No bill matches “${search}”` : 'No bills to share yet'}</p>
          ) : (
            <ul className="divide-y">
              {rows.map(b => (
                <li key={`${b.kind}-${b.ref}`}>
                  <button type="button" onClick={() => onPick(b)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-indigo-50/60">
                    <Receipt className={`h-4 w-4 shrink-0 ${b.kind === 'centre' ? 'text-violet-600' : 'text-indigo-600'}`}/>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-900">{b.billNo} <span className="font-normal text-slate-500">· {b.title}</span></span>
                      <span className="block truncate text-xs text-slate-500">{[b.sub, fmtDt(b.createdAt)].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-amber-800">{money(b.grandDue)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
