/** "2026-12-31" → "31/12/2026"; vazio continua vazio. */
export function formatarDataBR(s) {
  if (!s) return "";
  const [y, m, d] = s.split("-");
  return `${d}/${m}/${y}`;
}
