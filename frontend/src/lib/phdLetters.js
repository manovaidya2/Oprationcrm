// The PhD letters as printable A4 pages in a new window (Print / Save as PDF). What stands on them comes ready from the
// server (backend utils/phdEntranceResult.js); the letterhead's pictures are in public/phd-letter/.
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
  @page { size: A4; margin: 0; }
  @media print { body { background: #fff; } .actions { display: none; } .page { margin: 0; box-shadow: none; } }`;

const file = name => `${window.location.origin}/phd-letter/${name}`;

export function openRegistrationLetter(letter) {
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
  </article>`));
}

export function openAdmissionOfferLetter(l) {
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
  </article>`));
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

export function openRegistrationInstructions(letter) {
  show(printPage(`Ph.D. Registration Instructions ${letter.enrollmentNumber}`,
    `<img src="${file('registration-instructions.jpg')}" style="display:block;width:100%;height:100%" alt="Research scholar requirements and distribution list">`));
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
  const offer = win.document.querySelector('.offer, .cert');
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
    if (registrar) {
      fit();
      win.document.fonts.ready.then(fit);
      win.addEventListener('beforeprint', fit);
    }
    if (win.document.readyState === 'complete') fit();
    else win.addEventListener('load', fit, { once: true });
  }
}

// Ph.D. Entrance Exam Result. The space above "Controller of Examinations" is for the university's signature and stamp.
export function openEntranceResultLetter(l) {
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
  </div>`));
}
