/** Opens a print-ready report; choose Save as PDF in the browser dialog. */
export function printTablePdf(title: string, rows: (string | number | null | undefined)[][]) {
  const win = window.open('', '_blank');
  if (!win) throw new Error('Allow popups to export PDF.');
  const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
  const [head = [], ...body] = rows;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:A4 landscape;margin:15mm}body{font:12px Arial;color:#102540}h1{border-bottom:3px solid #bb9656;padding-bottom:12px}table{width:100%;border-collapse:collapse}th,td{padding:7px;border-bottom:1px solid #d7dbe2;text-align:left;overflow-wrap:anywhere}th{background:#102540;color:white}tr{break-inside:avoid}</style></head><body><h1>UXONIC · ${esc(title)}</h1><table><thead><tr>${head.map(v=>`<th>${esc(v)}</th>`).join('')}</tr></thead><tbody>${body.map(r=>`<tr>${r.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table><script>onload=()=>print()<\/script></body></html>`);
  win.document.close();
}
