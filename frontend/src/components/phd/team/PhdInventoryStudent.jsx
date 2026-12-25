import { useState } from 'react';
import { ArrowLeft, Building2, FileText, Inbox, Loader2, PackageCheck, Phone, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { phdTeamApi } from '@/lib/api';
import { openAdmissionOfferLetter } from '@/lib/phdLetters';
import { PHD_LISTS, phdItemsCount, phdStatus } from '@/lib/phd';
import { PhdCard } from './PhdScholarParts';
import { PhdItemRows } from './PhdItemLists';
import { PhdEntranceResultDialog } from './PhdEntranceResultDialog';
import { PhdLetterEditor } from './PhdLetterEditor';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const LIST_ICONS = { demands: Inbox, deliverables: PackageCheck };

// One student's inventory: two tabs, Demands (what we take) and Deliverables (what we give). The coordinator adds the lines
// and ticks them; canAct false (Admin): to look at.
// suggestions: { demands: [names], deliverables: [names] } used for other students, to add with one click
export function PhdInventoryStudent({ student, suggestions, canEditLetter, canAct, onBack, onChanged }) {
  const [list, setList] = useState('demands');
  const [text, setText] = useState({ demands: '', deliverables: '' });
  const [busy, setBusy] = useState('');   // '' | 'add' | the _id of the line being saved
  const [resultOpen, setResultOpen] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerEdit, setOfferEdit] = useState(null);
  const [savingOffer, setSavingOffer] = useState(false);
  const offer = student.entranceResult?.offer;
  const words = PHD_LISTS[list];
  const items = student[list] || [];
  const st = phdStatus(student.status);
  const has = new Set(items.map(i => i.name.toLowerCase()));
  const offers = (suggestions[list] || []).filter(name => !has.has(name.toLowerCase())).slice(0, 15);

  async function run(key, work) {
    setBusy(key);
    try { onChanged(await work()); return true; }
    catch (e) { toast.error(e.message || 'Could not save'); return false; }
    finally { setBusy(''); }
  }
  const add = names => run('add', () => phdTeamApi.addItems(student._id, list, names));
  async function addTyped() {
    const names = text[list].split('\n').map(x => x.trim()).filter(Boolean);
    if (!names.length) return toast.error(`Write the ${words.label.toLowerCase()} to add`);
    if (await add(names)) setText(t => ({ ...t, [list]: '' }));
  }

  // the letters made in the CRM: a button beside their line
  const letterButton = item => {
    if (item._id === 'admission_offer_letter') {
      return offer ? (
        <Button size="sm" variant="outline" onClick={() => setOfferOpen(true)} className="mr-4 h-9 shrink-0 border-teal-600 text-teal-800">
          <FileText className="mr-1.5 h-4 w-4" />Offer letter
        </Button>
      ) : <span className="mr-4 text-xs text-slate-500">Generate the entrance result first</span>;
    }
    return item._id === 'entrance_exam_letter' && (canAct || student.entranceResult) && (
    <Button size="sm" variant="outline" onClick={() => setResultOpen(true)} className="mr-4 h-9 shrink-0 border-teal-600 text-teal-800 hover:bg-teal-50">
      <FileText className="mr-1.5 h-4 w-4" />{student.entranceResult ? 'Result letter' : 'Entrance result'}
    </Button>
    );
  };

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900">
        <ArrowLeft className="h-4 w-4" />PhD Inventory
      </button>

      <header className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{student.name}</h1>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>
          {student.enrollmentNumber && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-700">{student.enrollmentNumber}</span>}
        </div>
        <p className="mt-1 text-sm text-slate-700">{[student.subject && `PhD in ${student.subject}`, student.universityName, student.session && `Session ${student.session}`].filter(Boolean).join(' · ')}</p>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
          <span className="flex items-center gap-1.5 font-semibold text-slate-700"><Building2 className="h-3.5 w-3.5" />{[student.center?.name, student.center?.city].filter(Boolean).join(', ') || 'Centre not found'}</span>
          {student.phone && <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{student.phone}</span>}
        </div>
      </header>

      <div role="tablist" aria-label="Demands or deliverables" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {Object.entries(PHD_LISTS).map(([key, w]) => {
          const Icon = LIST_ICONS[key];
          const on = list === key;
          const { done, total } = phdItemsCount(student[key]);
          return (
            <button key={key} type="button" role="tab" aria-selected={on} onClick={() => setList(key)}
              className={`flex items-center gap-3 rounded-2xl border bg-white p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${on ? 'border-teal-700 ring-1 ring-teal-700' : 'border-slate-200 hover:bg-slate-50'}`}>
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${on ? 'bg-teal-700 text-white' : 'bg-teal-50 text-teal-700'}`}><Icon className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold text-slate-900">{w.label}</span>
                <span className="block text-sm text-slate-600">{w.about}</span>
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${total && done === total ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>{total ? `${done} of ${total}` : 'Empty'}</span>
            </button>
          );
        })}
      </div>

      <div className={`grid grid-cols-1 items-start gap-4 ${canAct ? 'xl:grid-cols-3' : ''}`}>
        <div className="xl:col-span-2">
          <PhdCard title={words.label} about={canAct ? words.tickHint : ''} flush>
            {items.length ? (
              <PhdItemRows list={list} items={items} canEdit={canAct} busy={busy} extra={list === 'deliverables' ? letterButton : undefined}
                onTick={item => run(item._id, () => phdTeamApi.tickItem(student._id, list, item._id, !item.done))}
                onRemove={item => run(item._id, () => phdTeamApi.removeItem(student._id, list, item._id))} />
            ) : (
              <p className="px-5 py-12 text-center text-sm text-slate-500">{canAct ? `No ${words.label.toLowerCase()} yet. Add the first one.` : 'Nothing in the list yet'}</p>
            )}
          </PhdCard>
        </div>

        {canAct && (
          <PhdCard title={`Add ${words.label.toLowerCase()}`}>
            <Label htmlFor="phd-inv-add" className="text-xs font-semibold text-slate-600">One on each line</Label>
            <Textarea id="phd-inv-add" rows={4} value={text[list]} onChange={e => setText(t => ({ ...t, [list]: e.target.value }))} className="mt-1 border-slate-200" />
            <Button onClick={addTyped} disabled={!!busy} className="mt-3 h-10 w-full bg-teal-700 text-white hover:bg-teal-800">
              {busy === 'add' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4" />}Add to list
            </Button>
            {offers.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-600">Used for other students</h3>
                  {offers.length > 1 && <button type="button" onClick={() => add(offers)} disabled={!!busy} className="text-xs font-semibold text-teal-700 hover:underline">Add all {offers.length}</button>}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {offers.map(name => (
                    <button key={name} type="button" onClick={() => add([name])} disabled={!!busy}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-left text-xs font-medium text-slate-700 hover:border-teal-500 hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
                      <Plus className="h-3 w-3 shrink-0" />{name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </PhdCard>
        )}
      </div>

      {offerOpen && offer && <Dialog open onOpenChange={open => {
        if (!open && !savingOffer) { setOfferEdit(null); setOfferOpen(false); }
      }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Admission offer letter</DialogTitle>
            <DialogDescription>{student.name} / Session {student.session || 'unspecified'}</DialogDescription>
          </DialogHeader>
          {canEditLetter && offerEdit ? <PhdLetterEditor initial={offerEdit.values} busy={savingOffer} setBusy={setSavingOffer} onClose={() => setOfferEdit(null)}
            fields={[['name', 'Student name', 'text'], ['childOf', 'Parent / guardian line', 'text'],
              ['address', 'Address', 'text'], ['subject', 'Research area', 'text'], ['date', 'Offer date', 'date', offerEdit.dates]]}
            onSave={async changes => onChanged(await phdTeamApi.editAdmissionOffer(student._id, {
              ...changes, savedAt: offerEdit.savedAt, sourceSavedAt: offerEdit.sourceSavedAt,
            }))} /> : (
            <section aria-label="On the letter" className="rounded-xl border border-slate-200">
              <dl className="divide-y divide-slate-100 px-4 text-sm">
                {[
                  ['Student', offer.name], ['Parent / guardian', offer.childOf], ['Address', offer.address],
                  ['Research area', offer.subject], ['Ref No.', offer.ref], ['Offer date', offer.date],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 py-2">
                    <dt className="shrink-0 text-slate-500">{label}</dt>
                    <dd className="min-w-0 break-words text-right font-medium text-slate-900">{value || '—'}</dd>
                  </div>
                ))}
              </dl>
              <div className="border-t border-slate-200 p-4">
                {canEditLetter && <Button variant="outline" className="mb-2 w-full" onClick={() => setOfferEdit({
                  values: { name: offer.name, childOf: offer.childOf, subject: offer.subject, address: offer.address, date: offer.date.split('/').reverse().join('-') },
                  dates: offer.dateOptions, savedAt: offer.savedAt, sourceSavedAt: student.entranceResult.savedAt ?? null,
                })}>Edit letter details</Button>}
                <Button variant="outline" className="h-11 w-full border-teal-600 text-teal-800" onClick={() => openAdmissionOfferLetter(offer)}>
                  <FileText className="mr-1.5 h-4 w-4" />Open letter
                </Button>
              </div>
            </section>
          )}
        </DialogContent>
      </Dialog>}
      {resultOpen && <PhdEntranceResultDialog canEditLetter={canEditLetter} student={student} canAct={canAct} onClose={() => setResultOpen(false)} onSaved={onChanged} />}
    </div>
  );
}
