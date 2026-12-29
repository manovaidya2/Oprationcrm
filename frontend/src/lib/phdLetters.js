// The PhD letters as printable A4 pages in a new window (Print / Save as PDF). Given a window (win), a letter is written into that
// one: lib/phdLetterPdf.js makes the PhD Coordinator's PDF downloads so, in a frame. What stands on them comes ready from the
// server (backend utils/phdEntranceResult.js); the letterhead's pictures are in public/phd-letter/.
import { phdTeamApi } from './api';
import { toast } from 'sonner';
import { courseSummary } from './phdCourseMarks';

const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

// positions in mm, measured on the university's own letter
const STYLE = `
  * { box-sizing: border-box; }
  body { margin: 0; background: #e8edf3; color: #000; font-family: Cambria, Caladea, 'Noto Serif', Georgia, serif; }
  .actions { position: sticky; top: 0; z-index: 2; display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px; background: rgba(232,237,243,.94); font-family: Arial, sans-serif; }
  button { border: 0; border-radius: 8px; padding: 10px 14px; cursor: pointer; font-weight: 700; }
  .primary { background: #0f766e; color: #fff; } .ghost { background: #cbd5e1; color: #0f172a; }
  .page { position: relative; width: 210mm; height: 297mm; margin: 0 auto 24px; background: #fff; overflow: hidden; box-shadow: 0 16px 45px rgba(15,23,42,.18); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .head { position: absolute; left: 0; top: 0; width: 210mm; } .foot { position: absolute; left: 0; bottom: 0; width: 210mm; }
  .mark { position: absolute; left: 76.6mm; top: 93.1mm; width: 56.3mm; }
  .body { position: absolute; left: 25.4mm; right: 25.4mm; top: 63.5mm; font-size: 12pt; line-height: 7.5mm; }
  h1 { margin: 0; text-align: center; font: 400 17.5pt/8mm 'Lucida Sans Unicode', 'Lucida Sans', 'Open Sans', 'Segoe UI', sans-serif; text-decoration: underline; text-underline-offset: 1.2mm; text-decoration-thickness: .35mm; }
  .line { display: flex; justify-content: space-between; margin-top: 3mm; padding-right: 3.6mm; font-weight: 700; }
  p { margin: 5mm 0 0; } p.first { margin-top: 12.4mm; } p.near { margin-top: 0; }
  h2 { margin: 5mm 0 0; font-size: 14pt; line-height: 8mm; }
  ul { margin: 5.2mm 0 0; padding-left: 12.7mm; }
  .sign { position: absolute; right: 15mm; top: 237mm; width: 65mm; text-align: left; font-weight: 700; font-size: 12pt; line-height: 7.5mm; }
  .sign-images { display: flex; align-items: center; gap: 1mm; }
  .sign-images img { display: block; height: auto; }
  .seal { width: 26mm; } .signature { width: 38mm; }
  .sign-caption { margin-left: 2mm; }
  .offer { position: relative; margin: 61mm 14mm 0; font-size: 12pt; line-height: 5.9mm; overflow-wrap: anywhere; }
  .offer h1 { font: bold 14pt/7mm Arial, sans-serif; }
  .offer .line { margin: 20mm 19mm 11mm 0; }
  .offer address { white-space: pre-line; font-style: normal; }
  .offer .postal-address { display: grid; grid-template-columns: max-content minmax(0, 1fr); column-gap: .25em; max-width: 55ch; white-space: normal; overflow-wrap: anywhere; }
  .offer p { margin: 6mm 0 0; }
  .offer .greeting { margin-bottom: 3mm; }
  .offer .greeting + p { margin-top: 0; }
  .offer-sign { position: relative; margin: 2mm 6mm 0 auto; width: 46mm; text-align: center; font-weight: bold; }
  .offer-sign img { height: 22mm; width: auto; vertical-align: middle; }
  .registration { margin: 59mm 19mm 0 24mm; font-size: 11pt; line-height: 6.8mm; }
  .registration h1 { font-size: 12.5pt; }
  .registration .line { margin: 17mm 8mm 10mm 0; }
  .registration address { line-height: 8mm; }
  .registration h2 { font-size: inherit; text-decoration: underline; margin-left: 5mm; }
  .registration ul { margin: 0; padding-left: 5mm; font-weight: bold; }
  .registration .offer-sign { margin: 0 0 0 15mm; }
  .registration .offer-sign img { height: 25mm; }
  .registration .offer-sign img + img { margin-left: -5mm; }
  .cert { position: absolute; left: 25.4mm; right: 28.67mm; top: 52.68mm; font-size: 11pt; line-height: 6.89mm; }
  .cert h1 { margin-right: -3.27mm; font-size: 13.8pt; line-height: 6.89mm; white-space: nowrap; text-underline-offset: .6mm; text-decoration-thickness: .4mm; }
  .cert .line, .cert .totals { display: grid; justify-content: start; padding: 0; font-weight: 700; white-space: nowrap; }
  .cert .line { grid-template-columns: 91.2mm auto; margin-top: 3.43mm; }
  .cert p { margin: 4.45mm 0 0; } .cert p.first { margin-top: 12.22mm; } .cert p.details { margin-top: 3.13mm; font-weight: 700; }
  .cert ul { margin: 7.75mm 0 0; padding-left: 12.7mm; font-weight: 700; list-style: none; }
  .cert li { position: relative; } .cert li::before { content: '•'; position: absolute; left: -6.35mm; font-weight: 400; }
  .cert .totals { grid-template-columns: 105.7mm auto; margin-top: 4.96mm; } .cert .totals + p { margin-top: 5.24mm; } .cert p:last-child { margin-top: 5.05mm; }
  .cert + .registrar { top: 240mm; right: 14mm; bottom: auto; display: flex; flex-direction: column; justify-content: flex-end; }
  .guide { position: absolute; left: 25.4mm; right: 25.4mm; top: 53.85mm; font-size: 10.8pt; line-height: 4.675mm; }
  .guide h1 { margin-top: .85mm; font-size: 13.65pt; line-height: 4.675mm; white-space: nowrap; text-underline-offset: .76mm; text-decoration-thickness: .26mm; }
  .guide .line { display: grid; grid-template-columns: 93.9mm auto; justify-content: start; margin-top: 5.25mm; padding: 0; white-space: nowrap; }
  .guide p { margin: 5.08mm 0 0; } .guide .to { font-weight: 700; } .guide .line + p { margin-top: 5.2mm; } .guide .subject { margin-top: 9.755mm; }
  .guide .fixed { white-space: nowrap; }
  .guide ul { margin: 5.08mm 0 0; padding-left: 12.7mm; font-weight: 700; list-style: none; }
  .guide li { position: relative; } .guide li::before { content: '•'; position: absolute; left: -6.35mm; font-weight: 400; }
  .guide .director { margin-top: 14.95mm; font-weight: 700; }
  .synopsis { position: absolute; left: 17.5mm; right: 31.7mm; top: 71.17mm; font: 10.7pt/5.8mm Calibri, Carlito, 'Segoe UI', Arial, sans-serif; font-kerning: none; }
  .synopsis h1 { margin-top: 1.09mm; font-size: 13.45pt; line-height: 5.8mm; white-space: nowrap; word-spacing: .4mm; text-underline-offset: .5mm; text-decoration-thickness: .2mm; }
  .synopsis .line { display: grid; grid-template-columns: 98.1mm auto; justify-content: start; margin-top: 7.91mm; padding: 0; white-space: nowrap; font: 700 10.8pt/5.8mm Cambria, Caladea, Georgia, serif; }
  .synopsis p { margin: 3.59mm 0 0; } .synopsis .to { margin-top: 8.6mm; }
  .synopsis .topic { margin-top: 13mm; font: 700 11.8pt/5.8mm Cambria, Caladea, Georgia, serif; letter-spacing: -.075mm; } .synopsis .topic i { margin: 0 .1mm 0 .73mm; font-style: normal; }
  .synopsis .sub { margin-top: 8.8mm; font-weight: 700; font-size: 10.67pt; } .synopsis .dear { margin-top: 13.1mm; } .synopsis .dear + p { margin-top: 3.25mm; }
  .synopsis .big { font-size: 11.04pt; }
  .synopsis .fixed { white-space: nowrap; } .synopsis .blank { display: inline-block; width: 35mm; }
  .synopsis .director { margin-top: 22.4mm; font-weight: 700; }
  .course { margin: 16mm 17mm 0; text-align: center; }
  .course h1 { font: bold 15pt Cambria, Georgia, serif; }
  .course .line { margin: 6mm 0 11mm; padding: 0; font-size: 11pt; }
  .course table { border-collapse: collapse; table-layout: fixed; width: 100%; margin: 7mm auto; font-size: 10pt; line-height: 4.2mm; font-weight: bold; }
  .course th, .course td { padding: 1.6mm .7mm; border: .25mm solid; }
  .course .summary { width: 53%; font-size: 14pt; margin: 9mm auto; }
  .course .summary :is(th,td) { padding: 3mm; }
  .course .identity { font-size: 16pt; line-height: 7.6mm; margin: 3mm 0; }
  .course .period { display: block; margin-top: 3mm; font-size: 14pt; }
  .course .academic { text-align: left; line-height: 7mm; border-top: .3mm solid #64748b; padding-top: 4mm; }
  .course.verified { position: absolute; inset: 51mm 17mm auto; margin: 0; font-size: 11pt; line-height: 6mm; }
  .verified .line { margin: 5mm 0 8mm; }
  .verified p { margin-top: 3mm; }
  .verified table { margin: 5mm auto; }
  .verified th, .verified td { padding-block: 1.2mm; }
  .verified .summary { margin: 7mm auto; }
  .verified .summary :is(th,td) { padding: 2.5mm; }
  .verified .academic { border: 0; padding: 0; }
  .registrar { position: absolute; right: 20mm; bottom: 15mm; width: 54mm; height: 32mm; text-align: right; font: bold 11pt/6mm Cambria, Georgia, serif; }
  .registrar .seal { display: block; width: 25mm; height: 26mm; object-fit: contain; }
  .registrar .ink { position: absolute; width: 46mm; height: 25mm; left: 0; top: 1mm; object-fit: contain; }
  .guide, .synopsis, .rdc { overflow-wrap: anywhere; }
  .research-sign { position: relative; height: 28mm; margin-top: 3mm; font-weight: bold; }
  .research-sign img { position: absolute; object-fit: contain; }
  .research-sign .stamp { width: 26mm; height: 27mm; left: 20mm; top: 0; }
  .research-sign .director-ink { left: -5mm; top: 0; width: 47mm; height: 16mm; }
  .research-sign b { position: absolute; top: 14mm; left: 0; }
  .synopsis .research-sign .stamp { left: 27mm; }
  .synopsis .research-sign b { top: 22mm; }
  .viva, .notification { position: absolute; top: 55mm; left: 15mm; right: 15mm; overflow-wrap: anywhere; font: 11pt/5.6mm Cambria, Caladea, Georgia, serif; }
  .viva h1 { font: 300 15pt/7mm 'Segoe UI', sans-serif; }
  .viva .line, .notification .line { margin: 11mm 0; padding: 0; }
  .viva p { margin: 5mm 0 0; }
  .viva .identity { text-align: center; font-weight: bold; line-height: 6mm; margin-top: 2mm; }
  .viva .closing { margin-top: 13mm; }
  .viva .research-sign { height: 30mm; margin-top: 1mm; }
  .viva .research-sign .stamp { left: 40mm; top: 2mm; }
  .viva .green, .notification .green { width: 46mm; height: 24mm; left: -3mm; top: 0; }
  .viva .exam-ink { width: 39mm; height: 14mm; left: 86mm; top: 1mm; }
  .viva .research-sign b, .notification .research-sign b { top: 23mm; }
  .viva .research-sign .exam-label { left: 75mm; }
  .notification { top: 50.5mm; left: 25mm; right: 25mm; line-height: 5mm; }
  .notification h1 { font: bold 12pt/5mm Calibri, Arial, sans-serif; text-underline-offset: .6mm; }
  .notification .line { padding-right: 5mm; }
  .notification p { margin: 2.8mm 0 0; }
  .notification .research-sign { height: 29mm; margin-top: 19mm; }
  .notification .research-sign .stamp { left: -12mm; }
  .notification .green { left: -13mm; top: 4mm; }
  .viva .blank, .notification .blank { display: inline-block; min-width: 22mm; }
  .thesis { position: absolute; top: 60mm; left: 18.5mm; right: 18.5mm; text-align: center; overflow-wrap: anywhere; font: 11pt/5.5mm Cambria, Caladea, Georgia, serif; }
  .thesis .line { margin: 7mm 0 12mm; padding: 0; }
  .thesis p { margin: 0; }
  .thesis .topic, .thesis .scholar { font: bold 14pt/7mm Cambria, Caladea, Georgia, serif; }
  .thesis .topic { margin: 11mm 0 6mm; }
  .thesis .scholar { margin: 7mm 0 13mm; }
  .thesis strong { display: block; font-size: 16pt; line-height: 7mm; margin-bottom: 9mm; }
  .thesis .research-sign { margin: 6mm auto 1mm; width: 26mm; }
  .thesis .research-sign .stamp { left: 0; }
  .thesis .research-sign .green { left: -6mm; top: 0; width: 47mm; height: 26mm; }
  .pre-thesis { position: absolute; left: 25mm; right: 25mm; top: 85mm; font: 11pt/10mm Cambria, Caladea, Georgia, serif; overflow-wrap: anywhere; }
  .pre-thesis .line { margin: 16mm -7mm 0 1.5mm; padding: 0; }
  .pre-thesis p { margin: 15mm 0 0; }
  .pre-thesis p b { font-size: 12pt; }
  .pre-thesis .research-sign { margin-top: 23mm; height: 32mm; }
  .pre-thesis .research-sign .stamp { left: -12mm; }
  .pre-thesis .research-sign .director-ink { left: 7mm; top: 2mm; }
  .pre-thesis .research-sign b { left: 2mm; top: 22mm; }
  .rdc { position: absolute; left: 21.4mm; right: 21.4mm; top: 50.7mm; font: 10.8pt/4.55mm Cambria, Caladea, Georgia, serif; }
  .rdc h1 { font-size: 13.6pt; line-height: 5.6mm; text-underline-offset: .6mm; }
  .rdc .line { margin-top: 11mm; padding: 0; font-size: inherit; font-weight: bold; }
  .rdc p { margin: 4.5mm 0 0; }
  .rdc .recipient { margin-top: 9mm; }
  .rdc .subject { margin-top: 11mm; }
  .rdc .research-sign { margin-top: 13mm; }
  .rdc .research-sign b { top: 10mm; }
  .rdc .research-sign .deputy { width: 46mm; height: 25mm; top: -4mm; left: -10mm; }
  .rdc .research-sign .director-ink { left: 46mm; top: -2mm; }
  .rdc .research-sign .director-label { left: 51mm; }
  @page { size: A4; margin: 0; }
  @media print { body { background: #fff; } .actions { display: none; } .page { margin: 0; box-shadow: none; } }`;

