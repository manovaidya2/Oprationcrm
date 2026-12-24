import { useMemo, useRef, useState } from 'react';
import { MEDIA } from '@/lib/api';
import { PHD_IMAGES, phdFormData, phdFormImages, setAt } from '@/lib/phdForms';

// an answer that also settles another field: the same address, any one of the ID numbers
const ALSO = { 'entranceForm.permanentSame': 'entranceForm.permanentAddress', 'entranceForm.drivingLicence': 'entranceForm.voterId', 'entranceForm.pan': 'entranceForm.voterId' };

// The state behind the form sheets while they are filled (the centre) or corrected (the PhD Accountant).
// saved: the scholar as it is on the server; start(data): changes the first data. paper = what PaperContext gets.
export function usePhdPaper(saved, start = d => d) {
  const [data, setData] = useState(() => start(phdFormData(saved)));
  const [picked, setPicked] = useState({});                 // images chosen now: { photo: { file, url }, … }
  const [marks, setMarks] = useState(() => new Set());      // fields to mark red
  const [dirty, setDirty] = useState(false);

  const touch = () => setDirty(true);
  const unmark = path => setMarks(m => { if (!m.has(path)) return m; const next = new Set(m); next.delete(path); return next; });
  const set = (path, v) => { touch(); setData(d => setAt(d, path, v)); unmark(path); if (ALSO[path]) unmark(ALSO[path]); };
  const urls = useRef([]);
  function pickImage(field, file) {
    touch();
    const url = URL.createObjectURL(file);
    urls.current.push(url);
    setPicked(p => ({ ...p, [field]: { file, url } }));
    unmark(field);
  }
  const images = useMemo(() => {
    const onServer = phdFormImages(saved);
    return Object.fromEntries(PHD_IMAGES.map(k => [k, picked[k]?.url || (onServer[k] ? `${MEDIA}${onServer[k]}` : '')]));
  }, [saved, picked]);
  // after a save: go on from what is on the server
  function restart(fresh) {
    urls.current.forEach(url => URL.revokeObjectURL(url));
    urls.current = [];
    setData(phdFormData(fresh));
    setPicked({});
    setDirty(false);
  }
  const files = () => Object.fromEntries(Object.entries(picked).map(([field, { file }]) => [field, file]));
  return { data, setData, set, marks, setMarks, touch, dirty, files, restart, paper: { data, set, marks, images, pickImage, readOnly: false } };
}
