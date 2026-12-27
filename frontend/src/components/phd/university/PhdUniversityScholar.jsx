import { useState } from 'react';
import { ArrowLeft, BadgeCheck, Download, FileText, Loader2, Pencil, Phone } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MEDIA, phdUniversityApi } from '@/lib/api';
import { phdDate, phdDetailGroups } from '@/lib/phd';
import { monthText } from '@/lib/phdForms';
import { PHD_SCHOLAR_IMAGES, downloadPhdScholarImage, downloadPhdScholarImages } from '@/lib/phdScholarFiles';
import PhdFormsView from '@/components/phd/forms/PhdFormsView';
import { PhdCard } from '@/components/phd/team/PhdScholarParts';

// One PhD admission as the university sees it: every detail, both forms, the documents, and the enrollment number it gives.
export function PhdUniversityScholar({ scholar, onBack, onChanged }) {
  const enrolled = scholar.status === 'Enrolled';
  const [number, setNumber] = useState('');
  const [correcting, setCorrecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const asking = !enrolled || correcting;
  const [saving, setSaving] = useState('');   // the image being downloaded, or 'all'
  const images = PHD_SCHOLAR_IMAGES.filter(([field]) => scholar[field]);

  async function download(field) {
    setSaving(field);
    try {
      if (field === 'all') { const done = await downloadPhdScholarImages([scholar], 'scholar'); if (done.failed) toast.warning(`${done.failed} could not be read: download again`); }
      else await downloadPhdScholarImage(scholar, field);
    }
    catch (err) { toast.error(err.message || 'Could not download'); }
    finally { setSaving(''); }
  }

  async function save(e) {
    e.preventDefault();
    const value = number.trim();
    if (!value) return toast.error('Write the enrollment number');
    setBusy(true);
    try {
      onChanged(await phdUniversityApi.enroll(scholar._id, value));
      toast.success(enrolled ? 'Enrollment number corrected' : `${scholar.name} is enrolled`);
      setNumber(''); setCorrecting(false);
    }
    catch (err) { toast.error(err.message || 'Could not save the enrollment number'); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900">
        <ArrowLeft className="h-4 w-4" />PhD Admissions
      </button>

      <header className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5">
        {scholar.photo
          ? <img src={`${MEDIA}${scholar.photo}`} alt="" className="h-20 w-16 shrink-0 rounded-lg border border-slate-200 object-cover" />
          : <div className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-teal-700 text-xl font-bold text-white sm:flex">{scholar.name?.charAt(0)?.toUpperCase() || '?'}</div>}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{scholar.name}</h1>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${enrolled ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{enrolled ? 'Enrolled' : 'To enroll'}</span>
            {scholar.enrollmentNumber && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-700">{scholar.enrollmentNumber}</span>}
          </div>
          <p className="mt-1 text-sm text-slate-700">{[scholar.subject && `PhD in ${scholar.subject}`, scholar.session && `Session ${scholar.session}`, scholar.registrationMode].filter(Boolean).join(' · ')}</p>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
            {scholar.phone && <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{scholar.phone}</span>}
            {scholar.sentAt && <span>Sent to you on {phdDate(scholar.sentAt)}</span>}
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <div className="order-2 space-y-4 xl:order-1 xl:col-span-2">
          <PhdCard title="Details">
            <div className="space-y-5">
              {phdDetailGroups(scholar).map(group => (
                <div key={group.title}>
                  <h3 className="text-xs font-semibold text-slate-500">{group.title}</h3>
                  <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-3">
                    {group.rows.map(([label, value]) => (
                      <div key={label} className={`min-w-0 ${label === 'Address' ? 'col-span-2 md:col-span-3' : ''}`}>
                        <dt className="text-xs text-slate-500">{label}</dt>
                        <dd className={`break-words text-sm font-medium ${value ? 'text-slate-900' : 'text-slate-400'}`}>{value || 'Not filled'}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
              {(scholar.qualifications || []).length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500">Qualifications</h3>
                  <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[520px] text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
                          {['Exam', 'Course', 'Board / university', 'Year'].map(h => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}
                          <th scope="col" className="px-3 py-2 text-right font-semibold">Marks %</th>
                        </tr>
                      </thead>
                      <tbody>
                        {scholar.qualifications.map(q => (
                          <tr key={q.exam} className="border-b border-slate-100 last:border-0">
                            <th scope="row" className="px-3 py-2 text-left font-semibold text-slate-900">{q.exam}</th>
                            <td className="px-3 py-2 text-slate-800">{q.course || '—'}</td>
                            <td className="px-3 py-2 text-slate-800">{q.board || '—'}</td>
                            <td className="px-3 py-2 tabular-nums text-slate-800">{monthText(q.year) || '—'}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-slate-800">{q.percent || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </PhdCard>

          <PhdCard title="Forms" about="Open a form to read every answer, with the photograph and the signatures."><PhdFormsView scholar={scholar} /></PhdCard>

          <PhdCard title="Photograph and signatures" about="As uploaded with the forms."
            aside={images.length > 1 && (
              <Button type="button" variant="outline" disabled={!!saving} onClick={() => download('all')} className="h-9 shrink-0 border-slate-300 text-slate-800">
                {saving === 'all' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}Download all
              </Button>
            )}>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {PHD_SCHOLAR_IMAGES.map(([field, label]) => (
                <li key={field} className="flex flex-col rounded-xl border border-slate-200 p-3">
                  <div className="flex h-36 items-center justify-center overflow-hidden rounded-lg bg-slate-50">
                    {scholar[field]
                      ? <img src={`${MEDIA}${scholar[field]}`} alt={label} className="max-h-full max-w-full object-contain" />
                      : <span className="text-xs text-slate-400">Not uploaded</span>}
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-900">{label}</p>
                  {scholar[field] && (
                    <button type="button" disabled={!!saving} onClick={() => download(field)} aria-label={`Download: ${label}`}
                      className="mt-1.5 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-teal-300 text-sm font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-60">
                      {saving === field ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}Download
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </PhdCard>

          <PhdCard title="Documents">
            {(scholar.documents || []).length === 0 ? <p className="text-sm text-slate-500">No document is uploaded.</p> : (
              <ul className="space-y-2">
                {scholar.documents.map(d => (
                  <li key={d._id}>
                    <a href={`${MEDIA}${d.fileUrl}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 hover:border-teal-400 hover:bg-teal-50">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600"><FileText className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-900">{d.name || 'Documents'}</span>
                        <span className="block truncate text-xs text-slate-500">{[d.fileName, d.sizeKb ? `${d.sizeKb} KB` : ''].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="shrink-0 text-sm font-medium text-teal-700">Open</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </PhdCard>
        </div>

        <div className="order-1 xl:sticky xl:top-4 xl:order-2">
          <PhdCard title="Enrollment number">
            {enrolled && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800"><BadgeCheck className="h-4 w-4" />Enrolled</div>
                <div className="mt-1 break-all font-mono text-xl font-bold text-slate-900">{scholar.enrollmentNumber}</div>
                {scholar.enrollment?.at && <p className="mt-1 text-xs text-slate-600">Given on {phdDate(scholar.enrollment.at)}{scholar.enrollment.by?.name ? ` by ${scholar.enrollment.by.name}` : ''}</p>}
              </div>
            )}
            {asking ? (
              <form onSubmit={save} className={enrolled ? 'mt-4' : ''}>
                {!enrolled && <p className="mb-3 text-sm text-slate-600">Check the details and the documents, then give the enrollment number. The scholar becomes Enrolled.</p>}
                <Label htmlFor="phd-uni-number" className="text-sm font-semibold text-slate-900">{enrolled ? 'Correct enrollment number' : 'Enrollment number'}</Label>
                <Input id="phd-uni-number" value={number} onChange={e => setNumber(e.target.value)} maxLength={40} autoComplete="off" className="mt-1 h-11 border-slate-300 font-mono text-base" />
                <div className="mt-3 flex gap-2">
                  {enrolled && <Button type="button" variant="outline" disabled={busy} onClick={() => { setCorrecting(false); setNumber(''); }} className="h-11 flex-1 border-slate-300">Cancel</Button>}
                  <Button type="submit" disabled={busy || !number.trim()} className="h-11 flex-1 bg-teal-700 text-white hover:bg-teal-800">
                    {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <BadgeCheck className="mr-1.5 h-4 w-4" />}{enrolled ? 'Save correction' : 'Give number and enroll'}
                  </Button>
                </div>
              </form>
            ) : (
              <Button type="button" variant="outline" onClick={() => { setNumber(scholar.enrollmentNumber || ''); setCorrecting(true); }} className="mt-3 h-10 w-full border-slate-300 text-slate-800">
                <Pencil className="mr-1.5 h-4 w-4" />Correct the number
              </Button>
            )}
          </PhdCard>
        </div>
      </div>
    </div>
  );
}
