import { useState } from 'react';
import { BadgeCheck, ChevronRight, Download, ExternalLink, FileText, Loader2, MessageCircle, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { PHD_ASK_PLACE, phdAskPlace, phdDate, phdDateTime, phdShortTime } from '@/lib/phd';
import { downloadPhdDeliverable, downloadPhdInstructions } from '@/lib/phdDeliver';
import { downloadPhdFile } from '@/lib/phdScholarFiles';
import { PhdAskSentDialog } from './PhdAskSentDialog';

const get = 'h-9 border-teal-600 text-teal-800 hover:bg-teal-50';

// The downloads of one line. A verified document made in the CRM (letter): a PDF file that is downloaded at once, no window with
// "Print" opens; an uploaded file and a link of a demand
export function PhdGet({ scholar, item, letter = false }) {
  const [busy, setBusy] = useState(false);
  const run = async work => {
    setBusy(true);
    try { await work(); } catch (e) { toast.error(e.message || 'Could not download it'); } finally { setBusy(false); }
  };
  const icon = busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />;
  return (
    <>
      {letter && <Button size="sm" variant="outline" disabled={busy} aria-label={`Download ${item.name}`} onClick={() => run(() => downloadPhdDeliverable(scholar, item))} className={get}>{icon}Download</Button>}
      {letter && item._id === 'registration_letter' && <Button size="sm" variant="outline" disabled={busy} aria-label="Download the registration instructions" onClick={() => run(() => downloadPhdInstructions(scholar))} className={get}><FileText className="mr-1.5 h-4 w-4" />Instructions</Button>}
      {item.file && <Button size="sm" variant="outline" disabled={busy} aria-label={`Download ${item.name}`} onClick={() => run(() => downloadPhdFile(scholar, item.name, item.file.fileUrl))} className={get}>{icon}Download</Button>}
      {item.link && <Button asChild size="sm" variant="outline" className={get}><a href={item.link} target="_blank" rel="noreferrer"><ExternalLink className="mr-1.5 h-4 w-4" />Open link</a></Button>}
    </>
  );
}

const chip = (color, text) => <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${color}`}>{text}</span>;

// the way of a request, step after step: what is done with its time, what is still to come as a dashed tag
const WAY = [
  { key: 'requested', icon: Send,          done: 'Requested',      at: r => r.requestedAt, by: r => r.requestedBy, box: 'border-slate-200 bg-slate-50' },
  { key: 'verified',  icon: BadgeCheck,    done: 'Verified',       at: r => r.verifiedAt,  by: r => r.verifiedBy,  box: 'border-emerald-200 bg-emerald-50', todo: 'PhD Accountant verifies' },
  { key: 'sent',      icon: MessageCircle, done: 'Sent to centre', at: r => r.sentAt,      by: r => r.sentBy,      box: 'border-teal-300 bg-teal-50',       todo: 'Send to centre on WhatsApp' },
];
const tag = 'inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] leading-4';
function Way({ request }) {
  return (
    <ol aria-label="The way of this request" className="flex flex-wrap items-center gap-x-1 gap-y-1.5">
      {WAY.map((step, i) => {
        const { key, icon: Icon, done, todo, at, by, box } = step;
        const when = at(request);
        const typed = key === 'sent';   // with its time: it is typed by hand
        return (
          <li key={key} className="flex items-center gap-1">
            {when ? (
              <span title={`${done}${by(request) ? ` by ${by(request)}` : ''}, ${phdDateTime(when)}${typed && request.sentMarkedAt ? `. Marked here ${phdDateTime(request.sentMarkedAt)}` : ''}`} className={`${tag} text-slate-700 ${box}`}>
                <Icon aria-hidden="true" className="h-3 w-3 shrink-0" /><span className="font-semibold text-slate-900">{done}</span>{typed ? phdShortTime(when) : phdDate(when)}
              </span>
            ) : <span className={`${tag} border-dashed border-slate-300 bg-white text-slate-500`}><Icon aria-hidden="true" className="h-3 w-3 shrink-0" />{todo}</span>}
            {i < WAY.length - 1 && <ChevronRight aria-hidden="true" className="h-3 w-3 shrink-0 text-slate-400" />}
          </li>
        );
      })}
    </ol>
  );
}

// One deliverable as the PhD Coordinator sees it: only its name with "Request"; then that the PhD Accountant has it; after the
// verification its download, and "Mark sent to centre" once it went to the centre on WhatsApp: the request is completed.
// onAsk(item): undefined while nothing can be asked for. onSent(fresh scholar): undefined while nothing can be marked
export function PhdAskRow({ scholar, item, onAsk, onSent, busy = false, disabled = false }) {
  const [marking, setMarking] = useState(false);
  const { request } = item;
  const place = phdAskPlace(request);   // '' | waiting | ready | sent
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-5 py-3">
      <div className="min-w-0 flex-1 basis-72 space-y-1.5">
        <p className="flex flex-wrap items-center gap-2">
          <span className="break-words text-sm font-medium text-slate-900">{item.name}</span>
          {place && chip(PHD_ASK_PLACE[place].color, PHD_ASK_PLACE[place].label)}
          {place === 'ready' && request.isNew && chip('bg-violet-100 text-violet-800', 'New')}
        </p>
        {request && <Way request={request} />}
        {place && place !== 'waiting' && !item.letter && <p className="text-xs text-slate-500">It is sent to the student: there is no document to download.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {place && place !== 'waiting' && <PhdGet scholar={scholar} item={item} letter={item.letter} />}
        {place === 'ready' && onSent && (
          <Button size="sm" aria-label={`Mark ${item.name} as sent to the centre`} onClick={() => setMarking(true)} className="h-9 bg-emerald-700 text-white hover:bg-emerald-800"><MessageCircle className="mr-1.5 h-4 w-4" />Mark sent to centre</Button>
        )}
        {!request && <Button size="sm" disabled={disabled || !onAsk} aria-label={`Request ${item.name}`} onClick={() => onAsk(item)} className="h-9 bg-teal-700 text-white hover:bg-teal-800">{busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Request</Button>}
      </div>
      {marking && <PhdAskSentDialog scholar={scholar} items={[item]} onClose={() => setMarking(false)} onDone={onSent} />}
    </li>
  );
}