const file = name => `${window.location.origin}/phd-letter/${name}`;

export function openRegistrationLetter(letter, win) {
  const name = letter.name.replace(/^(?:Mr|Mrs|Ms|Dr)\.\s+/i, '');
  show(page(`Ph.D. Registration Letter ${letter.enrollmentNumber}`, `
  <article class="offer registration">
    <h1>Ph.D. REGISTRATION LETTER</h1>
    <div class="line"><span>Date: ${esc(letter.date)}</span><span>Ref: ${esc(letter.ref)}</span></div>
    <address>${[letter.name, letter.childOf].filter(Boolean).map(esc).join('<br>')}</address>
    <p>Subject: Confirmation of Registration to the Doctor of Philosophy (Ph.D.) Programme</p>
    <p class="greeting"><b>Dear ${esc(name)},</b></p>
    <p>We are pleased to inform you that, based on your application, fulfillment of the prescribed eligibility criteria, performance in the Entrance Examination and Interview, and approval of the Competent Authority, you have been provisionally registered for the Degree of <b>Doctor of Philosophy (Ph.D.)</b> at North East Christian University.</p>
    <h2>Registration Details</h2>
    <ul>
      <li>Name of Research Scholar: ${esc(name)}</li>
      <li>Enrollment Number: ${esc(letter.enrollmentNumber)}</li>
      <li>Faculty/Department: ${esc(letter.faculty)}</li>
      <li>Subject/Discipline: ${esc(letter.subject)}</li>
      <li>Date of Registration: ${esc(letter.date)}</li>
      <li>Mode of Registration: ${esc(letter.mode)}</li>
    </ul>
    <p>The above registration is subject to compliance with the provisions of the University Ph.D. Ordinance, applicable UGC Regulations, and all rules, notifications, and guidelines issued by the University from time to time.</p>
    <div class="offer-sign"><img src="${file('stamp.png')}" alt="University seal"><img src="${file('red-signature.png')}" alt="Signature"></div>
  </article>`), win);
}

