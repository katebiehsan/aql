/* Foto → einseitiges PDF, damit es durch dieselbe Lese-Pipeline läuft wie jede andere Datei. */
const LONG = 2000, QUALITY = 0.85;
export const isImage = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name);

const enc = (s) => new TextEncoder().encode(s);
function cat(parts) { const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; }

export function jpegPdf(jpeg, w, h) {
  const parts = [], offs = [];
  let len = 0;
  const put = (p) => { const b = typeof p === "string" ? enc(p) : p; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; put(`${n} 0 obj\n`); put(body); put("\nendobj\n"); };
  put("%PDF-1.4\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  offs[4] = len; put(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`); put(jpeg); put("\nendstream\nendobj\n");
  const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
  obj(5, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  const xref = len;
  put(`xref\n0 6\n0000000000 65535 f \n${offs.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  put(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return cat(parts);
}

export async function photoToPdf(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("Foto lässt sich nicht öffnen."); }
  const k = Math.min(1, LONG / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  const blob = await new Promise((r) => cv.toBlob(r, "image/jpeg", QUALITY));
  if (!blob) throw new Error("Foto lässt sich nicht umwandeln.");
  const pdf = jpegPdf(new Uint8Array(await blob.arrayBuffer()), w, h);
  const d = new Date(file.lastModified || Date.now()), p = (n) => String(n).padStart(2, "0");
  const base = /^(image|photo|img)[_ -]?\d*\.\w+$/i.test(file.name) || !file.name ? `Foto ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}` : file.name.replace(/\.\w+$/, "");
  return new File([pdf], `${base}.pdf`, { type: "application/pdf" });
}
