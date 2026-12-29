import { useState } from 'react';
import { Download, ExternalLink, FileText, Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { phdDate } from '@/lib/phd';
import { downloadPhdDeliverable, downloadPhdInstructions } from '@/lib/phdDeliver';
import { downloadPhdFile } from '@/lib/phdScholarFiles';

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

// One deliverable as the PhD Coordinator sees it: only its name with "Request"; then that the PhD Accountant has it; after the
// verification its download. onAsk(item): undefined while nothing can be asked for
export function PhdAskRow({ scholar, item, onAsk, busy = false, disabled = false }) {
  const { request } = item;
  const ready = request?.state === 'verified';
  const about = ready ? `Verified on ${phdDate(request.verifiedAt)}${item.letter ? '' : '. It is sent to the student: there is no document to download.'}` : request ? `Requested on ${phdDate(request.requestedAt)}` : '';
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="break-words text-sm font-medium text-slate-900">{item.name}</p>
        {about && <p className={`text-xs ${ready ? 'text-emerald-700' : 'text-slate-500'}`}>{about}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {ready && request.isNew && chip('bg-violet-100 text-violet-800', 'New')}
        {ready ? <PhdGet scholar={scholar} item={item} letter={item.letter} />
          : request ? chip('bg-amber-100 text-amber-800', 'With PhD Accountant')
            : <Button size="sm" disabled={disabled || !onAsk} aria-label={`Request ${item.name}`} onClick={() => onAsk(item)} className="h-9 bg-teal-700 text-white hover:bg-teal-800">{busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Request</Button>}
      </div>
    </li>
  );
}