export function openAdmissionOfferLetter(l, win) {
  const greeting = l.name.replace(/^(?:Mr|Mrs|Ms|Dr)\.\s+/i, '');
  show(page(`Admission Offer Letter ${l.ref} ${l.name}`, `
  <article class="offer">
    <h1>ADMISSION OFFER LETTER</h1>
    <div class="line"><span>Date: ${esc(l.date)}</span><span>Ref: ${esc(l.ref)}</span></div>
    <address>${[l.name, l.childOf].filter(Boolean).map(esc).join('<br>')}${l.address ? `<div class="postal-address"><span>Address-</span><span>${esc(l.address)}</span></div>` : ''}</address>
    <p>Subject: Admission Offer for Doctorate Program.</p>
    <p class="greeting"><b>Dear ${esc(greeting)},</b></p>
    <p>Based on academic credentials, performance in the entrance examination and interview we are delighted to offer you admission to the Doctorate program in <b>Research Area: ${esc(l.subject)}</b> here at North East Christian University.</p>
    <p><b>Submission of Documents:</b> Original and photocopies of all academic transcripts and certificates.<br>
    Two passport-sized photographs.<br>A copy of your identification proof (Aadhaar Card/Passport/Driver's License).</p>
    <p><b>Payment of Fees:</b> The admission fee shall be paid by the time of enrolment.</p>
    <p>You are expected to report to the university as soon as you receive the offer letter.<br>
    We believe that your dedication and passion for your field of study will greatly contribute to the academic community at our University.<br>
    We look forward to welcoming you to our campus and supporting you throughout your academic journey.</p>
    <div class="offer-sign"><img src="${file('stamp.png')}" alt="University seal"><img src="${file('red-signature.png')}" alt="Admissions Officer's signature"><div>Admissions Officer</div></div>
  </article>`), win);
}

