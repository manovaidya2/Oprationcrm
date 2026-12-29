import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, BellRing, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { phdRwcApi } from '@/lib/api';
import { refreshNavCounts } from '@/lib/navCounts';
import { useLiveRefresh } from '@/lib/realtime';
import { phdDateTime, phdTimeLeft } from '@/lib/phd';
import { useNow } from '@/lib/useNow';

const about = i => [i.subject && `PhD in ${i.subject}`, i.centre].filter(Boolean).join(' · ');
const namesOf = works => works.map(w => w.name).join(', ');
// the students with a work that test() takes, with these works only
const pick = (items, test) => items.map(i => ({ ...i, works: i.works.filter(w => test(w, i)) })).filter(i => i.works.length);

// The Research Work Coordinator's popups, on every page; only its buttons close one. One line for each student.
//  - a new request, or a work the TF Panel sent back: at once when it comes, and after a login. OK starts the countdown.
//  - an overdue one: at every login (and when the CRM is opened again), and at the moment it gets late, until its works are
//    sent to the TF Panel for the final approval. OK closes it for now.
export default function PhdRwcAlerts() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [closed, setClosed] = useState([]);   // the overdue works closed since the CRM was opened
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const now = useNow(15000);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdRwcApi.alerts().then(list => { if (alive) setItems(list || []); }).catch(() => {});   // asked again at the next change
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load, undefined, 1500);

  const keyOf = (w, i) => `${i._id}.${w.item} ${w.dueAt}`;
  const fresh = pick(items, w => !w.dueAt);
  const late = pick(items, (w, i) => w.dueAt && phdTimeLeft(w.dueAt, now).late && !closed.includes(keyOf(w, i)));

  async function accept() {
    setBusy(true);
    try { await phdRwcApi.accept(fresh.flatMap(i => i.works.map(w => `${i._id}.${w.item}`))); setItems(await phdRwcApi.alerts()); refreshNavCounts(); }
    catch (e) { toast.error(e.message || 'Could not save. Press OK again.'); }
    finally { setBusy(false); }
  }
  const closeLate = () => setClosed(c => [...c, ...late.flatMap(i => i.works.map(w => keyOf(w, i)))]);

  const isNew = fresh.length > 0;
  const shown = isNew ? fresh : late;
  const allBack = isNew && fresh.every(i => i.works.every(w => w.back));
  const Icon = isNew ? BellRing : AlertTriangle;
  const n = shown.length;
  const title = !isNew ? (n === 1 ? 'Research Work is overdue' : `Research Work of ${n} students is overdue`)
    : allBack ? (n === 1 ? 'Research Work sent back to you' : `Research Work of ${n} students sent back to you`)
      : (n === 1 ? 'New Research Work request' : `${n} new Research Work requests`);
  return (
    <AlertDialog open={n > 0}>
      <AlertDialogContent key={isNew ? 'new' : 'late'} className="max-h-[90vh] gap-0 overflow-y-auto p-0 sm:max-w-md" onEscapeKeyDown={e => e.preventDefault()}>
        <AlertDialogHeader className="border-b border-slate-200 px-5 py-4 text-left">
          <AlertDialogTitle className="flex items-center gap-2 text-lg text-slate-900">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${isNew ? 'bg-violet-100 text-violet-800' : 'bg-red-100 text-red-700'}`}><Icon className="h-5 w-5" /></span>
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-sm text-slate-600">
            {isNew ? 'The countdown starts when you press OK.' : 'Complete the works and send them for the final approval. This alert comes at every login until then.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="divide-y divide-slate-100 px-5">
          {shown.map(i => {
            const back = isNew ? i.works.filter(w => w.back) : [], sent = i.works.filter(w => !back.includes(w));
            const dueAt = isNew ? null : i.works.map(w => w.dueAt).sort()[0];
            return (
            <li key={i._id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">{i.name}{isNew && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">{i.days} days to complete</span>}</div>
                <div className="text-xs text-slate-600">{about(i)}</div>
                {sent.length > 0 && <div className="mt-1.5 text-sm font-medium text-slate-900">{namesOf(sent)}</div>}
                {isNew ? sent.length > 0 && <div className="mt-0.5 text-xs text-slate-600">Sent{sent[0].by ? ` by ${sent[0].by}` : ''} on {phdDateTime(sent[0].at)}</div>
                  : <div className="mt-1 text-sm font-semibold text-red-700">{phdTimeLeft(dueAt, now).text} <span className="font-normal text-slate-600">· Due: {phdDateTime(dueAt)}</span></div>}
                {back.map(w => (
                  <div key={w.item} className="mt-2 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2">
                    <div className="text-sm font-semibold text-slate-900">{w.name}</div>
                    <div className="text-xs text-slate-700">Sent back{w.by ? ` by ${w.by}` : ''} on {phdDateTime(w.at)}</div>
                    <p className="mt-1 line-clamp-6 whitespace-pre-line break-words text-sm text-slate-900">{w.backNote}</p>
                  </div>
                ))}
              </div>
              {!isNew && <Button type="button" size="sm" variant="outline" onClick={() => { closeLate(); navigate(`/phd-rwc-work?request=${i._id}`); }} className="shrink-0 border-red-300 text-red-800 hover:bg-red-50">Open</Button>}
            </li>
            );
          })}
        </ul>
        <AlertDialogFooter className="border-t border-slate-200 px-5 py-4">
          <Button type="button" onClick={isNew ? accept : closeLate} disabled={busy} autoFocus className={`h-11 w-full text-white ${isNew ? 'bg-violet-700 hover:bg-violet-800' : 'bg-red-700 hover:bg-red-800'}`}>
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}OK
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
