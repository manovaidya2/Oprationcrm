import { X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MEDIA } from '@/lib/api';
import { PHD_FILE_ACCEPT, digitsOnly, phdFileProblem, phdOrcid } from '@/lib/phd';

// Research Work: the centre only applies for it. The charge is needed (on the screens it is called a charge, not a fee); the ORCID iD and one document are optional.
// There is no list of works to tick.
// `optional`: shows the switch "Apply for Research Work" first (the admission form); without it the boxes are open (applying later).
export function PhdWorkPicker({ value, onChange, optional = true }) {
  const work = value || {};
  const set = patch => onChange({ ...work, ...patch });
  const open = !optional || !!work.selected;
  const saved = !work.removeDocument && !work.document ? work.savedDocument : null;   // the file saved earlier, still kept
  const fileErr = phdFileProblem(work.document);

  return (
    <div className="space-y-4">
      {optional && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <input type="checkbox" checked={!!work.selected} onChange={e => set({ selected: e.target.checked })}
            className="mt-0.5 h-4 w-4 shrink-0 accent-teal-700" />
          <span>
            <span className="block text-sm font-semibold text-slate-800">Apply for Research Work</span>
            <span className="block text-xs text-slate-500">Research work our PhD team does for the scholar. Its charge is separate from the admission fee.</span>
          </span>
        </label>
      )}

      {open && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="phd-work-fee" className="text-xs font-semibold text-slate-600">Research Work charge (₹) *</Label>
            <Input id="phd-work-fee" type="text" inputMode="numeric" autoComplete="off" value={work.fee ?? ''} onChange={e => set({ fee: digitsOnly(e.target.value) })}
              className="mt-1 h-11 border-slate-200 text-base font-semibold" />
          </div>
          <div>
            <Label htmlFor="phd-work-orcid" className="text-xs font-semibold text-slate-600">ORCID iD <span className="font-normal text-slate-500">(optional)</span></Label>
            <Input id="phd-work-orcid" type="text" inputMode="text" autoComplete="off" value={work.orcidId ?? ''} onChange={e => set({ orcidId: phdOrcid(e.target.value) })}
              placeholder="0000-0000-0000-0000" maxLength={19} className="mt-1 h-11 border-slate-200 text-base tabular-nums" />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="phd-work-document" className="text-xs font-semibold text-slate-600">Document <span className="font-normal text-slate-500">(optional)</span></Label>
            {saved ? (
              <div className="mt-1 flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium text-slate-800" title={saved.fileName}>{saved.fileName || 'Uploaded file'}</span>
                <a href={`${MEDIA}${saved.fileUrl}`} target="_blank" rel="noreferrer" className="shrink-0 font-medium text-teal-700 hover:underline">View</a>
                <button type="button" onClick={() => set({ removeDocument: true })} aria-label="Remove the document" title="Remove"
                  className="shrink-0 rounded-md p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <input id="phd-work-document" type="file" accept={PHD_FILE_ACCEPT}
                onChange={e => set({ document: e.target.files?.[0] || null })}
                className="mt-1 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-teal-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-teal-700" />
            )}
            {work.document && (fileErr
              ? <p className="mt-1 text-xs text-red-600">{fileErr}</p>
              : <p className="mt-1 text-xs text-emerald-600">✓ {work.document.name}</p>)}
          </div>
        </div>
      )}
    </div>
  );
}
