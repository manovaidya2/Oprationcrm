import { useState } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { MEDIA, phdAccountantApi } from '@/lib/api';
import { PaperContext } from '@/lib/phdForms';
import { usePhdPaper } from '@/lib/usePhdPaper';
import PhdApplicationPaper from './PhdApplicationPaper';
import PhdEntrancePaper from './PhdEntrancePaper';

const FORMS = [[1, 'Application Form'], [2, 'Entrance Exam Form']];

// The PhD Accountant corrects what the centre filled, on the same form sheets. Both forms are open together (tabs), because
// the second one shows the matching answers of the first. start: 1 | 2, the form to open; onSaved(fresh scholar).
export default function PhdFormsEditor({ scholar, start = 1, onClose, onSaved }) {
  const { data, dirty, files, paper } = usePhdPaper(scholar);
  const [form, setForm] = useState(start);
  const [saving, setSaving] = useState(false);
  const pdf = (scholar.documents || [])[0];

  function close() {
    if (saving || (dirty && !confirm('Close without saving the corrections?'))) return;
    onClose();
  }
  async function save() {
    setSaving(true);
    try {
      const fresh = await phdAccountantApi.editForms(scholar._id, data, files());
      toast.success('Corrections saved');
      onSaved(fresh);
      onClose();
    } catch (e) {
      toast.error(e.message || 'Could not save the corrections');
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open) close(); }}>
      <DialogContent className="flex h-[94vh] max-w-6xl flex-col gap-0 overflow-hidden bg-slate-100 p-0" onInteractOutside={e => e.preventDefault()}>
        <div className="border-b border-slate-200 bg-white px-4 py-3 pr-12 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DialogTitle>Correct the forms of {scholar.name}</DialogTitle>
            {pdf && <a href={`${MEDIA}${pdf.fileUrl}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline">Open documents PDF<ExternalLink className="h-3.5 w-3.5" /></a>}
          </div>
          <DialogDescription className="mt-1">Change what does not match the documents. What you change is written in the history.</DialogDescription>
          <div role="tablist" className="mt-3 flex gap-1.5">
            {FORMS.map(([no, label]) => (
              <button key={no} type="button" role="tab" aria-selected={form === no} onClick={() => setForm(no)}
                className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${form === no ? 'bg-teal-700 text-white' : 'text-slate-700 hover:bg-slate-100'}`}>{label}</button>
            ))}
          </div>
        </div>
        <fieldset key={form} disabled={saving} className="min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-5">
          <PaperContext.Provider value={{ ...paper, team: true }}>
            {form === 1 ? <PhdApplicationPaper /> : <PhdEntrancePaper />}
          </PaperContext.Provider>
        </fieldset>
        <div className="flex justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3 sm:px-5">
          <Button variant="outline" onClick={close} disabled={saving} className="border-slate-300 text-slate-800">Cancel</Button>
          <Button onClick={save} disabled={saving || !dirty} className="bg-teal-700 text-white hover:bg-teal-800">{saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save corrections</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
