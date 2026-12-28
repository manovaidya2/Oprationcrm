const test = require('node:test');
const assert = require('node:assert/strict');
const { schedules, phdSchedule } = require('../src/utils/phdSessions');
const { entranceResultView, generateEntranceResult, scheduleUpdate } = require('../src/utils/phdEntranceResult');

test('only supplied PhD sessions including old year-only forms', () => {
  assert.equal(schedules.length, 13);
  assert.equal(phdSchedule('2020').session, '2020-2023');
  assert.equal(phdSchedule('2020 – 2024').session, '2020-2023');
  assert.equal(phdSchedule('2025-28').session, '2025-2028');
  assert.throws(() => generateEntranceResult('2026'));
});

for (const schedule of schedules) test(schedule.session, () => {
  const { session, entrance, offer, registration, courseworkStart, courseworkEnd, marksheet } = schedule;
  const dates = Object.values(schedule).slice(1);
  for (const day of dates) assert.equal(new Date(day).toISOString().slice(0, 10), day);
  assert.equal(dates.length, 17);
  // N9:N18 in the supplied workbook repeats L9:L18.
  if (session !== '2025-2028') assert.deepEqual(dates, [...dates].sort());
  const record = { ...generateEntranceResult(session), number: 1234 };
  const s = { session, enrollmentNumber: 'ABC0078', entranceResult: record };
  const view = entranceResultView(s);
  assert.equal(view.date, entrance);
  assert.equal(view.offer.isoDate, offer);
  const reg = view.registration.date.split('/').reverse().join('-');
  assert.equal(reg, registration);
  assert.equal(view.registration.ref, 'NECU/Ph.D/' + reg.slice(0, 4) + '/0078');
  const { start, end, issued } = view.courseMarks;
  assert.deepEqual([start, end, issued], [courseworkStart, courseworkEnd, marksheet]);
  const items = require('../src/utils/phdItems').phdItemList(s, 'deliverables');
  assert.equal(items.find(item => item._id === 'rdc_letter').scheduledDate, schedule.rdcLetter);
  assert.equal(items.find(item => item._id === 'notification').scheduledDate, schedule.notification);
  assert.ok(start < end && end <= issued);
  record.courseMarks = { ...view.courseMarks, savedAt: new Date(), verifiedAt: new Date(), result: 'Pass',
    scores: Array(4).fill({ external: 50, internal: 20 }) };
  const cert = entranceResultView(s).certificate;
  assert.equal(cert.isoDate, issued);
  assert.equal(cert.registrationDate, view.registration.date);
  assert.equal(cert.ref, 'NECU/Ph.D./CW/' + issued.slice(0, 4) + '/0078');
});

test('first verification pins dates, existing verified records retain old dates', () => {
  const s = { session: '2022', entranceResult: { date: new Date('2022-08-11'), number: 1234 } };
  const update = scheduleUpdate(s);
  assert.equal(entranceResultView(s).date, '2022-07-12');
  s.deliverableChecks = { entrance_exam_letter: { verifiedAt: new Date() } };
  assert.equal(entranceResultView(s).date, '2022-08-11');
  assert.deepEqual(scheduleUpdate(s), {});
  s.entranceResult.dateOverride = update['entranceResult.dateOverride'];
  assert.equal(entranceResultView(s).date, '2022-07-22');
  s.entranceResult.scheduleVersion = update['entranceResult.scheduleVersion'];
  assert.equal(entranceResultView(s).date, '2022-07-12');
});
