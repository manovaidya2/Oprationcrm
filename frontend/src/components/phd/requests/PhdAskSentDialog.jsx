import { useState } from 'react';
import { toast } from 'sonner';
import { phdAskApi } from '@/lib/api';
import { refreshNavCounts } from '@/lib/navCounts';
import { PhdNoteDialog } from '@/components/phd/tf/PhdNoteDialog';
import { PhdWhenField } from '@/components/phd/PhdWhenField';

// The PhD Coordinator sent verified deliverables of a student to the centre on WhatsApp: when it happened is typed here (the time of the
// mark is saved by itself). items: the deliverables, all of them verified and not sent yet. onDone(fresh scholar)
export function PhdAskSentDialog({ scholar, items, onClose, onDone }) {
  const [at, setAt] = useState('');
  const one = items.length === 1;
  const from = new Date(Math.max(...items.map(i => +new Date(i.request.verifiedAt))));   // it was not sent before it was verified
  const centre = scholar.center?.name;
  return (
    <PhdNoteDialog open onClose={onClose} title={one ? `${items[0].name}: sent to the centre` : `${items.length} deliverables: sent to the centre`}
      about={`${scholar.name}${centre ? `, ${centre}` : ''}. Write when you sent ${one ? 'it' : 'them'} to the centre on WhatsApp. The time you mark it here is saved too. The ${one ? 'request is' : 'requests are'} completed after this.`}
      ready={!!at} action="Mark as sent" tone="bg-emerald-700 hover:bg-emerald-800"
      onDone={async () => {
        const fresh = await phdAskApi.sent(scholar._id, items.map(i => i._id), new Date(at).toISOString());
        toast.success(`${one ? items[0].name : `${items.length} deliverables`} marked as sent to the centre. ${one ? 'It is' : 'They are'} in Completed now.`);
        refreshNavCounts();
        onDone?.(fresh);
      }}>
      {!one && (
        <ul className="list-disc space-y-0.5 rounded-lg border border-slate-200 bg-slate-50 py-2.5 pl-8 pr-3 text-sm text-slate-800">
          {items.map(i => <li key={i._id} className="break-words">{i.name}</li>)}
        </ul>
      )}
      <PhdWhenField id="phd-ask-sent-when" label={`Date and time you sent ${one ? 'it' : 'them'} on WhatsApp`} value={at} onChange={setAt} from={from} />
    </PhdNoteDialog>
  );
}