export function openVerifiedCourseMarks(win, data, signature) {
  if (!data.verifiedAt || !data.verifiedBy || !signature) throw new Error('Verification required');
  show(page(`Course Work Marks ${data.enrollmentNumber}`, courseBody(data, signature)), win);
}

function courseBody(data, signature) {
  const { rows, ref, cgpa } = courseSummary(data);
  const date = value => esc(value.split('-').reverse().join('/'));
  const passed = data.result === 'Pass';
  return `<article class="offer course verified">
      <h1>Course Work Statement of Marks</h1>
      <div class="line"><span>Date: ${date(data.issued)}</span><span>Ref. No.: ${esc(ref)}</span></div>
      <p>This is to certify that</p>
      <p class="identity"><b>${esc(data.name)} ${esc(data.childOf)}</b></p>
      <p class="identity"><b>Reg. No: ${esc(data.enrollmentNumber)}</b></p>
      <p>${passed ? 'has satisfactorily completed the course work from' : 'Course work period'}<b class="period">${date(data.start)} to ${date(data.end)}</b></p>
      ${passed ? '<p>as required for the Ph.D. degree as per the guidelines under UGC Regulations 2009/16.</p>' : ''}
      <table>
        <colgroup><col style="width:11%"><col style="width:41%"><col style="width:9%"><col style="width:8%"><col style="width:11%"><col style="width:11%"><col style="width:9%"></colgroup>
        <thead><tr><th>Subject<br>Code</th><th>Subject Name</th><th>Credits</th><th>Grade</th>
          <th>External<br>Marks<br>(70)</th><th>Internal<br>Marks<br>(30)</th><th>Total<br>Marks<br>(100)</th></tr></thead>
        <tbody>${rows.map(row => `<tr>${[row.code, row.title, row.credits, row.grade, row.external, row.internal, row.total]
          .map(value => `<td>${esc(value)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
      <table class="summary"><thead><tr><th>CGPA</th><th>Result</th></tr></thead>
        <tbody><tr><td>${esc(cgpa)}</td><td>${esc(data.result)}</td></tr></tbody></table>
      <p class="academic">${passed ? 'On the basis of the evaluation of the scholar’s progress and PowerPoint presentation on the Ph.D. course work by the Research Committee, the scholar was allowed to proceed further with research work leading to the Ph.D. degree in the ' : 'Faculty: '}
        <b>${esc(data.faculty)}, Research Area: ${esc(data.subject)}</b>${passed ? ' at North East Christian University.' : ''}</p>
    </article>
    ${registrarBlock(signature)}`;
}

// Ph.D. Guide / Supervisor Allotment Letter. The paragraphs are the university's own lines, broken where its letter breaks
// them. The space above "Director Research" is for the signature and stamp.
function openGuideAllotmentLetter(g, images, win) {
  const after = value => (value ? `&nbsp; ${esc(value)}` : '');
  show(page(`Guide Allotment Letter ${g.enrollmentNumber}`, `
  <div class="guide">
    <h1>PH.D. GUIDE / SUPERVISOR ALLOTMENT LETTER&nbsp;&nbsp;</h1>
    <div class="line to"><span>Date: ${esc(g.date)}</span><span>Ref. No.: ${esc(g.ref)}</span></div>
    <p class="to">To,</p>
    <p class="to">${esc(g.name)}</p>
    <p class="to">Enrollment No.: ${esc(g.enrollmentNumber)}</p>
    <p class="to">Department/Faculty:${after(g.faculty)}</p>
    <p class="to subject">Subject: Allotment of Research Guide/Supervisor for Ph.D. Programme</p>
    <p>Dear Research Scholar,</p>
    <p class="fixed">With reference to your admission to the Doctor of Philosophy (Ph.D.) Programme of North East<br>
      Christian University and based on the recommendations of the Departmental Research<br>
      Committee and approval of the Competent Authority, the following Research Supervisor is<br>
      hereby allotted to guide your research work:</p>
    <p class="to">Supervisor Details</p>
    <ul>
      <li>Name of Supervisor:${after(g.supervisorName)}</li>
      <li>Designation: ${esc(g.designation)}</li>
      <li>Department/Faculty:${after(g.department)}</li>
    </ul>
    <p class="fixed">The Research Scholar is advised to establish regular academic interaction with the allotted<br>
      Supervisor and carry out the research work in accordance with the University Ph.D. Ordinance,<br>
      UGC Regulations, and directions issued by the Research Advisory Committee from time to time.</p>
    <p class="fixed">The Supervisor shall guide, monitor, and evaluate the progress of the research work and submit<br>
      recommendations as required under University regulations.</p>
    <p class="fixed">This allotment shall remain valid unless modified by the University through a subsequent order.</p>
    <p>We wish you success in your research journey.</p>
    <p>Yours faithfully,</p>
    ${researchSign(images)}
  </div>`), win);
}

// Synopsis Letter (course work completion and approval of synopsis). The first line of each paragraph is the university's
// own line, broken where its letter breaks it. Without a supervisor's name a blank is left for it. The space above
// "Director Research" is for the signature and stamp.
function openSynopsisLetter(x, images, win) {
  const supervisor = x.supervisorName ? esc(x.supervisorName) : '<span class="blank"></span>';
  show(page(`Synopsis Letter ${x.enrollmentNumber}`, `
  <div class="synopsis">
    <h1>SYNOPSIS LETTER</h1>
    <div class="line"><span>Date: ${esc(x.date)}</span><span>Ref. No: ${esc(x.ref)}</span></div>
    <p class="to">To,</p>
    <p><b>${esc(x.name)}</b></p>
    <p>Research Scholar</p>
    <p>Department of ${esc(x.department)}</p>
    <p>Enrollment No:&nbsp; ${esc(x.enrollmentNumber)}</p>
    <p class="topic">TOPIC:&nbsp;<i>-</i> “${esc(x.topic)}”</p>
    <p class="sub">SUB: COURSE WORK COMPLETION AND APPROVAL OF SYNOPSIS</p>
    <p class="dear big">Dear Research Scholar,</p>
    <p class="big"><span class="fixed">After the successful completion of course work, the Research Degree Committee has approved</span><br>
      your synopsis under the supervision of ${supervisor}.</p>
    <p><span class="fixed big">Instructed to start research work and complete your thesis within the stipulated period as per Ph.D.</span><br>
      Regulations of&nbsp; <b>North East Christian University</b>&nbsp; .</p>
    ${researchSign(images)}
  </div>`), win);
}

function researchSign({ director, deputy } = {}, rdc = false) {
  const ink = (cls, src, label) => src ? `<img class="${cls}" src="data:image/png;base64,${esc(src)}" alt="${label}">` : '';
  return `<div class="research-sign">
    ${director ? `<img class="stamp" src="${file('stamp.png')}" alt="University seal">` : ''}
    ${rdc ? `Yours sincerely,${ink('deputy', deputy, 'Deputy Registrar signature')}<b>Deputy Registrar</b>` : ''}
    ${ink('director-ink', director, 'Director Research signature')}<b class="director-label">Director Research</b>
  </div>`;
}

// frame: a window to write it into, in place of a new one (then what goes wrong is thrown, not shown)
export async function openResearchLetter(student, key, frame) {
  const win = frame || window.open('', '_blank');
  if (!win) return toast.error('Allow popups to open the letter.');
  try {
    const { letter, director, deputy } = await phdTeamApi.researchLetter(student._id, key);
    const render = { guide_allotment_letter: openGuideAllotmentLetter, synopsis_letter: openSynopsisLetter, rdc_letter: openRdcLetter, pre_thesis_letter: openPreThesis, thesis_letter: openThesis, viva_voce_letter: openViva, notification: openNotification }[key];
    if (!win.closed) render(letter, { director, deputy }, win);
  } catch (error) {
    if (frame) throw error;
    win.close();
    toast.error(error.message || 'Could not open the letter.');
  }
}

const field = value => value ? esc(value) : '<span class="blank"></span>';

function finalSign(deputy, viva = false) {
  return `<div class="research-sign">
    <img class="stamp" src="${file('stamp.png')}" alt="University seal">
    <img class="green" src="data:image/png;base64,${esc(deputy)}" alt="Deputy Registrar signature">
    <b>Deputy Registrar</b>
    ${viva ? '<img class="exam-ink" src="' + file('signature.png') + '" alt="Controller signature"><b class="exam-label">Controller of Examination</b>' : ''}
  </div>`;
}

function openViva(r, { deputy }, win) {
  const father = r.fatherName ? r.relation + ' ' + r.fatherName : '';
  const formal = r.fatherName ? r.relation + ' ' + r.fatherName.replace(/^(?!Shri\b)/i, 'Shri ') : '';
  const faculty = r.faculty?.replace(/^Faculty of\s+/i, '');
  show(page('Viva-Voce Letter ' + r.enrollmentNumber, `
  <article class="viva">
    <h1>VIVA-VOCE LETTER</h1>
    <div class="line"><span>Date: ${field(r.date)}</span><span>Ref. No.: ${field(r.ref)}</span></div>
    <p>To,</p><p>${field(r.name)}<br>${field(father)}</p>
    <p>Subject: Viva-Voce Certificate</p><p>Dear Scholar,</p>
    <p>The Academic Council of North East Christian University, upon the recommendation of the Research Board, hereby confirms that</p>
    <p class="identity">${field(r.name)}<br>${field(formal)}<br>Regd No.: ${field(r.enrollmentNumber)}</p>
    <p>has successfully qualified the Viva-Voce Examination for the degree of Doctor of Philosophy in ${field(r.subject)} on ${field(r.date)} under the supervision of ${field(r.supervisorName)}, Faculty of ${field(faculty)}, Department of ${field(r.subject)}.</p>
    <p>The topic of research is <b>&ldquo;${field(r.topic)}&rdquo;</b>.</p>
    <p class="closing"><b>Your provisional certificate will be issued soon.</b></p>
    <p class="closing">We congratulate you on this significant achievement and wish you continued success in your academic and professional endeavors.</p>
    ${finalSign(deputy, true)}
  </article>`), win);
}

function openNotification(r, { deputy }, win) {
  const name = r.name ? 'Dr. ' + r.name.replace(/^(?:Mr|Mrs|Ms|Dr)\.?\s+/i, '') : '';
  show(page('Notification Letter ' + r.enrollmentNumber, `
  <article class="notification">
    <h1>TO WHOMSOEVER IT MAY CONCERN</h1>
    <div class="line"><span>Date: ${field(r.date)}</span><span>Ref. No: ${field(r.ref)}</span></div>
    <p>This is to certify that <b>${field(name)}</b>, Enrollment No. <b>${field(r.enrollmentNumber)}</b>, has successfully completed the Degree of <b>Doctor of Philosophy (Ph.D.)</b> in <b>${field(r.subject)}</b> from <b>North East Christian University</b> on the research topic:</p>
    <p><b><u>&ldquo;${field(r.topic)}&rdquo;</u></b></p>
    <p>The Ph.D. Degree was awarded by the University on <b>${field(r.awardDate.split('-').reverse().join('/'))}</b> in accordance with the applicable University Ph.D. Ordinance and the UGC (Minimum Standards &amp; Procedure for Award of M.Phil/Ph.D Degree) Regulations 2016.</p>
    <p>The candidate fulfills the following requirements:</p>
    <p>a) The Ph.D. Degree was awarded through the regular research mode of the University.</p>
    <p>b) The Ph.D. thesis was evaluated by external examiners as prescribed under the applicable regulations.</p>
    <p>c) The candidate successfully completed the prescribed Course Work requirements of the Ph.D. Programme.</p>
    <p>d) The candidate fulfilled the publication/presentation requirements, wherever applicable under the prevailing regulations.</p>
    <p>e) The candidate successfully defended the thesis in an open Viva-Voce Examination conducted by the University.</p>
    <p>This certificate is issued upon the request of the candidate for <b>academic, employment, higher studies, equivalency, verification, or any other lawful purpose.</b></p>
    <p>Yours faithfully,</p>
    ${finalSign(deputy)}
    <p>North East Christian University</p>
  </article>`), win);
}

function openThesis(r, { deputy }, win) {
  const father = r.fatherName ? r.relation + ' ' + r.fatherName.replace(/^(?!Shri\b)/i, 'Shri ') : '';
  show(page('Thesis Certificate ' + r.enrollmentNumber, `
  <article class="thesis">
    <h1>THESIS CERTIFICATE</h1>
    <div class="line"><span>Date: ${esc(r.date)}</span><span>Ref. No.: ${esc(r.ref)}</span></div>
    <p>The Academic Council of North East Christian University, upon the<br>recommendation of the Research Board, hereby confers</p>
    <p class="topic">"${esc(r.topic)}"</p>
    <p>Submitted by</p>
    <p class="scholar">${esc(r.name)}<br>${father ? esc(father) + '<br>' : ''}(Reg. No: Ph.D. &ndash; ${esc(r.enrollmentNumber)})</p>
    <p>To<strong>North East Christian University</strong></p>
    <p>For the award of the degree of<br>DOCTOR OF PHILOSOPHY<br>In ${esc(r.subject)}</p>
    <div class="research-sign">
      <img class="stamp" src="${file('stamp.png')}" alt="University seal">
      <img class="green" src="data:image/png;base64,${esc(deputy)}" alt="Deputy Registrar signature">
    </div>
    <p>The contents of this copy of the thesis, in full or in parts, have not been submitted to any<br>other institute or university for the award of any degree or diploma.</p>
  </article>`), win);
}

function openPreThesis(r, images, win) {
  const father = r.fatherName ? ' ' + r.relation.toUpperCase() + ' ' + r.fatherName.replace(/^(?!Shri\b)/i, 'Shri ') : '';
  const pronoun = r.relation === 'D/o' ? 'her' : r.relation === 'S/o' ? 'him' : 'the scholar';
  show(page(`Pre Thesis Certificate ${r.enrollmentNumber}`, `
  <article class="pre-thesis">
    <h1>PRE THESIS CERTIFICATE</h1>
    <div class="line"><span>Date: ${esc(r.date)}</span><span>Ref. No.: ${esc(r.ref)}</span></div>
    <p>This is to certify that the thesis entitled <b>"${esc(r.topic)}"</b> submitted by<br>
    <b>${esc(r.name)}${esc(father)}, Registration No: ${esc(r.enrollmentNumber)}</b> to <b>North East Christian University</b>
    for the award of the degree of Doctor of Philosophy by research is a bona fide record of research work carried out by ${pronoun}.
    The contents of this Pre Copy of Thesis, in full or in parts, have not been submitted to any other institute or university for the award of any degree or diploma.</p>
    ${researchSign(images)}
  </article>`), win);
}

function openRdcLetter(r, images, win) {
  const meeting = esc(r.meeting.split('-').reverse().join('/'));
  const scholar = esc(r.name.replace(/^(?:Mr|Mrs|Ms|Dr)\.\s+/i, ''));
  const father = r.fatherName ? esc(r.fatherName.replace(/^(?!Shri\b)/i, 'Shri ')) : '';
  const faculty = r.faculty ? esc(r.faculty.replace(/^(?!Faculty of\b)/i, 'Faculty of ')) : '';
  show(page(`RDC Letter ${r.enrollmentNumber}`, `
  <article class="rdc">
    <h1>RDC LETTER</h1>
    <div class="line"><span>Date: ${esc(r.date)}</span><span>Ref. No: ${esc(r.ref)}</span></div>
    <p class="recipient">To,<br>${esc(r.name)}</p>
    <p>${father ? esc(r.relation) + ' ' + father : '&nbsp;'}</p>
    <p class="subject">Subject: Registration as Research Scholar and Approval of Research Synopsis</p>
    <p>Dear Scholar,</p>
    <p>It was a pleasure to meet you at the Research Development Committee (RDC) meeting held on ${meeting} at North East Christian University Campus.<br>
    During the meeting, we discussed your synopsis and the future prospects of your research with committee members and the Head of the Department.<br>
    We are pleased to inform you that your synopsis has been approved by the Research Development Committee.</p>
    <p>With reference to the RDC meeting held on ${meeting} and approval of the Research Development Committee, you are hereby informed that you are research scholar with the following details:</p>
    <p><b>Name: ${scholar}<br>
    Father's Name: ${father}<br>
    Registration No: ${esc(r.enrollmentNumber)}<br>
    Department: ${faculty}, Research Area : ${esc(r.subject)}<br>
    Approved Title: ${esc(r.topic)}<br>
    Guide / Supervisor: ${esc(r.supervisorName)}</b></p>
    <p>In exercise of the powers conferred by the relevant legislative acts and in accordance with the ordinances of the University, we hereby confirm your registration as a research scholar.<br>
    You are expected to adhere to the minimum standards and procedures for the award of the Ph.D. Degree as prescribed by the University Grants Commission.</p>
    <p>We wish you all the best in your research endeavors.</p>
    ${researchSign(images, true)}
  </article>`), win);
}

function registrarBlock(signature) {
  const images = signature ? `<img class="seal" src="${file('stamp.png')}" alt="University seal">
      <img class="ink" src="data:image/png;base64,${esc(signature)}" alt="Signature">` : '';
  return `<div class="registrar">${images}DEPUTY REGISTRAR</div>`;
}

export function openCourseCertificate(c, signature, win) {
  show(page(`Course Work Completion Certificate ${c.enrollmentNumber}`, `
  <div class="cert">
    <h1>COURSE WORK COMPLETION CERTIFICATE&nbsp;</h1>
    <div class="line"><span>Date: ${esc(c.date)}</span><span>Ref. No.: ${esc(c.ref)}</span></div>
    <p class="first">This is to certify that <b>${esc(c.name)}, Enrollment No. ${esc(c.enrollmentNumber)}</b> registered as a Research Scholar in the Faculty of ${esc(c.faculty)}, has successfully completed the prescribed Ph.D. Course Work of North East Christian University in accordance with the provisions of the applicable UGC Regulations for Ph.D. Programmes and the University Ph.D. Ordinance.</p>
    <p>The scholar has completed the Course Work requirements during the Academic Session ${esc(c.session)} and has secured satisfactory performance in all prescribed papers/subjects.</p>
    <p class="details">Scholar Details</p>
    <ul>
      <li>Name of Research Scholar: ${esc(c.scholarName)}</li>
      <li>Enrollment Number: ${esc(c.enrollmentNumber)}</li>
      <li>Department/Faculty: ${esc(c.faculty)}</li>
      <li>Subject/Discipline: ${esc(c.subject)}</li>
      <li>Date of Ph.D. Registration: ${esc(c.registrationDate)}</li>
    </ul>
    <div class="totals"><span>Total Credits Earned: &nbsp;${esc(c.credits)}</span><span>Overall CGPA: &nbsp;${esc(c.cgpa)}</span></div>
    <p>The Research Scholar is hereby declared to have <b>successfully completed the Ph.D. Course Work</b> and is eligible to proceed with the research work as per the University Regulations.</p>
    <p>This certificate is issued upon the recommendation of the concerned Department/Research Advisory Committee and approval of the Competent Authority.</p>
  </div>
  ${registrarBlock(signature)}`), win);
}

export function openRegistrationInstructions(letter, win) {
  show(printPage(`Ph.D. Registration Instructions ${letter.enrollmentNumber}`,
    `<img src="${file('registration-instructions.jpg')}" style="display:block;width:100%;height:100%" alt="Research scholar requirements and distribution list">`), win);
}

function page(title, body) {
  return printPage(title, `<img class="mark" src="${file('watermark.png')}" alt=""><img class="head" src="${file('header.webp')}" alt="North East Christian University"><img class="foot" src="${file('footer.png')}" alt="">${body}`);
}

function printPage(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body>
  <div class="actions"><button class="ghost" onclick="window.close()">Close</button><button class="primary" onclick="window.print()">Print / Save PDF</button></div>
  <main class="page">${body}</main>
</body></html>`;
}

function show(html, win = window.open('', '_blank')) {
  if (!win) return toast.error('Popup blocked. Allow popups to open the letter.');
  win.document.open();
  win.document.write(html);
  win.document.close();
  const offer = win.document.querySelector('.offer, .cert, .guide, .synopsis, .rdc, .pre-thesis, .thesis, .viva, .notification');
  if (offer) {
    const registrar = win.document.querySelector('.registrar');
    const fit = () => {
      if (registrar) {
        // Reserve the signature area even before the seal and ink images load.
        const available = registrar.offsetTop - offer.offsetTop - 12;
        const scale = Math.min(1, available / offer.offsetHeight);
        offer.style.transformOrigin = 'top center';
        offer.style.transform = `scale(${scale})`;
        return;
      }
      const available = win.document.querySelector('.foot').offsetTop - offer.offsetTop - 8;
      if (available > 0 && offer.offsetHeight > available) {
        offer.style.transformOrigin = 'top left';
        offer.style.transform = `scale(${available / offer.offsetHeight})`;
      }
    };
    if (registrar || offer.querySelector('.research-sign')) {
      fit();
      win.document.fonts.ready.then(fit);
      win.addEventListener('beforeprint', fit);
    }
    if (win.document.readyState === 'complete') fit();
    else win.addEventListener('load', fit, { once: true });
  }
}

// Ph.D. Entrance Exam Result. The space above "Controller of Examinations" is for the university's signature and stamp.
export function openEntranceResultLetter(l, win) {
  show(page(`Entrance Exam Result ${l.applicationNo} ${l.name}`, `
  <div class="body">
    <h1>Ph.D. ENTRANCE EXAM RESULT</h1>
    <div class="line"><span>Date: ${esc(l.date)}</span><span>Ref: ${esc(l.ref)}</span></div>
    <p class="first">This is to certify that:</p>
    <p><b>${esc(l.name)}</b></p>
    ${l.childOf ? `<p class="near">${esc(l.childOf)}</p>` : ''}
    <p>Application No. &nbsp;${esc(l.applicationNo)}</p>
    <p>Subject/Discipline : ${esc(l.subject)}</p>
    <p>has appeared in the Ph.D. Entrance Examination conducted by North East Christian University for admission to the Ph.D. Programme.</p>
    <h2>Examination Result</h2>
    <ul><li>Entrance Examination Marks Obtained: ${esc(l.marks)}</li><li>Maximum Marks: ${esc(l.maxMarks)}</li><li>Result Status: <b>${l.qualified ? 'QUALIFIED' : 'NOT QUALIFIED'}</b></li></ul>
    <p>${l.qualified
      ? 'The candidate is hereby declared <b>Qualified for Interview</b> for admission to the Ph.D. Programme, subject to fulfillment of all eligibility conditions prescribed by the University and applicable regulations.'
      : 'The candidate is hereby declared <b>Not Qualified for Interview</b> for admission to the Ph.D. Programme.'}</p>
  </div>
  <div class="sign">
    <div class="sign-images"><img class="seal" src="${file('stamp.png')}" alt="University seal"><img class="signature" src="${file('signature.png')}" alt="Controller's signature"></div>
    <div class="sign-caption">Controller of Examinations</div>
  </div>`), win);
}
