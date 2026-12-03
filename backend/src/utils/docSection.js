// Which Documents tab a document belongs to: 'Marksheet' or 'Other'.
// A marksheet is a document whose name says "marksheet" (Marksheet Year One … Five, Consolidated, Final, Coursework
// Marksheet, a typed "Semester 6 Marksheet" …) — except Duplicate Marksheet, which is an Other document, like the
// transcripts (Simple / WES Transcript) and every certificate and letter.
// A request raised from a tab keeps that tab; an older one without a tab goes by its name.
// Same rule as the frontend (src/lib/documentOptions.js).
const DOC_SECTIONS = ['Marksheet', 'Other'];

const isMarksheetName = name => /marksheet/i.test(name || '') && !/duplicate/i.test(name || '');
const sectionOf = (section, name) => (DOC_SECTIONS.includes(section) ? section : (isMarksheetName(name) ? 'Marksheet' : 'Other'));

// Mongo filter for one tab (older requests without a tab go by their name)
const MARKSHEET_WORD = /marksheet/i;
const DUPLICATE_WORD = /duplicate/i;
const sectionQuery = section => (section === 'Marksheet'
  ? { $or: [{ section: 'Marksheet' }, { section: null, $and: [{ name: MARKSHEET_WORD }, { name: { $not: DUPLICATE_WORD } }] }] }
  : { $or: [{ section: 'Other' }, { section: null, $or: [{ name: { $not: MARKSHEET_WORD } }, { name: DUPLICATE_WORD }] }] });

// The documents that used to be on the Marksheet tab and are Other documents now (the old rule was "marksheet or
// transcript"): Duplicate Marksheet and the transcripts. They are never asked for as a direct marksheet request.
const wasMarksheetName = name => /marksheet|transcript/i.test(name || '');
const movedToOther = name => wasMarksheetName(name) && !isMarksheetName(name);

module.exports = { DOC_SECTIONS, isMarksheetName, sectionOf, sectionQuery, movedToOther };
