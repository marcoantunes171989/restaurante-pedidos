// Célula do CSV. Os dados vêm de quem visita o site: texto começando com = + - @ viraria fórmula no Excel.
export function celulaCsv(valor) {
  const texto = String(valor ?? "");
  const seguro = /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
  return `"${seguro.replaceAll('"', '""')}"`;
}
