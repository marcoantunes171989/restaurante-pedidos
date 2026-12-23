// Meta de faturamento por empresa e mês (migration 367). O servidor confere empresa e permissão;
// aqui ficam a leitura, a gravação e a conversão da meta mensal para o período do Dashboard.
import { funcaoAusente, lerNumeroDigitado } from "./parametrosCaixa.js";

const chaveMes = (ano, mes) => `${ano}-${String(mes).padStart(2, "0")}`;

/**
 * Meta do período de `inicio` a `fim` (datas, inclusive): o valor de cada mês é dividido igualmente
 * pelos seus dias. null quando algum mês do período não tem meta (somar só parte enganaria).
 */
export function metaDoPeriodo(metas, inicio, fim) {
  const porMes = new Map((metas || []).map((m) => [m.mes, Number(m.valor) || 0]));
  const ultimo = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate());
  let dia = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
  let total = 0;
  let dias = 0;
  while (dia <= ultimo) {
    const ano = dia.getFullYear();
    const mes = dia.getMonth();
    const valor = porMes.get(chaveMes(ano, mes + 1));
    if (!(valor > 0)) return null;
    total += valor / new Date(ano, mes + 1, 0).getDate();
    dias += 1;
    dia = new Date(ano, mes, dia.getDate() + 1);
  }
  return dias ? Math.round(total * 100) / 100 : null;
}

const textoDoValor = (v) => (v > 0 ? Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");

/** Os 12 campos de um ano: texto de cada mês ("" sem meta). */
export function formularioDoAno(metas, ano) {
  const porMes = new Map((metas || []).map((m) => [m.mes, Number(m.valor)]));
  return Array.from({ length: 12 }, (_, i) => textoDoValor(porMes.get(chaveMes(ano, i + 1))));
}

/** Só os meses alterados → o que gravar (valor null apaga), ou a mensagem do primeiro campo errado. */
export function metasAlteradas(metas, ano, textos) {
  const antes = formularioDoAno(metas, ano);
  const lista = [];
  for (let i = 0; i < 12; i += 1) {
    if (textos[i] === antes[i]) continue;
    const n = lerNumeroDigitado(textos[i]);
    if (n !== null && !(n > 0 && n <= 999999999.99)) {
      return { ok: false, erro: `${String(i + 1).padStart(2, "0")}/${ano}: informe um valor maior que zero, com até duas casas, ou deixe em branco.` };
    }
    lista.push({ mes: chaveMes(ano, i + 1), valor: n });
  }
  return { ok: true, metas: lista };
}

/** null = banco sem a migration 367. */
export async function buscarMetas(supabase, lojaId) {
  if (!supabase?.rpc || lojaId == null) return null;
  const { data, error } = await supabase.rpc("app_metas_faturamento", { p_loja_id: lojaId });
  if (error) { if (funcaoAusente(error)) return null; throw error; }
  return Array.isArray(data?.metas) ? data.metas : null;
}

export async function salvarMetas(supabase, lojaId, metas) {
  const { data, error } = await supabase.rpc("app_salvar_metas_faturamento", { p_loja_id: lojaId, p_metas: metas });
  if (error) throw error;
  return data?.metas || [];
}
