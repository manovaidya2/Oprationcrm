import { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { phdAskApi } from '@/lib/api';
import { PHD_TIMELINE_STATUSES, phdAskPlace } from '@/lib/phd';
import { PhdCard } from '../team/PhdScholarParts';
import { PhdAskRow } from './PhdAskRow';

// The deliverables of a student on the PhD Coordinator's page of the student: the names only. Each is asked for from the PhD Accountant,
// can be downloaded here after the accountant verified it, and is marked as sent once it went to the centre on WhatsApp.
// onChanged(fresh scholar)
export function PhdAskList({ scholar, onChanged }) {
  const [busy, setBusy] = useState('');   // '' | 'all' | the _id being asked for
  const items = scholar.deliverables || [];
  const live = PHD_TIMELINE_STATUSES.includes(scholar.status);   // the admission was sent on, and is not cancelled
  const open = items.filter(i => !i.request);
  const count = place => items.filter(i => phdAskPlace(i.request) === place).length;
  const [ready, waiting, sent] = [count('ready'), count('waiting'), count('sent')];
  const about = [ready && `${ready} to send to the centre`, waiting && `${waiting} with the PhD Accountant`, sent && `${sent} completed`].filter(Boolean).join(', ') || 'No soft copy is requested yet';
  async function ask(key, asked) {
    setBusy(key);
    try {
      onChanged(await phdAskApi.request(scholar._id, asked.map(i => i._id)));
      toast.success(`Soft copy of ${asked.length === 1 ? asked[0].name : `${asked.length} deliverables`} requested from the PhD Accountant`);
    } catch (e) { toast.error(e.message || 'Could not request it'); }
    finally { setBusy(''); }
  }
  const phases = [...new Set(items.map(i => i.phase).filter(Boolean))].sort((a, b) => a - b);
  const groups = [...phases.map(n => [`In Phase ${n}`, items.filter(i => i.phase === n)]), [phases.length ? 'Added for this student' : '', items.filter(i => !i.phase)]].filter(([, group]) => group.length);
  return (
    <PhdCard flush title="Deliverables" about={about}
      aside={live && open.length > 1 && (
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => ask('all', open)} className="border-teal-600 text-teal-800 hover:bg-teal-50">
          {busy === 'all' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Request soft copy of all {open.length}
        </Button>
      )}>
      <p className={`border-b border-slate-100 px-5 py-2.5 text-sm ${live ? 'text-slate-600' : 'bg-amber-50 text-amber-900'}`}>
        {live ? 'Press Request soft copy. After the PhD Accountant verifies it, download it, send it to the centre on WhatsApp and mark here when you sent it.' : scholar.status === 'Cancelled' ? 'This admission is cancelled. No soft copy can be requested.' : 'Send the admission to the PhD Accountant first. Then the soft copies can be requested.'}
      </p>
      {groups.map(([title, group]) => (
        <section key={title} aria-label={title || 'Deliverables'} className="border-b border-slate-200 last:border-0">
          {title && <h3 className="border-b border-slate-100 bg-slate-50 px-5 py-2 text-sm font-semibold text-teal-800">{title}</h3>}
          <ul className="divide-y divide-slate-100">
            {group.map(item => <PhdAskRow key={item._id} scholar={scholar} item={item} onAsk={live ? () => ask(item._id, [item]) : undefined} onSent={live ? onChanged : undefined} busy={busy === item._id} disabled={!!busy} />)}
          </ul>
        </section>
      ))}
    </PhdCard>
  );
}
