// Draws passages: paragraphs, tables and simple line or bar figures in the style of the exam.
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const nice = span => { const p = 10 ** Math.floor(Math.log10(span / 4)), m = span / 4 / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
export function figureHTML(f) {
  const W = 340, H = 230, L = 46, R = 10, T = 10, B = 42, lo = f.ymin || 0, hi = f.ymax, y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo)), out = [], step = nice(hi - lo);
  for (let v = lo; v <= hi + 1e-9; v += step) out.push(`<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${+v.toFixed(2)}</text>`);
  if (f.type === 'line') {
    const max = f.xs.at(-1), min = f.xs[0], x = v => L + 8 + (W - L - R - 16) * (v - min) / (max - min), xs = nice(max - min);
    for (let v = min; v <= max + 1e-9; v += xs) out.push(`<text x="${x(v)}" y="${H - B + 16}" text-anchor="middle">${+v.toFixed(2)}</text>`);
    f.series.forEach((s, i) => { out.push(`<polyline class="s${i}" points="${s.v.map((v, j) => `${x(f.xs[j]).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`, ...s.v.map((v, j) => mark(i, x(f.xs[j]), y(v)))); });
  } else {
    const w = (W - L - R) / f.cats.length, s = f.series[0];
    f.cats.forEach((c, i) => { const m = L + w * (i + .5), v = s.v[i], e = s.err?.[i], b = Math.min(48, w * .5), t = y(v), z = y(lo);
      out.push(`<path class="column" d="M${m - b / 2} ${z}V${t + 4}q0 -4 4 -4H${m + b / 2 - 4}q4 0 4 4V${z}Z"/><text x="${m}" y="${H - B + 16}" text-anchor="middle">${esc(c)}</text>`);
      if (e) out.push(`<path class="err" d="M${m} ${y(v + e)}V${y(v - e)}M${m - 6} ${y(v + e)}h12M${m - 6} ${y(v - e)}h12"/>`); });
  }
  const data = f.series.map(s => `${s.name}: ${s.v.map((v, i) => `${(f.xs || f.cats)[i]}, ${v}`).join('; ')}`).join('. ');
  return `<figure>${f.series.length > 1 ? `<div class="key">${f.series.map((s, i) => `<span><svg width="30" height="12" aria-hidden="true"><line class="s${i}" x1="0" x2="30" y1="6" y2="6"/>${mark(i, 15, 6)}</svg>${esc(s.name)}</span>`).join('')}</div>` : ''}
  <svg class="plot" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(f.cap + '. ' + data)}"><text x="0" y="0" transform="translate(11 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">${esc(f.y)}</text>${out.join('')}<line class="axis" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/><text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">${esc(f.x)}</text></svg><figcaption>${esc(f.cap)}</figcaption></figure>`;
}
const mark = (i, x, y) => i ? `<rect class="m${i}" x="${x - 4}" y="${y - 4}" width="8" height="8"/>` : `<circle class="m0" cx="${x}" cy="${y}" r="4"/>`;
export const passageHTML = p => p.text.split('\n\n').map(b => {
  const fig = b.match(/^\[figure (\d+)\]$/); if (fig) return figureHTML(p.figs[fig[1] - 1]);
  const L = b.split('\n'); if (!L.some(l => l.includes(' | '))) return `<p>${L.map(esc).join('<br>')}</p>`;
  const rows = L.filter(l => l.includes(' | ')).map(l => l.split(' | ')), cap = L.find(l => !l.includes(' | '));
  return `<div class="scroll"><table>${cap ? `<caption>${esc(cap)}</caption>` : ''}<thead><tr>${rows[0].map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map((c, i) => i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}).join('');
