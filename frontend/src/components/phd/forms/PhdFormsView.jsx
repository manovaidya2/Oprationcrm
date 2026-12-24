import { useState } from 'react';
import { FileText } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MEDIA } from '@/lib/api';
import { PHD_IMAGES, PaperContext, phdFormData } from '@/lib/phdForms';
import PhdApplicationPaper from './PhdApplicationPaper';
import PhdEntrancePaper from './PhdEntrancePaper';

const FORMS = [['application', 'Application Form'], ['entrance', 'Entrance Exam Form']];
const NOTHING = new Set();

// The two filled forms of a scholar: a line for each (complete, or how much is left) that opens the form sheet to read.
// onFill(step): the centre can still change it (the line opens the form to fill instead).
export default function PhdFormsView({ scholar, onFill }) {
  const [open, setOpen] = useState('');
  const paper = {
    data: phdFormData(scholar), set: () => {}, pickImage: () => {}, marks: NOTHING, readOnly: true,
    images: Object.fromEntries(PHD_IMAGES.map(k => [k, scholar[k] ? `${MEDIA}${scholar[k]}` : ''])),
  };
  return (
    <>
      <ul className="space-y-2">
        {FORMS.map(([key, label], i) => {
          const missing = scholar.forms?.[key]?.missing?.length || 0;
          return (
            <li key={key} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700"><FileText className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-900">{label}</span>
                <span className={`block text-xs ${missing ? 'text-amber-700' : 'text-emerald-700'}`}>{missing ? `${missing} still to fill` : 'Complete'}</span>
              </span>
              <span className="flex shrink-0 gap-3 text-sm font-medium text-teal-700">
                {onFill && <button type="button" onClick={() => onFill(i + 1)} className="hover:underline" aria-label={`${missing ? 'Fill' : 'Edit'} the ${label}`}>{missing ? 'Fill' : 'Edit'}</button>}
                <button type="button" onClick={() => setOpen(key)} className="hover:underline" aria-label={`Open the ${label}`}>Open</button>
              </span>
            </li>
          );
        })}
      </ul>
      <Dialog open={!!open} onOpenChange={o => { if (!o) setOpen(''); }}>
        <DialogContent className="block max-h-[94vh] max-w-6xl overflow-y-auto bg-slate-100 p-3 sm:p-5">
          <DialogHeader className="mb-3 pr-8 text-left">
            <DialogTitle>{FORMS.find(([k]) => k === open)?.[1]}</DialogTitle>
            <DialogDescription>{scholar.name}</DialogDescription>
          </DialogHeader>
          {open && (
            <PaperContext.Provider value={paper}>
              {open === 'application' ? <PhdApplicationPaper /> : <PhdEntrancePaper />}
            </PaperContext.Provider>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
