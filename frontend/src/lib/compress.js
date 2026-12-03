// Make a photo smaller before it is sent: at most 1600 px on its longer side, saved as WebP (JPEG where the browser
// cannot make WebP). A photo that would not get smaller is kept as it is; GIFs are kept (they may move).
export async function compressImage(file, { maxSide = 1600, quality = 0.72 } = {}) {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) return { file, originalSize: file.size };
  let source;
  try {
    source = await createImageBitmap(file);
  } catch {
    source = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    }).catch(() => null);
  }
  if (!source) return { file, originalSize: file.size };
  const width = source.width || source.naturalWidth;
  const height = source.height || source.naturalHeight;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';   // a transparent PNG gets a white background
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  const toBlob = type => new Promise(resolve => canvas.toBlob(resolve, type, quality));
  let blob = await toBlob('image/webp');
  if (!blob || blob.type !== 'image/webp') blob = await toBlob('image/jpeg');
  if (!blob || blob.size >= file.size) return { file, originalSize: file.size, width, height };
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const name = `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.${ext}`;
  return { file: new File([blob], name, { type: blob.type }), originalSize: file.size, width: w, height: h };
}

export const fmtSize = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
