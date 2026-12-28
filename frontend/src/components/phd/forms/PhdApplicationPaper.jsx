import { APPLICATION_DECLARATION, PHD_CATEGORIES, PHD_EXAMS, PHD_LEVELS, PHD_NATIONALITY, guardianDeclaration, usePaper } from '@/lib/phdForms';
import { PaperDigits, PaperChoice, PaperField, PaperItem, PaperPhoto, PaperSheet, PaperSignature, PaperTable } from './PaperParts';

const decimal = v => v.replace(/[^\d.]/g, '').slice(0, 8);
const phone = v => v.replace(/[^\d+ ]/g, '').slice(0, 16);

// The university's Application Form
export default function PhdApplicationPaper() {
  const { data, readOnly } = usePaper();
  const a = data.applicationForm;
  const [before, ward, after] = guardianDeclaration(data.name);
  const exams = [
    { key: 'board', label: 'Board / University', width: '25%' },
    { key: 'subject', label: 'Subject', width: '21%' },
    { key: 'obtained', label: 'Obtained Marks', width: '11%', inputMode: 'decimal', clean: decimal },
    { key: 'full', label: 'Full Marks', width: '10%', inputMode: 'decimal', clean: decimal },
    { key: 'remarks', label: 'Remarks', width: '17%' },
  ];

  return (
    <PaperSheet title="APPLICATION FORM">
      <div className="mt-4 flex flex-col-reverse gap-4 md:flex-row md:justify-between">
        <div className="min-w-0 flex-1">
          <PaperItem no={1} title="Name of Course Applied" need>
            <PaperField path="subject" label="Ph.D. in" labelClass="font-semibold !text-slate-900" upper maxLength={100} />
          </PaperItem>
          <PaperItem no={2}><PaperField path="applicationForm.courseCode" label="Course Code" upper className="sm:max-w-sm" /></PaperItem>
          <PaperItem no={3} title="Level of the Course"><PaperChoice path="applicationForm.level" label="Level of the course" options={PHD_LEVELS} /></PaperItem>
        </div>
        <div className="self-center md:self-start"><PaperPhoto /></div>
      </div>

      <PaperItem no={4}>
        <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
          <PaperField path="name" label="Student's Name" need upper className="md:col-span-2" />
          <PaperField path="email" label="Email" need type="email" />
          <PaperField path="phone" label="Phone No." need type="tel" clean={phone} />
        </div>
      </PaperItem>
      {[[5, 'father', "Father's Name"], [6, 'mother', "Mother's Name"]].map(([no, who, label]) => (
        <PaperItem key={who} no={no}>
          <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
            <PaperField path={`${who}Name`} label={label} need upper />
            <PaperField path={`applicationForm.${who}Occupation`} label="Occupation" />
            <PaperField path={`applicationForm.${who}Email`} label="Email" type="email" />
            <PaperField path={`applicationForm.${who}Phone`} label="Phone No." type="tel" clean={phone} />
          </div>
        </PaperItem>
      ))}
      <PaperItem no={7}>
        <div className="space-y-2.5">
          <PaperField path="address" label="Address for Correspondence" need maxLength={280} />
          <PaperDigits path="pinCode" label="Pin Code" need length={6} className="max-w-60" autoComplete="postal-code" placeholder="6-digit PIN" />
        </div>
      </PaperItem>
      <div className="grid md:grid-cols-2 md:gap-x-6">
        <PaperItem no={8}><PaperField path="dob" label="Date of Birth" need type="date" className="sm:max-w-xs" /></PaperItem>
        <PaperItem no={9} title="Gender" need><PaperChoice path="gender" label="Gender" options={['Male', 'Female', 'Other']} /></PaperItem>
        <PaperItem no={10} title="Category" need><PaperChoice path="category" label="Category" options={PHD_CATEGORIES} /></PaperItem>
        <PaperItem no={11}><PaperField path="applicationForm.religion" label="Religion" need /></PaperItem>
        <PaperItem no={12} title="State of Domicile" need>
          <PaperChoice path="applicationForm.domicile" label="State of domicile" options={['Nagaland', 'Other']} />
          {a.domicile === 'Other' && <PaperField path="applicationForm.domicileState" label="Name of State" need className="mt-1.5" />}
        </PaperItem>
        <PaperItem no={13}><PaperField path="applicationForm.nationality" label="Nationality" need options={PHD_NATIONALITY} /></PaperItem>
      </div>
      <PaperItem no={14}><PaperDigits path="aadharNumber" label="Aadhaar no. (if any)" length={12} className="max-w-sm" placeholder="12-digit Aadhaar" /></PaperItem>

      <h3 className="mt-5 mb-2 text-sm font-bold text-slate-900">Details of the last Examination passed</h3>
      <PaperTable path="applicationForm.exams" first="Name of Examination" rows={PHD_EXAMS.map(([, label]) => label)} cols={exams} />
      {!readOnly && <p className="mt-1.5 text-xs text-slate-500">10th, 12th, Graduation and Post-Graduation must be filled. If the student has a diploma in place of 12th, fill it in "Any Other". For CGPA write, for example, 8.2 out of 10.</p>}

      <section className="mt-7">
        <h3 className="text-center text-sm font-bold tracking-wide text-slate-900 underline underline-offset-4">DECLARATION</h3>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-slate-800">{APPLICATION_DECLARATION.map(line => <li key={line}>{line}</li>)}</ol>
        <div className="mt-4 flex justify-center sm:justify-end"><PaperSignature field="studentSignature" caption="Signature of the Student (Applicant)" /></div>
      </section>
      <section className="mt-7">
        <h3 className="text-center text-sm font-bold tracking-wide text-slate-900 underline underline-offset-4">DECLARATION BY FATHER / GUARDIAN</h3>
        <p className="mt-3 text-sm leading-6 text-slate-800">{before}<span className="border-b border-dotted border-slate-500 px-1 font-semibold">{ward || '……………………'}</span>{after}</p>
        <div className="mt-4 flex justify-center sm:justify-end"><PaperSignature field="guardianSignature" caption="Signature of Father / Guardian" /></div>
      </section>
    </PaperSheet>
  );
}
