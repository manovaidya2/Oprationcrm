import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { phdDate } from '@/lib/phd';

// The PhD Coordinator's popup: the university gave (or corrected) an enrollment number. It opens on every page, at once
// when the number is given and again after a login, and stays until OK is pressed: only OK closes it.
export default function PhdEnrollmentAlerts() {
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTeamApi.enrollmentAlerts().then(list => { if (alive) setItems(list || []); }).catch(() => {});   // asked again at the next change
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load, undefined, 1500);

  async function ok() {
    const shown = items;
    setBusy(true);
    try {
      await phdTeamApi.enrollmentAlertsSeen(shown.map(i => ({ id: i._id, enrollmentNumber: i.enrollmentNumber })));
      setItems(now => now.filter(i => !shown.some(s => s._id === i._id && s.enrollmentNumber === i.enrollmentNumber)));
    }
    catch (e) { toast.error(e.message || 'Could not save. Press OK again.'); }
    finally { setBusy(false); }
  }

  const one = items.length === 1;
  return (
    <AlertDialog open={items.length > 0}>
      <AlertDialogContent className="max-h-[90vh] gap-0 overflow-y-auto p-0 sm:max-w-md" onEscapeKeyDown={e => e.preventDefault()}>
        <AlertDialogHeader className="border-b border-slate-200 px-5 py-4 text-left">
          <AlertDialogTitle className="flex items-center gap-2 text-lg text-slate-900">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><BadgeCheck className="h-5 w-5" /></span>
            {one ? 'Student enrolled' : `${items.length} students enrolled`}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-sm text-slate-600">The university has given the enrollment number{one ? '' : 's'}.</AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="divide-y divide-slate-100 px-5">
          {items.map(i => (
            <li key={i._id} className="py-3">
              <div className="text-base font-semibold text-slate-900">{i.name}</div>
              <div className="text-xs text-slate-600">{[i.subject && `PhD in ${i.subject}`, i.centre].filter(Boolean).join(' · ')}</div>
              <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                <div className="text-xs font-medium text-emerald-800">{i.corrected ? 'Enrollment number (corrected)' : 'Enrollment number'} · {phdDate(i.at)}</div>
                <div className="break-all font-mono text-lg font-bold text-slate-900">{i.enrollmentNumber}</div>
              </div>
            </li>
          ))}
        </ul>
        <AlertDialogFooter className="border-t border-slate-200 px-5 py-4">
          <Button type="button" onClick={ok} disabled={busy} autoFocus className="h-11 w-full bg-teal-700 text-white hover:bg-teal-800">
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}OK
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
