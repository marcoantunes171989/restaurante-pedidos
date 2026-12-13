/** "agora", "há 5 min", "há 2h 05min" ou "há 3 dia(s)" a partir de uma data ISO. */
export function tempoRelativo(iso) {
  if (!iso) return "—";
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "agora";
  const m = Math.floor(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  if (h < 24) return `há ${h}h${rm ? ` ${String(rm).padStart(2, "0")}min` : ""}`;
  return `há ${Math.floor(h / 24)} dia(s)`;
}
