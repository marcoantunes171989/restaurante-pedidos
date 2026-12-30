/** Quebra de caixa (migration 416): limite da empresa, título do operador e as vias para imprimir. Quem gera é o banco. */
import { funcaoAusente } from "./parametrosCaixa";
import { formatCurrency } from "./formatCurrency.js";

async function chamar(supabase, nome, argumentos) {
  const { data, error } = await supabase.rpc(nome, argumentos);
  if (error) throw error;
  return data;
}
/** `null`: o banco ainda não tem a 416. */
async function opcional(promessa) {
  try { return await promessa; } catch (e) { if (funcaoAusente(e)) return null; throw e; }
}

export const buscarConfigDaQuebra = (supabase, lojaId) => opcional(chamar(supabase, "app_quebra_config", { p_loja_id: lojaId }));
export const definirLimiteDaQuebra = (supabase, lojaId, limite) => chamar(supabase, "app_quebra_definir_limite", { p_loja_id: lojaId, p_limite: limite });
export const buscarQuebraDoCaixa = (supabase, caixaId) => opcional(chamar(supabase, "app_quebra_do_caixa", { p_caixa_id: caixaId }));

const UNIDADES = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZENAS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CENTENAS = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

function ateMil(n) {
  if (n === 100) return "cem";
  const resto = n % 100;
  const fim = resto < 20 ? UNIDADES[resto] : [DEZENAS[Math.floor(resto / 10)], UNIDADES[resto % 10]].filter(Boolean).join(" e ");
  return [CENTENAS[Math.floor(n / 100)], fim].filter(Boolean).join(" e ");
}

function inteiroPorExtenso(n) {
  const grupos = [[Math.floor(n / 1e6), "milhão", "milhões"], [Math.floor(n / 1000) % 1000, "mil", "mil"], [n % 1000, "", ""]].filter(([g]) => g > 0);
  return grupos.map(([g, um, varios], i) => {
    const texto = um === "mil" && g === 1 ? "mil" : [ateMil(g), g === 1 ? um : varios].filter(Boolean).join(" ");
    // "e" antes do último grupo quando ele é menor que 100 ou centena exata.
    const ligacao = i === 0 ? "" : i === grupos.length - 1 && (g < 100 || g % 100 === 0) ? " e " : " ";
    return ligacao + texto;
  }).join("");
}

/** Valor em reais por extenso, até 999.999.999,99. */
export function valorPorExtenso(valor) {
  const centavosTotais = Math.round((Number(valor) || 0) * 100);
  const reais = Math.floor(centavosTotais / 100);
  const centavos = centavosTotais % 100;
  const nomeDosReais = reais === 1 ? "real" : reais >= 1e6 && reais % 1e6 === 0 ? "de reais" : "reais";
  const partes = [];
  if (reais > 0) partes.push(`${inteiroPorExtenso(reais)} ${nomeDosReais}`);
  if (centavos > 0) partes.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? "centavo" : "centavos"}`);
  return partes.join(" e ") || "zero real";
}

const escapar = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const dia = (iso) => String(iso || "").slice(0, 10).split("-").reverse().join("/") || "—";
const numero = (t) => `QC-${t.numero}`;
const documentoDaEmpresa = (t) => (t.documento ? ` — CNPJ/CPF ${escapar(t.documento)}` : "");
const campo = (rotulo) => `<p class="campo">${rotulo}:<span></span></p>`;
const pagina = (titulo, corpo) => `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>${titulo}</title><style>
  @page{size:A4;margin:18mm}
  body{font:13px/1.7 Arial,sans-serif;color:#111;margin:0}
  .folha{border:1px solid #111;padding:22px}
  h1{font-size:19px;margin:0 0 14px;text-align:center}
  .topo{display:flex;justify-content:space-between;gap:12px;font-weight:bold;margin-bottom:14px}
  .campo{display:flex;gap:8px;margin:14px 0 0}.campo span{flex:1;border-bottom:1px solid #111}
  .assinatura{margin:56px auto 0;width:70%;border-top:1px solid #111;text-align:center;padding-top:4px}
  .nota{font-size:11px;color:#444;margin-top:18px}
  table{width:100%;border-collapse:collapse}td{border:1px solid #999;padding:6px 10px;vertical-align:top}td:first-child{width:34%;font-weight:bold}
</style></head><body><div class="folha">${corpo}</div><script>window.onload=function(){window.print();}</script></body></html>`;

export function htmlDaPromissoria(t) {
  const valor = formatCurrency(t.valor);
  return pagina(`Nota promissória ${numero(t)}`, `
    <h1>NOTA PROMISSÓRIA</h1>
    <div class="topo"><span>Nº ${numero(t)}</span><span>Vencimento: ${dia(t.vencimento)}</span><span>${valor}</span></div>
    <p>No dia ${dia(t.vencimento)} pagarei por esta única via de nota promissória a <b>${escapar(t.empresa)}</b>${documentoDaEmpresa(t)},
    ou à sua ordem, a quantia de <b>${valor}</b> (${valorPorExtenso(t.valor)}), em moeda corrente nacional.</p>
    ${campo("Praça de pagamento")}
    <p><b>Emitente:</b> ${escapar(t.operador)}</p>
    ${campo("CPF")}${campo("Endereço")}${campo("Local e data de emissão")}
    <p class="assinatura">${escapar(t.operador)}</p>`);
}

export function htmlDoTitulo(t) {
  const linha = (r, v) => `<tr><td>${r}</td><td>${v}</td></tr>`;
  return pagina(`Título ${numero(t)}`, `
    <h1>TÍTULO A RECEBER — QUEBRA DE CAIXA</h1>
    <table>
      ${linha("Número", numero(t))}
      ${linha("Empresa", `${escapar(t.empresa)}${documentoDaEmpresa(t)}`)}
      ${linha("Operador de caixa", escapar(t.operador))}
      ${linha("Caixa conferido", escapar(t.caixa))}
      ${linha("Emissão", dia(t.emitidoEm))}
      ${linha("Vencimento", dia(t.vencimento))}
      ${linha("Valor", `${formatCurrency(t.valor)} (${valorPorExtenso(t.valor)})`)}
      ${linha("Limite de quebra de caixa", formatCurrency(t.limite))}
      ${linha("Situação", t.situacao === "pago" ? "Recebido" : "A receber")}
    </table>
    <p class="nota">Documento interno de controle. Não é boleto bancário.</p>
    <p class="assinatura">Ciente: ${escapar(t.operador)}</p>`);
}

/** Abre a janela e manda imprimir; `false`: o navegador bloqueou a janela. */
export function imprimirVia(html, abrir = (...a) => window.open(...a)) {
  const janela = abrir("", "_blank", "width=900,height=700");
  if (!janela) return false;
  janela.document.write(html);
  janela.document.close();
  return true;
}
