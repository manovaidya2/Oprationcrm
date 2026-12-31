import { useState } from 'react';
import { BadgeCheck, Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { phdTeamApi } from '@/lib/api';
import { PHD_CHECK_STATES, phdAskOf, phdCheckOf, phdCheckWaiting, phdDate } from '@/lib/phd';

// Verification of a document made in the CRM: where it stands, and the one step each login has.

export function PhdCheckChip({ check, className = '' }) {
  const state = PHD_CHECK_STATES[check?.state];
  if (!state) return null;
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${state.color} ${className}`}>{state.label}</span>;
}

// Under a document's details. canAct (PhD Inventory): sends it for verification. canVerify (PhD Accountant): verifies it
// (not the marksheet: that is verified in its own window), also when only the PhD Coordinator asked for it. onChanged(fresh scholar)
export function PhdCheckActions({ student, itemKey, canAct = false, canVerify = false, onChanged }) {
  const check = phdCheckOf(student, itemKey);
  const [busy, setBusy] = useState(false);
  if (!check) return null;
  const ask = canAct ? null : phdAskOf(student, itemKey);   // of the PhD Coordinator
  const asked = ask?.state === 'waiting';
  const waits = phdCheckWaiting(check) || asked;
  const by = name => (name ? ` by ${name}` : '');
  const text = {
    none: canAct ? 'Send it to the PhD Accountant. You can open it after it is verified.' : asked ? '' : 'PhD Inventory has not sent it for verification yet.',
    requested: `Sent for verification${by(check.requestedByName)} on ${phdDate(check.requestedAt)}.${canAct ? ' You can open it after it is verified.' : ''}`,
    changed: `It was changed after it was verified on ${phdDate(check.verifiedAt)}. It needs verification again.`,
    verified: `Verified${by(check.verifiedByName)} on ${phdDate(check.verifiedAt)}.`,
  }[check.state];
  const tone = check.state === 'verified' && !asked ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : waits ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-slate-200 bg-slate-50 text-slate-700';

  async function run(work, done) {
    setBusy(true);
    try { onChanged(await work()); toast.success(done); }
    catch (e) { toast.error(e.message || 'Could not save'); }
    finally { setBusy(false); }
  }

  return (
    <div className={`rounded-xl border px-4 py-3 ${tone}`}>
      {text && <p className="flex items-start gap-2 text-sm">{check.state === 'verified' && <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" />}<span>{text}</span></p>}
      {asked && <p className="text-sm">Soft copy requested by the PhD Coordinator{ask.requestedBy ? ` (${ask.requestedBy})` : ''} on {phdDate(ask.requestedAt)}.</p>}
      {canAct && check.state === 'none' && (
        <Button type="button" disabled={busy} onClick={() => run(() => phdTeamApi.requestCheck(student._id, itemKey), 'Sent to the PhD Accountant for verification')} className="mt-3 h-11 w-full bg-teal-700 text-white hover:bg-teal-800">
          {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Send for verification
        </Button>
      )}
      {canVerify && waits && (
        <Button type="button" disabled={busy} onClick={() => run(() => phdTeamApi.verifyCheck(student._id, itemKey, check.hash), asked ? 'Verified. The PhD Coordinator can download it now.' : 'Verified. PhD Inventory can open it now.')} className="mt-3 h-11 w-full bg-emerald-700 text-white hover:bg-emerald-800">
          {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <BadgeCheck className="mr-1.5 h-4 w-4" />}Verify: everything is correct
        </Button>
      )}
    </div>
  );
}
