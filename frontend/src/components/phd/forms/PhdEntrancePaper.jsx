import { Plus, X } from 'lucide-react';
import {
  EMPTY_EXPERIENCE, ENTRANCE_DECLARATION, PHD_ACADEMICS, PHD_EMPLOYMENT_NATURE, PHD_FROM_EXAM, PHD_JOB_NATURE, PHD_SOCIAL, PHD_STUDY,
  ageOn, examPercent, experienceTotal, isIndianText, paperId, usePaper,
} from '@/lib/phdForms';
import { PaperDigits, PaperChoice, PaperField, PaperItem, PaperPhoto, PaperSheet, PaperSignature, PaperTable } from './PaperParts';

const phone = v => v.replace(/[^\d+ ]/g, '').slice(0, 16);

// The university's Entrance Exam Form. What the Application Form already has is shown here filled (light blue) and is
// changed there.
export default function PhdEntrancePaper() {
  const { data, set, marks, readOnly, team } = usePaper();   // team: the PhD Accountant is correcting it
  const e = data.entranceForm;
  const exams = data.applicationForm.exams;
  const indian = isIndianText(data.applicationForm.nationality);
  const minority = !PHD_SOCIAL.includes(data.category);
  const address = [data.address, data.pinCode].filter(Boolean).join(' - ');
  const rows = e.experience;
  const setRows = next => set('entranceForm.experience', next);

  const academics = [
    { key: 'degree', label: 'Degree', width: '14%' },
    { key: 'discipline', label: 'Discipline', width: '16%' },
    { key: 'mode', label: 'Full Time / Part Time / Distance / Weekend', width: '14%', options: PHD_STUDY },
    { key: 'university', label: 'University / College', width: '19%' },
    { key: 'passed', label: 'Month & Year of passing', width: '14%', type: 'month', placeholder: 'YYYY-MM' },
    { key: 'percent', label: '% of Marks / CGPA', width: '9%' },
    { key: 'division', label: 'Class', width: '9%' },
  ];
  // UG and PG: these three come from the Application Form's table
  const fromFirst = (i, key) => {
    const exam = exams[PHD_FROM_EXAM[PHD_ACADEMICS[i]]];
    if (!exam) return null;
    if (key === 'university') return { locked: true, value: exam.board };
    if (key === 'discipline') return { locked: true, value: exam.subject };
    if (key === 'percent') return { locked: true, value: examPercent(exam) };
    return null;
  };
  const experience = [
    { key: 'organization', label: 'Name of Organization', width: '27%' },
    { key: 'designation', label: 'Designation', width: '20%' },
    { key: 'from', label: 'From', width: '14%', type: 'month', placeholder: 'YYYY-MM' },
    { key: 'to', label: 'To (empty = till now)', width: '14%', type: 'month', placeholder: 'YYYY-MM' },
    { key: 'nature', label: 'Regular / Temporary / Contract', width: '14%', options: PHD_JOB_NATURE },
    { key: 'total', label: 'Total', width: '11%' },
  ];

  return (
    <PaperSheet title={<>ENTRANCE EXAM FORM FOR ADMISSION TO<br className="sm:hidden" /> Ph.D. PROGRAMME</>}>
      {!readOnly && <p className="mt-3 text-center text-xs text-slate-600"><span className="mr-1.5 inline-block h-3 w-5 border border-sky-200 bg-sky-50 align-[-1px]" />Light blue is filled from the Application Form. To change it, {team ? 'open the Application Form tab' : 'go back to that form'}.</p>}
      <div className="mt-4 flex flex-col-reverse gap-4 md:flex-row md:justify-between">
        <div className="min-w-0 flex-1">
          <PaperField path="entranceForm.faculty" label="Faculty of Registration" locked={!team} emptyText="The PhD Coordinator will fill this later" className="py-2.5" labelClass="font-semibold !text-slate-900" />
          <PaperItem no={1}><PaperField path="name" label="Name (in Block Letters)" locked /></PaperItem>
          <div className="grid sm:grid-cols-2 sm:gap-x-6">
            <PaperItem no="2a"><PaperField path="dob" label="Date of Birth" type="date" locked /></PaperItem>
            <PaperItem no="2b"><PaperField path="dob" label="Age" value={ageOn(data.dob, e.date) === '' ? '' : `${ageOn(data.dob, e.date)} years`} locked /></PaperItem>
          </div>
          <PaperItem no={3} title="Gender"><PaperChoice path="gender" label="Gender" options={['Male', 'Female', ...(data.gender === 'Other' ? ['Other'] : [])]} locked /></PaperItem>
        </div>
        <div className="self-center md:self-start"><PaperPhoto fromFirst /></div>
      </div>
      <PaperItem no={4} title="Nationality"><PaperChoice path="applicationForm.nationality" label="Nationality" value={indian ? 'Indian' : 'Foreign'} options={['Indian', 'Foreign']} locked /></PaperItem>
      {indian ? <PaperItem no={5} title="If Foreign National" hint="(not needed, the student is Indian)" /> : (
        <PaperItem no={5} title="If Foreign National">
          <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
            <PaperField path="entranceForm.country" label="Country" need />
            <PaperField path="entranceForm.passportNo" label="Passport No." need upper />
          </div>
        </PaperItem>
      )}
      <PaperItem no={6} title="Social Status" need={minority}>
        {minority ? <PaperChoice path="entranceForm.socialStatus" label="Social status" options={PHD_SOCIAL} /> : <PaperChoice path="category" label="Social status" options={PHD_SOCIAL} locked />}
      </PaperItem>
      <PaperItem no={7} title="Id Proof" hint="(keep a photo copy of this ID in the documents PDF)">
        <div className="space-y-2">
          <PaperDigits path="aadharNumber" label="7a) Aadhaar No." length={12} locked />
          {(!data.aadharNumber || e.voterId || e.drivingLicence || e.pan) && (
            <>
              <p className="pt-1 text-sm text-slate-700">If Aadhaar is not available, provide the following details:</p>
              <div className="grid gap-x-6 gap-y-2 md:grid-cols-3">
                <PaperField path="entranceForm.voterId" label="7b) Voter ID No." upper />
                <PaperField path="entranceForm.drivingLicence" label="7c) Driving License No." upper />
                <PaperField path="entranceForm.pan" label="7d) PAN Card No." upper />
              </div>
            </>
          )}
        </div>
      </PaperItem>
      <PaperItem no={8} title="Marital Status" need><PaperChoice path="entranceForm.maritalStatus" label="Marital status" options={['Single', 'Married']} /></PaperItem>
      <PaperItem no={9} title="Contact details">
        <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
          <PaperField path="phone" label="Mobile No. 1" locked />
          <PaperField path="entranceForm.mobile2" label="Mobile No. 2" type="tel" clean={phone} />
          <PaperField path="email" label="Personal Email ID" locked />
          <PaperField path="entranceForm.emailOfficial" label="Official Email ID" type="email" />
          <PaperField path="address" label="a) Address for Communication" value={address} locked className="md:col-span-2" />
          <div className="md:col-span-2">
            <PaperField path="entranceForm.permanentAddress" label="b) Permanent Address" need value={e.permanentSame ? address : undefined} locked={e.permanentSame} maxLength={280} />
            {!readOnly && (
              <label className="mt-1.5 flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={e.permanentSame} onChange={ev => set('entranceForm.permanentSame', ev.target.checked)} className="h-4 w-4 accent-teal-700" />
                Permanent address is the same as a)
              </label>
            )}
          </div>
        </div>
      </PaperItem>
      <PaperItem no={10} title="Details of Academic qualifications">
        <PaperTable path="entranceForm.academics" first="Level" rows={PHD_ACADEMICS} cols={academics} cell={fromFirst} minWidth={860} />
      </PaperItem>
      <PaperItem no={11} title="Professional Experience" hint="(Teaching / Research / Industrial, if any)">
        {rows.length > 0 && (
          <PaperTable path="entranceForm.experience" first="S. No." rows={rows.map((_, i) => i + 1)} cols={experience} minWidth={820}
            cell={(i, key) => (key === 'total' ? { locked: true, value: experienceTotal(rows[i].from, rows[i].to) } : null)}
            after={i => (
              <button type="button" onClick={() => setRows(rows.filter((_, n) => n !== i))} aria-label={`Remove experience ${i + 1}`} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-4 w-4" /></button>
            )} />
        )}
        {rows.length === 0 && readOnly && <p className="text-sm text-slate-500">None</p>}
        {!readOnly && rows.length < 15 && (
          <button type="button" onClick={() => setRows([...rows, { ...EMPTY_EXPERIENCE }])} className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-teal-300 px-3 py-1.5 text-sm font-medium text-teal-800 hover:bg-teal-50">
            <Plus className="h-4 w-4" />{rows.length ? 'Add another' : 'Add experience'}
          </button>
        )}
      </PaperItem>
      <PaperItem no={12} title="Details of present employment" hint="(if any)">
        <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
          <PaperField path="entranceForm.employment.employer" label="i) Name and address of the employer" className="md:col-span-2" />
          <PaperField path="entranceForm.employment.designation" label="ii) Designation" className="md:col-span-2" />
          <div className="md:col-span-2 md:flex md:items-center md:gap-2"><span className="text-sm text-slate-700">iii) Nature of employment</span><PaperChoice path="entranceForm.employment.nature" label="Nature of employment" options={PHD_EMPLOYMENT_NATURE} /></div>
          <PaperField path="entranceForm.employment.since" label="iv) Employed since" type="month" placeholder="YYYY-MM" />
          <PaperField path="entranceForm.employment.totalYears" label="v) Total years of experience" />
        </div>
      </PaperItem>
      <PaperItem no={13} title="List of publications in refereed / peer reviewed Journals / Research work" hint="(if any)">
        <PaperField path="entranceForm.publications" area={3} />
        {!readOnly && <p className="mt-1 text-xs text-slate-500">If the list is long, put the sheet in the documents PDF.</p>}
      </PaperItem>
      <PaperItem no={14}><PaperField path="entranceForm.majorArea" label="Proposed Major Area for Ph.D. programme" need /></PaperItem>

      <section className="mt-6">
        <h3 className="text-center text-sm font-bold tracking-wide text-slate-900 underline underline-offset-4">DECLARATION</h3>
        <label className={`mt-3 flex items-start gap-3 rounded p-2 text-sm leading-6 text-slate-800 ${readOnly ? '' : 'cursor-pointer hover:bg-slate-50'} ${marks.has('entranceForm.agreed') ? 'bg-red-50 ring-1 ring-red-500' : ''}`}>
          <input id={paperId('entranceForm.agreed')} type="checkbox" checked={e.agreed} disabled={readOnly} onChange={ev => set('entranceForm.agreed', ev.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-teal-700" />
          <span>{ENTRANCE_DECLARATION}</span>
        </label>
        <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full space-y-2 sm:max-w-xs">
            <PaperField path="entranceForm.place" label="Place" />
            <PaperField path="entranceForm.date" label="Date" need type="date" />
          </div>
          <div className="self-center sm:self-end"><PaperSignature field="studentSignature" caption="Signature of Candidate" fromFirst /></div>
        </div>
      </section>
    </PaperSheet>
  );
}
