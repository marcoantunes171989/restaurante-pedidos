// Datas do IBPT, compartilhado pelas duas fontes (token da loja e tabela do estado).
/** "30/06/2027" ou "2027-06-30T00:00:00" → "2027-06-30"; vazio se não for data. */
export function dataIso(v) {
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(v || "").trim());
  const iso = br ? `${br[3]}-${br[2]}-${br[1]}` : /^\d{4}-\d{2}-\d{2}/.exec(String(v || "").trim())?.[0] || "";
  return iso && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) ? iso : "";
}
