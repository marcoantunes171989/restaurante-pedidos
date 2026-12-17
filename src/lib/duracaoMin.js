// Formata duração em minutos de forma humana: 42 → "42min" · 2788 → "46h 28min" · 120 → "2h".
export function formatarDuracaoMin(mins) {
  const total = Math.max(0, Math.round(Number(mins) || 0));
  if (total < 60) return `${total}min`;
  const horas = Math.floor(total / 60);
  const resto = total % 60;
  return resto === 0 ? `${horas}h` : `${horas}h ${resto}min`;
}
