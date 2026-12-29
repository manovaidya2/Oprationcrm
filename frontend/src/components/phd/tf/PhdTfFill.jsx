import { useId, useState } from 'react';
import { FileText, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { phdTfApi } from '@/lib/api';
import { PHD_FILE_ACCEPT, phdFileProblem } from '@/lib/phd';
import { PhdNoteDialog } from './PhdNoteDialog';

const MB = 50;   // as on the server: a whole thesis can be big

// The final PDF and / or the link of one demand. It is ticked by it, and PhD Inventory gets it at once. An empty one can also be
// marked as done without either; what Publisher 1 made is received with the file or the link.
export function PhdTfFill({ scholar, w, onClose, onDone }) {
  const id = useId();
  const [file, setFile] = useState(null);
  const [link, setLink] = useState(w.link);
  const received = w.state === 'publisher';
  const nothing = !file && !link.trim();
  const same = w.done && !file && link.trim() === w.link;
  const choose = e => {
    const chosen = e.target.files?.[0];
    e.target.value = '';
    const problem = phdFileProblem(chosen, MB);
    if (problem) toast.error(problem); else if (chosen) setFile(chosen);
  };
  return (
    <PhdNoteDialog open onClose={onClose} title={received ? `${w.name}: received from Publisher 1` : w.name}
      about={received ? `${scholar.name}. Upload the PDF, or write the link, or both.` : `${scholar.name}. What you upload shows in PhD Inventory, on this demand.`}
      ready={!same && !(received && nothing)} action={received ? 'Mark received' : w.done ? 'Save' : nothing ? 'Mark as done without a file' : 'Save'} tone="bg-emerald-700 hover:bg-emerald-800"
      onDone={async () => { onDone(await phdTfApi.fill(scholar._id, w.item, link.trim(), file)); toast.success(nothing && !w.file ? `${w.name} marked as done` : `${w.name} saved. It is in PhD Inventory now.`); }}>
      <div>
        <div className="text-sm font-medium text-slate-900">Final PDF</div>
        <label htmlFor={`${id}-file`} className="mt-1 flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-400 bg-white px-4 py-2.5 hover:border-violet-500 hover:bg-violet-50 focus-within:ring-2 focus-within:ring-violet-600">
          {file || w.file ? <FileText className="h-5 w-5 shrink-0 text-violet-800" /> : <Upload className="h-5 w-5 shrink-0 text-violet-800" />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-slate-900">{file?.name || w.file?.fileName || 'Choose a file'}</span>
            <span className="block text-xs text-slate-600">{file || w.file ? 'Choose another file to change it' : `PDF or photo, up to ${MB} MB`}</span>
          </span>
          <input id={`${id}-file`} type="file" accept={PHD_FILE_ACCEPT} onChange={choose} className="sr-only" />
        </label>
      </div>
      <div>
        <label htmlFor={`${id}-link`} className="text-sm font-medium text-slate-900">Link <span className="font-normal text-slate-500">(optional)</span></label>
        <Input id={`${id}-link`} inputMode="url" maxLength={1000} value={link} onChange={e => setLink(e.target.value)} className="mt-1 h-10 border-slate-200 bg-white" />
      </div>
    </PhdNoteDialog>
  );
}
