/** Regras de tela dos fornecedores e da data da compra. O banco confere tudo de novo (migration 407). */
import { normalizarDocumentoFiscal } from "./emitenteFiscalService.js";
import { diaDePagamentoValido } from "./financeiro.js";

const semAcento = (texto) => String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Para comparar nomes: sem acento, pontuação nem o tipo da empresa. */
const essencia = (nome) => semAcento(nome).replace(/[^a-z0-9]+/g, " ").replace(/\b(ltda|me|epp|eireli|mei|s ?a)\b/g, " ").replace(/\s+/g, " ").trim();

export const nomeComSituacao = (f) => (f ? `${f.nome}${f.ativo ? "" : " (inativo)"}` : "");

/** Por nome, sem acento, ou por CNPJ/CPF, com ou sem pontuação. `soNome`: nas contas, onde o documento não aparece. */
export function buscarFornecedores(lista, termo, { soNome = false } = {}) {
  const nome = semAcento(termo).trim();
  if (!nome) return lista;
  const documento = normalizarDocumentoFiscal(termo);
  return lista.filter((f) => semAcento(f.nome).includes(nome) || (!soNome && /\d/.test(documento) && String(f.documento || "").includes(documento)));
}

export const mesmoNome = (a, b) => String(a || "").replace(/\s+/g, " ").trim().toLowerCase() === String(b || "").replace(/\s+/g, " ").trim().toLowerCase();

/** Cadastro com nome parecido, mas não igual: muda só acento, pontuação ou "Ltda", ou um nome começa com o outro. */
export function fornecedorParecido(lista, nome) {
  const novo = essencia(nome);
  if (novo.length < 3) return null;
  return lista.find((f) => {
    const e = essencia(f.nome);
    return e.length >= 3 && !mesmoNome(f.nome, nome) && (e === novo || e.startsWith(`${novo} `) || novo.startsWith(`${e} `));
  }) || null;
}

/** Filtro de Contas a Pagar: "" (todos), "sem" ou o número do fornecedor. */
export const passaNoFornecedor = (l, filtro) => !filtro || (filtro === "sem" ? !l.fornecedorId : String(l.fornecedorId) === filtro);

/** O que dizer quando a conta nova não aparece na lista. `noPeriodo(l)`: cabe no período; `filtro`: o de fornecedor. "" quando todas aparecem. */
export function avisoForaDaLista(contas, noPeriodo, filtro) {
  const foraDoFornecedor = !contas.every((l) => passaNoFornecedor(l, filtro)); // as da repetição têm todas o mesmo fornecedor
  const foraDoPeriodo = !contas.every(noPeriodo);
  if (!foraDoFornecedor && !foraDoPeriodo) return "";
  const onde = foraDoFornecedor && foraDoPeriodo && contas.length === 1 ? "do período e do fornecedor escolhidos" : foraDoFornecedor ? "do fornecedor escolhido" : "do período escolhido";
  return ` ${contas.length === 1 ? "Ele está" : foraDoFornecedor ? "Elas estão" : "Parte delas está"} fora ${onde} na lista.`;
}

/** { erro, aviso } da data da compra. O aviso não impede salvar. */
export function conferirDataDaCompra(data, hoje, primeiroVencimento = "") {
  if (!data) return { erro: "Informe a data da compra." };
  if (data > hoje) return { erro: "A data da compra não pode ser depois de hoje." };
  if (!diaDePagamentoValido(data, hoje)) return { erro: "A data da compra está muito antiga. Confira o ano." };
  return primeiroVencimento && data > primeiroVencimento ? { aviso: "A compra está depois do primeiro vencimento. Confira as datas." } : {};
}

const FALTA = "falta uma atualização do banco. Não lance de novo.";
/** A função do banco foi desfeita com a página aberta: as contas nasceram, mas sem o que foi informado. "" quando está tudo certo. */
export function avisoDoQueFaltou(form, contas, compras) {
  const semFornecedor = form.enviaFornecedor && !!form.fornecedorId && contas.some((c) => !c.fornecedorId);
  const semCompra = !!form.dataCompra && compras !== null && !compras[contas[0]?.serieId];
  if (form.repeticao === "recorrente") return semFornecedor ? `As contas foram criadas, mas sem o fornecedor: ${FALTA}` : "";
  const faltou = [semFornecedor && "sem o fornecedor", semCompra && "sem a data da compra"].filter(Boolean).join(" e ");
  return faltou ? `As parcelas foram criadas, mas ${faltou}: ${FALTA}` : "";
}
