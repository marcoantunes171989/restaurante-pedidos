// ════════════════════════════════════════════════════════════
//  Painel Fiscal (etapa 2 da reorganização) — só cálculo, nada grava.
//  Resume em um lugar: indicadores das notas, alerta de IBPT e para onde cada
//  passo do assistente "Ativar nota fiscal" leva.
// ════════════════════════════════════════════════════════════

import { naoUsada } from "./notasFiscais.js";

const DIA = 24 * 3600000;

/** Mesmo dia (fuso de São Paulo) entre uma data ISO e "agora". */
function mesmoDiaBr(iso, agora) {
  if (!iso) return false;
  const f = (d) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return f(iso) === f(agora);
}

/** Começo do dia de "agora" no Brasil (São Paulo, UTC-3). */
export const inicioDoDiaBr = (agora = new Date()) => new Date(`${agora.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}T00:00:00-03:00`);

/**
 * Indicadores das notas da loja. Os números de hoje contam só o `ambiente` em que a loja emite: nota de teste não soma
 * com nota de verdade. Problema e contingência valem para os dois ambientes.
 * @returns {{ hoje:number, valorHoje:number, comProblema:number, emContingencia:number, autorizadasHoje:number }}
 */
export function indicadoresNotas(notas = [], agora = new Date(), ambiente = null) {
  const validas = notas.filter((n) => n && !["descartado", "cancelado"].includes(n.status));
  const umAmbiente = ["producao", "homologacao"].includes(ambiente);
  const hoje = validas.filter((n) => mesmoDiaBr(n.criadoEm, agora) && (!umAmbiente || n.ambiente === ambiente));
  const autorizadasHoje = hoje.filter((n) => n.status === "autorizado");
  const comProblema = notas.filter((n) => n && (n.status === "rejeitado" || n.status === "erro") && !naoUsada(n) && agora.getTime() - new Date(n.criadoEm).getTime() <= 7 * DIA).length;
  const emContingencia = notas.filter((n) => n && Number(n.tpEmis || 1) !== 1 && ["contingencia", "enviado", "erro"].includes(n.status)).length;
  return {
    hoje: hoje.length,
    autorizadasHoje: autorizadasHoje.length,
    valorHoje: autorizadasHoje.reduce((s, n) => s + Number(n.valorTotal || 0), 0),
    comProblema,
    emContingencia,
  };
}

/** "dd/mm/aaaa" → Date (fim do dia) ou null. */
export function dataBr(txt) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(txt || "").trim());
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 23, 59, 59);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Alerta do IBPT. `resumo` vem de resumoTabelasIbpt (datas em dd/mm/aaaa); `api`, de resumoIbptApi (conexão da loja).
 * @returns {{ id:string, nivel:'erro'|'alerta', destino:'ibpt', texto:string }|null}
 */
