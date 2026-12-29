import { useState } from 'react';
import { BadgeCheck, ChevronRight, Eye, History, MessageCircle, PencilLine, Play, Send, ShieldCheck, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { phdDate, phdDateTime, phdRwcSteps, phdShortTime, phdTimeOnly, phdWorkEvents } from '@/lib/phd';
import { PhdCard } from '@/components/phd/team/PhdScholarParts';

// ── what happens with a student's works between the TF Panel and the Research Work Coordinator; both desks see the same ──

const LOOK = {
  sent:     { icon: Send,          dot: 'bg-violet-100 text-violet-800',   box: 'border-violet-200 bg-violet-50' },
  seen:     { icon: Eye,           dot: 'bg-slate-200 text-slate-700',     box: 'border-slate-200 bg-slate-50' },
  started:  { icon: Play,          dot: 'bg-slate-200 text-slate-700',     box: 'border-slate-200 bg-slate-50' },
  whatsapp: { icon: MessageCircle, dot: 'bg-emerald-100 text-emerald-800', box: 'border-emerald-200 bg-emerald-50' },
  changes:  { icon: PencilLine,    dot: 'bg-amber-100 text-amber-900',     box: 'border-amber-300 bg-amber-50' },
  approval: { icon: BadgeCheck,    dot: 'bg-violet-100 text-violet-800',   box: 'border-violet-200 bg-violet-50' },
  back:     { icon: Undo2,         dot: 'bg-orange-100 text-orange-800',   box: 'border-orange-300 bg-orange-50' },
  approved: { icon: ShieldCheck,   dot: 'bg-emerald-700 text-white',       box: 'border-emerald-600 bg-emerald-50' },
};

// The way of one work so far in small tags, step after step, each time it was sent, changed and sent back (who did it, when it was
// marked and the notes are in the history)
export function PhdWorkTrail({ rwc }) {
  const steps = phdRwcSteps(rwc).filter(s => !['sent', 'seen'].includes(s.type));
  if (!steps.length) return null;
  return (
    <ol className="flex flex-wrap items-center gap-x-1 gap-y-1.5">
      {steps.map((s, i) => {
        const { icon: Icon, box } = LOOK[s.type];
        return (
          <li key={s.key} className="flex items-center gap-1">
            <span title={`${s.label}, ${phdDateTime(s.at)}${s.markedAt ? `. Marked here ${phdDateTime(s.markedAt)}` : ''}`}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] leading-4 text-slate-700 ${box}`}>
              <Icon aria-hidden="true" className="h-3 w-3 shrink-0" /><span className="font-semibold text-slate-900">{s.short}</span>{phdShortTime(s.at)}
            </span>
            {i < steps.length - 1 && <ChevronRight aria-hidden="true" className="h-3 w-3 shrink-0 text-slate-400" />}
          </li>
        );
      })}
    </ol>
  );
}

const ABOUT = 'Every step between the TF Panel and the Research Work Coordinator';

// Everything that happened, the newest on top, by days. works: [{ item, name, rwc }]
function Steps({ works }) {
  const [item, setItem] = useState('');   // '' = all works
  const events = phdWorkEvents(item ? works.filter(w => w.item === item) : works);
  const days = [...new Set(events.map(e => phdDate(e.at)))];
  return (
    <>
      <div role="group" aria-label="Show the history of" className="flex flex-wrap gap-2 border-b border-slate-100 px-5 py-3">
        {[{ item: '', name: 'All works' }, ...works].map(w => (
          <button key={w.item} type="button" aria-pressed={item === w.item} onClick={() => setItem(w.item)}
            className={`min-h-8 rounded-full border px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-1 ${item === w.item ? 'border-violet-700 bg-violet-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-violet-400 hover:text-violet-800'}`}>{w.name}</button>
        ))}
      </div>
      <div className="space-y-5 p-5">
        {days.map(day => (
          <section key={day}>
            <h3 className="mb-2.5 text-xs font-semibold text-slate-600">{day}</h3>
            <ol>
              {events.filter(e => phdDate(e.at) === day).map((e, i, all) => {
                const { icon: Icon, dot } = LOOK[e.type];
                return (
                  <li key={e.key} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${dot}`}><Icon className="h-4 w-4" /></span>
                      {i < all.length - 1 && <span aria-hidden="true" className="w-0.5 flex-1 bg-slate-200" />}
                    </div>
                    <div className="min-w-0 flex-1 pb-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                        <p className="text-sm font-semibold text-slate-900">{e.label}</p>
                        <time className="text-sm font-medium tabular-nums text-slate-900">{phdTimeOnly(e.at)}</time>
                      </div>
                      <p className="text-sm text-slate-700">{e.works.length === works.length && works.length > 1 ? 'All works' : e.works.join(', ')}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{e.desk}{e.by ? ` · ${e.by}` : ''}{e.markedAt ? ` · Marked here ${phdDateTime(e.markedAt)}` : ''}</p>
                      {e.note && <p className="mt-1.5 whitespace-pre-line break-words rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900">{e.note}</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </>
  );
}

// the history as a card of the page
export function PhdWorkHistory({ works }) {
  return <PhdCard flush title="History" about={ABOUT}><Steps works={works} /></PhdCard>;
}

// … or behind a button on top of the page: it opens in a panel from the right, so it takes no room on the page
export function PhdWorkHistoryButton({ works }) {
  const [open, setOpen] = useState(false);
  const count = phdWorkEvents(works).length;
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)} className="h-9 border-violet-300 text-violet-800 hover:bg-violet-50">
        <History className="mr-1.5 h-4 w-4" />History<span className="ml-1.5 rounded-full bg-violet-100 px-1.5 text-xs font-semibold tabular-nums text-violet-800">{count}</span>
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-xl">
          <SheetHeader className="border-b border-slate-200 px-5 py-4 text-left">
            <SheetTitle className="text-base text-slate-900">History</SheetTitle>
            <SheetDescription className="text-xs text-slate-600">{ABOUT}</SheetDescription>
          </SheetHeader>
          {open && <Steps works={works} />}
        </SheetContent>
      </Sheet>
    </>
  );
}
