import { useState } from 'react';
import { BadgeCheck, MessageCircle, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { phdTfApi } from '@/lib/api';
import { PHD_RWC_DAYS, phdDateTime, phdRwcSteps } from '@/lib/phd';
import { PhdNoteDialog } from './PhdNoteDialog';

const btn = 'inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2';

function Row({ scholar, w, onDone }) {
  const [asking, setAsking] = useState('');   // '' | 'back' | 'confirm'
  const { rwc } = w;
  const close = () => setAsking('');
  const last = type => phdRwcSteps(rwc).filter(s => s.type === type).at(-1);
  const onWhatsapp = last('whatsapp'), approval = last('approval');
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4 last:pb-0">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-slate-900">{w.name}</h3>
        <p className="mt-0.5 flex items-start gap-1.5 text-sm text-slate-700"><MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" /><span>{onWhatsapp.label} on {phdDateTime(onWhatsapp.at)}{onWhatsapp.by ? ` by ${onWhatsapp.by}` : ''}</span></p>
        <p className="mt-0.5 text-sm text-slate-700">{approval.label} on {phdDateTime(approval.at)}</p>
        {rwc.back && <p className="mt-1 break-words text-sm text-slate-700">Sent back on {phdDateTime(rwc.back.at)}: {rwc.back.note}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setAsking('back')} className={`${btn} border border-orange-400 bg-white text-orange-800 hover:bg-orange-50 focus-visible:ring-orange-500`}><Undo2 className="h-4 w-4" />Send back</button>
        <button type="button" onClick={() => setAsking('confirm')} className={`${btn} bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:ring-emerald-600`}><BadgeCheck className="h-4 w-4" />Verify and confirm</button>
      </div>
      <PhdNoteDialog open={asking === 'back'} onClose={close} title={`Send ${w.name} back`} about={`${scholar.name}. Your note goes to the Research Work Coordinator, and ${PHD_RWC_DAYS} days start again there for this work.`}
        noteLabel="What is to be changed" action="Send back" tone="bg-orange-700 hover:bg-orange-800"
        onDone={async note => { onDone(await phdTfApi.sendBack(scholar._id, w.item, note)); toast.success('Sent back with your note'); }} />
      <PhdNoteDialog open={asking === 'confirm'} onClose={close} title="Verify and confirm" about={`${w.name} of ${scholar.name} is right. It cannot be sent back after this. Next, upload its final PDF in Demands.`}
        action="Verify and confirm" tone="bg-emerald-700 hover:bg-emerald-800"
        onDone={async () => { onDone(await phdTfApi.confirm(scholar._id, w.item)); toast.success(`${w.name} approved. Upload its final PDF when it is ready.`); }} />
    </li>
  );
}

// What the Research Work Coordinator finished and sent for the final approval: the TF Panel verifies and confirms each work, or sends
// it back with a note. works: these demands
export function PhdTfDecision({ scholar, works, onDone }) {
  return (
    <section className="rounded-2xl border-2 border-emerald-500 bg-emerald-50/60 p-5">
      <h2 className="text-base font-bold text-slate-900">Sent to you for the final approval</h2>
      <ul className="divide-y divide-emerald-200">{works.map(w => <Row key={w.item} scholar={scholar} w={w} onDone={onDone} />)}</ul>
    </section>
  );
}