export function alertaIbpt(resumo, agora = new Date(), api = null) {
  const alerta = (texto) => ({ id: "ibpt-api", nivel: "alerta", destino: "ibpt", texto });
  const auto = api?.integrar && !api.temToken ? api.automatica : null;
  if (auto?.versao) { // tabela do estado buscada sozinha (migration 413)
    if (!auto.vencida) return auto.faltando?.length ? alerta(`O IBPT não tem alíquota para o NCM ${auto.faltando.join(", ")}: confira o cadastro do produto.`) : null;
    return alertaIbpt(resumo, agora) && alerta(`A tabela IBPT ${auto.versao} de ${auto.uf} venceu em ${auto.vigenciaFim}. O sistema troca sozinho assim que a nova sair; ${auto.toleradaAte ? `até ${auto.toleradaAte} o cupom continua usando a tabela vencida.` : "até lá o cupom não mostra os tributos aproximados."}`);
  }
  if (auto) return auto.uf ? alertaIbpt(resumo, agora) : null; // ainda não buscou: vale a regra da tabela importada
  if (api?.integrar && !api.temToken) {
    // Sem o token vale a tabela do estado: se ela também tem problema, os dois avisos saem juntos.
    const doEstado = alertaIbpt(resumo, agora);
    return doEstado ? { ...doEstado, texto: `${doEstado.texto} Ou informe o token da loja para atualizar pela API.` }
      : alerta("Informe o token do IBPT da loja para os tributos aproximados se atualizarem sozinhos.");
  }
  if (api?.ligado) {
    if (api.erro === "TOKEN_RECUSADO") return alerta("O IBPT recusou o token da loja: troque o token para os tributos aproximados continuarem atualizados.");
    if (api.emUso > 0 && !api.faltando?.length) return null; // tudo coberto pela API: a tabela do estado não faz falta
  }
  if (!resumo) return null;
  const uf = resumo.ufLoja || "";
  const tab = (resumo.tabelas || []).find((t) => t.uf === uf);
  if (!uf) return null;
  if (!tab) return { id: "ibpt-ausente", nivel: "alerta", destino: "ibpt", texto: `Sem tabela IBPT de ${uf}: o cupom não mostra os tributos aproximados (Lei 12.741).` };
  const fim = dataBr(tab.vigenciaFim);
  if (fim && fim.getTime() < agora.getTime()) {
    return { id: "ibpt-vencida", nivel: "alerta", destino: "ibpt", texto: `Tabela IBPT de ${uf} vencida em ${tab.vigenciaFim}: importe a vigente.` };
  }
  if (fim && fim.getTime() - agora.getTime() <= 15 * DIA) {
    return { id: "ibpt-vencendo", nivel: "alerta", destino: "ibpt", texto: `Tabela IBPT de ${uf} vence em ${tab.vigenciaFim}.` };
  }
  return null;
}

/**
 * Para onde cada passo do assistente leva.
 * `tela`: tela do menu; `aba`: aba da Tributação (quando a tela é config-fiscal).
 */
export function destinoDoPasso(alvo) {
  // `foco`: o que a tela de destino deve destacar ao abrir (seção da Emissão ou o cadastro da empresa aberto).
  switch (alvo) {
    case "empresa": return { tela: "dados-fiscais-empresa", aba: null, foco: "empresa" };
    case "produtos": return { tela: "config-fiscal", aba: "produtos:pendentes", foco: null };
    case "emissao-cert": case "emissao-csc": case "emissao-series": case "emissao-pag":
      return { tela: "emissao-fiscal", aba: null, foco: alvo };
    default: return { tela: "emissao-fiscal", aba: null, foco: null };
  }
}

/** O que Notas emitidas deve mostrar ao abrir por um aviso: só as notas dele. null = a lista toda. */
export const focoDasNotas = (alerta) => (alerta?.destino === "notas" && alerta.ids?.length ? { ids: alerta.ids, desde: alerta.desde ?? null, texto: alerta.texto } : null);

/** Destino dos alertas (notas / emissao / ibpt) → tela própria de cada assunto. Com o alerta, "notas" leva junto quais são. */
export function destinoDoAlerta(destino, alerta = null) {
  if (destino === "emissao") return { tela: "emissao-fiscal", aba: null };
  if (destino === "ibpt") return { tela: "tributos-ibpt", aba: null };
  const foco = focoDasNotas(alerta);
  return { tela: "notas-fiscais", aba: null, ...(foco && { foco }) }; // "notas" e qualquer destino desconhecido
}

/** Frase única de status para o topo do painel. */
export function statusGeral({ ativacao, alertas = [] } = {}) {
  const erros = alertas.filter((a) => a.nivel === "erro").length;
  if (!ativacao) return { tom: "neutro", titulo: "Carregando…", detalhe: "" };
  if (erros > 0) return { tom: "erro", titulo: "Atenção: há problema que impede notas", detalhe: `${erros} alerta(s) crítico(s) abaixo.` };
  if (!ativacao.prontos) {
    const faltam = ativacao.total - ativacao.feitos;
    return { tom: "alerta", titulo: "Faltam passos para emitir", detalhe: `${ativacao.feitos} de ${ativacao.total} passos concluídos (faltam ${faltam}).` };
  }
  if (!ativacao.ligada) return { tom: "alerta", titulo: "Tudo pronto: falta ligar a emissão", detalhe: "Ligue a homologação para as vendas gerarem nota de teste." };
  return { tom: "ok", titulo: "Emissão ligada", detalhe: alertas.length ? `${alertas.length} aviso(s) para revisar.` : "Sem pendências." };
}
