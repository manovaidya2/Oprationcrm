import { ArrowRight, Check, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PHD_REPORT_STAGE, phdDate } from '@/lib/phd';
import { PhdCard } from '../team/PhdScholarParts';
import { PhdGet } from './PhdAskRow';

// The demands of a student on the PhD Coordinator's page of the student, to look at: what is received, with its file or link to
// download. Nothing is asked for here: the page follows every change by itself. Shodhganga and the periodic report stand last and are
// locked (item.charge): they open like the others only for a student they are requested for, with a payment, on the Research Work side
// (onOpenWork opens it), once the PhD Accountant approved that request
export function PhdDemandsLook({ scholar, onOpenWork }) {
  const items = scholar.demands || [];
  const open = items.filter(i => !i.charge).length, got = items.filter(i => i.done).length;   // the locked ones are not counted
  return (
    <PhdCard flush title="Demands" about="What we take from the student. It is updated here by itself."
      aside={items.length > 0 && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${got === open ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>{got} of {open} received</span>}>
      {items.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-500">Nothing in the list yet</p> : (
        <ul className="divide-y divide-slate-100">
          {items.map(item => {
            const report = item.charge && (scholar.reportRequests || []).find(r => r.items.some(i => i.item === item._id));
            return (
              <li key={item._id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 ${item.charge ? 'bg-slate-50' : ''}`}>
                {item.charge ? <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-200 text-slate-500"><Lock className="h-3.5 w-3.5" /></span>
                  : <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${item.done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white'}`}>{item.done && <Check className="h-4 w-4" strokeWidth={3} />}</span>}
                <div className="min-w-0 flex-1 basis-52">
                  <p className={`break-words text-sm font-medium ${item.charge ? 'text-slate-500' : 'text-slate-900'}`}>{item.name}</p>
                  {item.lines.map(([label, text]) => <p key={label} className="break-words text-sm text-slate-700">{label && <span className="text-slate-500">{label}: </span>}{text}</p>)}
                  <p className={`text-xs ${item.done ? 'text-emerald-700' : 'text-slate-500'}`}>
                    {item.done ? `Received${item.doneAt ? ` on ${phdDate(item.doneAt)}` : ''}` : item.charge ? (report ? 'Locked until its request is approved. See it in Research Work.' : 'Locked: not requested for this student. It has its own charge and is requested in Research Work.') : 'Not received yet'}
                  </p>
                  {item.hardCopy && <p className="text-xs text-slate-600">{item.hardCopy.receivedAt ? `Hard copy received on ${phdDate(item.hardCopy.receivedAt)}` : 'Hard copy is being made'}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <PhdGet scholar={scholar} item={item} />
                  {report && <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${PHD_REPORT_STAGE[report.stage].color}`}>{PHD_REPORT_STAGE[report.stage].label}</span>}
                  {item.charge && onOpenWork && <Button size="sm" variant="outline" onClick={onOpenWork} className="h-9 border-slate-300 text-slate-800">Open Research Work<ArrowRight className="ml-1.5 h-4 w-4" /></Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </PhdCard>
  );
}
