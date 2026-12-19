// ════════════════════════════════════════════════════════════
//  Histórico de uma nota AGRUPADO POR TENTATIVA DE ENVIO.
//
//  Cada tentativa junta: o que foi preparado antes (dados montados, manutenção
//  fiscal, data renovada), o envio à SEFAZ e o resultado, com a causa provável
//  e o que fazer. Serve ao cliente (frase simples) e ao técnico (campos
//  técnicos e payload).
//
//  Funções puras: recebem os eventos do log da nota (loja_fiscal_documento_evento)
//  e devolvem estruturas prontas para a tela.
// ════════════════════════════════════════════════════════════

// ─── Tipos de evento do log ──────────────────────────────────

const EVENTO_MANUTENCAO = "MANUTENCAO_FISCAL";
const EVENTO_ENVIADO = "SEFAZ_ENVIADO";
const EVENTO_AUTORIZADO = "SEFAZ_AUTORIZADO";
const EVENTO_REJEITADO = "SEFAZ_REJEITADO";
const EVENTO_ERRO = "SEFAZ_ERRO";
const EVENTOS_DE_RESULTADO = [EVENTO_AUTORIZADO, EVENTO_REJEITADO, EVENTO_ERRO];

/** O envio é registrado com este motivo antes de a SEFAZ responder. */
const MOTIVO_ENVIANDO = "Enviando à SEFAZ";
const CSTAT_NAO_ENCONTRADA = 217;

/** Tipo de evento do log, para os filtros da tela. */
export function categoriaDoEvento(evento) {
  const tipo = String(evento?.tipo || "");
  if (tipo === EVENTO_MANUTENCAO) return "manutencao";
  const ehEnvio = tipo.startsWith("SEFAZ_") || tipo.startsWith("EVENTO_") || tipo.startsWith("CONTINGENCIA") || tipo === "CANCELADO";
  if (ehEnvio) return "envio";
  return "sistema"; // reserva, dados montados, refeito, data renovada, descartado…
}

const ehInicioDeEnvio = (evento) => evento?.tipo === EVENTO_ENVIADO && String(evento?.payload?.xMotivo || "") === MOTIVO_ENVIANDO;

const ehResultado = (evento) => EVENTOS_DE_RESULTADO.includes(evento?.tipo) || (evento?.tipo === EVENTO_ENVIADO && !ehInicioDeEnvio(evento));

// ─── Resultado de uma tentativa ──────────────────────────────

/**
 * Resultado de uma tentativa a partir do evento final.
 * tipo: autorizada | rejeitada | tecnica | tecnica_apos | nao_recebida | sem_resposta | sem_confirmacao | interrompida | em_andamento
 */
export function resultadoDoEvento(evento) {
  if (!evento) return { tipo: "em_andamento", titulo: "Sem resultado registrado", cStat: null, xMotivo: "" };
  const payload = evento.payload || {};
  const temCodigo = payload.cStat != null && payload.cStat !== "";
  const cStat = temCodigo ? Number(payload.cStat) : null;
  const xMotivo = String(payload.xMotivo || payload.detalhe || "");

  if (evento.tipo === EVENTO_AUTORIZADO) {
    return { tipo: "autorizada", titulo: "Autorizada pela SEFAZ", cStat, xMotivo, protocolo: payload.protocolo || null };
  }
  if (evento.tipo === EVENTO_REJEITADO) {
    const sufixoCodigo = cStat != null ? ` (código ${cStat})` : "";
    return { tipo: "rejeitada", titulo: `Rejeitada pela SEFAZ${sufixoCodigo}`, cStat, xMotivo };
  }
  if (payload.falhaInterna) {
    return payload.etapa === "apos_envio"
      ? { tipo: "tecnica_apos", titulo: "Falha técnica depois do envio", cStat: null, xMotivo }
      : { tipo: "tecnica", titulo: "Falha técnica antes de chegar à SEFAZ", cStat: null, xMotivo };
  }
  if (evento.tipo === EVENTO_ERRO) {
    if (cStat === CSTAT_NAO_ENCONTRADA || payload.consulta === "nao_encontrada") {
      return { tipo: "nao_recebida", titulo: "A SEFAZ não recebeu a nota", cStat, xMotivo };
    }
    return { tipo: "sem_resposta", titulo: "SEFAZ sem resposta", cStat, xMotivo };
  }
  return { tipo: "sem_confirmacao", titulo: "Enviada, sem confirmação da SEFAZ", cStat, xMotivo };
}

// ─── Causa provável e o que fazer ────────────────────────────

const AVISO_DENEGADO = "Falar com o contador: o número não pode ser reaproveitado.";
const AVISO_CONSULTAR_ANTES = "Use Consultar na SEFAZ: a nota pode já estar autorizada.";

// Por código da SEFAZ (os mais comuns na emissão). `quem`: cliente | tecnico | contador.
const ANALISE_POR_CODIGO = {
  209: {
    causa: "A Inscrição Estadual do emitente não passa na validação da SEFAZ.",
    acao: "Conferir a IE em Configurações › Dados da Empresa (precisa ser a IE habilitada para NFC-e, com os dígitos corretos) e reenviar.",
    quem: "cliente",
  },
  373: {
    causa: "Em homologação, o 1º item da nota precisa ter a descrição oficial de teste.",
    acao: "O sistema já preenche essa descrição nas versões novas: reenvie a nota.",
    quem: "tecnico",
  },
  704: {
    causa: "A data/hora de emissão ficou antiga demais (a SEFAZ aceita poucos minutos).",
    acao: "Reenvie: o sistema renova a data-hora a cada nova tentativa.",
    quem: "cliente",
  },
  217: { causa: "A SEFAZ não tem registro desta nota.", acao: "Pode reenviar com segurança (o número é mantido).", quem: "cliente" },
  778: {
    causa: "O NCM de um item não existe na tabela da SEFAZ.",
    acao: "Corrigir o NCM do produto (Configurações › Tributação) ou, só nesta nota, usar Manutenção fiscal; depois reenviar.",
    quem: "cliente",
  },
  204: { causa: "A SEFAZ já tem uma nota com este número (duplicidade).", acao: AVISO_CONSULTAR_ANTES, quem: "tecnico" },
  539: { causa: "A SEFAZ já tem uma nota com esta chave (duplicidade).", acao: AVISO_CONSULTAR_ANTES, quem: "tecnico" },
  301: { causa: "Uso denegado: irregularidade do emitente.", acao: AVISO_DENEGADO, quem: "contador" },
  302: { causa: "Uso denegado: irregularidade do destinatário.", acao: AVISO_DENEGADO, quem: "contador" },
  303: { causa: "Uso denegado: destinatário não habilitado.", acao: AVISO_DENEGADO, quem: "contador" },
};

const ANALISE_POR_TIPO = {
  autorizada: { causa: "A SEFAZ aceitou a nota.", acao: "Nada a fazer. O XML e o DANFE já podem ser baixados/impressos.", quem: "cliente" },
  tecnica: {
    causa: "O sistema falhou ao montar ou validar a nota antes de transmitir: nada chegou à SEFAZ.",
    acao: "Reenviar é seguro. Se repetir, copie o diagnóstico e envie ao suporte técnico.",
    quem: "tecnico",
  },
  tecnica_apos: {
    causa: "A nota foi transmitida, mas o sistema falhou ao ler ou gravar a resposta: a SEFAZ pode ter autorizado.",
    acao: "Clique em Consultar na SEFAZ antes de reenviar.",
    quem: "tecnico",
  },
  nao_recebida: { causa: "A consulta mostrou que a SEFAZ não recebeu esta nota.", acao: "Pode reenviar com segurança.", quem: "cliente" },
  sem_resposta: {
    causa: "A SEFAZ não respondeu a tempo (instabilidade ou conexão).",
    acao: "Clique em Consultar na SEFAZ; se não recebeu, reenvie.",
    quem: "cliente",
  },
  sem_confirmacao: {
    causa: "A nota foi enviada, mas a resposta da SEFAZ não foi confirmada.",
    acao: "Clique em Consultar na SEFAZ antes de reenviar.",
    quem: "cliente",
  },
  interrompida: {
    causa: "O envio começou, mas o servidor não registrou nenhuma resposta (a função foi interrompida ou falhou antes de gravar).",
    acao: "Nada a fazer nesta tentativa: veja a tentativa seguinte.",
    quem: "tecnico",
  },
  em_andamento: {
    causa: "O envio começou e não há resultado registrado (o servidor pode ter sido interrompido).",
    acao: "Clique em Consultar na SEFAZ para saber se ela recebeu.",
    quem: "cliente",
  },
};

/** Análise genérica de uma rejeição cujo código não está na tabela. */
function analiseDeRejeicaoDesconhecida(resultado) {
  return {
    causa: resultado.xMotivo || "A SEFAZ recusou a nota.",
    acao: "Leia o motivo, corrija o dado indicado (cadastro do produto, da empresa ou do pagamento; ou Manutenção fiscal nesta nota) e reenvie.",
    quem: "cliente",
  };
}

/** Causa provável e ação para um resultado. */
export function analiseDoResultado(resultado) {
  if (resultado.tipo === "rejeitada") return ANALISE_POR_CODIGO[resultado.cStat] || analiseDeRejeicaoDesconhecida(resultado);
  if (resultado.tipo === "sem_resposta" && ANALISE_POR_CODIGO[resultado.cStat]) return ANALISE_POR_CODIGO[resultado.cStat];
  return ANALISE_POR_TIPO[resultado.tipo] || ANALISE_POR_TIPO.sem_confirmacao;
}

// ─── Campos técnicos (visão do técnico) ──────────────────────

function textoConsultou(consultou) {
  if (consultou === true) return "sim";
  if (consultou === false) return "não";
  return "";
}

/** Campos técnicos de um evento (para a visão do técnico). */
export function camposTecnicos(evento) {
  const payload = evento?.payload || {};
  const campos = [];
  const acrescentar = (rotulo, valor) => {
    if (valor === undefined || valor === null || valor === "") return;
    campos.push([rotulo, typeof valor === "object" ? JSON.stringify(valor) : String(valor)]);
  };
  const mudancaDeSituacao = evento?.status_anterior && evento?.status_novo ? `${evento.status_anterior} → ${evento.status_novo}` : evento?.status_novo;

  acrescentar("Evento", evento?.tipo);
  acrescentar("Mudança de situação", mudancaDeSituacao);
  acrescentar("Código SEFAZ (cStat)", payload.cStat);
  acrescentar("Motivo (xMotivo)", payload.xMotivo);
  acrescentar("Protocolo", payload.protocolo);
  acrescentar("Etapa da falha", payload.etapa);
  acrescentar("Tipo do erro", payload.tipoErro);
  acrescentar("Detalhe do erro", payload.detalhe);
  acrescentar("Consultou a SEFAZ antes", textoConsultou(payload.consultou));
  acrescentar("Resultado da consulta", payload.consulta);
  acrescentar("Data de emissão renovada sem gravar", payload.dhEmiRenovadoSemGravar ? `sim (${payload.dhEmi || ""})` : "");
  return campos;
}

// ─── Agrupamento em tentativas ───────────────────────────────

/** Diferença em milissegundos entre duas datas (nunca negativa); null se faltar alguma. */
function milissegundosEntre(inicio, fim) {
  if (!inicio || !fim) return null;
  return Math.max(0, new Date(fim).getTime() - new Date(inicio).getTime());
}

/** Resultado de uma tentativa já montada: o do evento final, ou "interrompida"/"em andamento" quando não houve resposta. */
function resultadoDaTentativa(tentativa) {
  if (tentativa.fechada) return resultadoDoEvento(tentativa.resultadoEvento);
  // Envio sem resposta registrada: se já veio outro envio depois, aquele foi interrompido; se é o último, ainda pode estar em andamento.
  if (tentativa.interrompida) {
    return { tipo: "interrompida", titulo: "Sem resposta registrada (interrompida)", cStat: null, xMotivo: "" };
  }
  return resultadoDoEvento(null);
}

/** Completa a tentativa (resultado, análise, tempos) antes de guardá-la na lista. */
function finalizarTentativa(tentativa) {
  const ultimoEvento = tentativa.eventos[tentativa.eventos.length - 1];
  const resultado = resultadoDaTentativa(tentativa);
  tentativa.resultado = resultado;
  tentativa.analise = analiseDoResultado(resultado);
  tentativa.fim = tentativa.fechada ? tentativa.resultadoEvento.criado_em : ultimoEvento?.criado_em || tentativa.inicio;
  tentativa.duracaoMs = tentativa.fechada ? milissegundosEntre(tentativa.inicio, tentativa.fim) : null;
  tentativa.manutencoes = tentativa.preparo.filter((evento) => evento.tipo === EVENTO_MANUTENCAO);
  tentativa.aberta = !tentativa.fechada;
  return tentativa;
}

/**
 * Agrupa os eventos (em ordem cronológica) em tentativas de envio.
 * @param {{id:any, tipo:string, status_anterior?:string, status_novo?:string, payload?:object, criado_em?:string}[]} eventos  eventos BRUTOS do log
 * @returns {{ tentativas: object[], depois: object[] }}  (o que veio antes do 1º envio entra no `preparo` da 1ª tentativa; o que sobrou no fim é `depois`)
 *  tentativa: { numero, inicio, fim, duracaoMs, resultado, analise, preparo[], eventos[], manutencoes[], aberta }
 */
export function agruparTentativas(eventos = []) {
  const ordenados = [...eventos].sort((a, b) => String(a.criado_em || "").localeCompare(String(b.criado_em || "")));
  const tentativas = [];
  let preparoPendente = []; // eventos que ainda não pertencem a nenhum envio
  let atual = null;

  const fecharAtual = () => {
    if (!atual) return;
    tentativas.push(finalizarTentativa(atual));
    atual = null;
  };
  const novoPreparo = () => {
    const preparo = preparoPendente;
    preparoPendente = [];
    return preparo;
  };

  for (const evento of ordenados) {
    if (ehInicioDeEnvio(evento)) {
      if (atual && !atual.fechada) atual.interrompida = true;
      fecharAtual();
      atual = { numero: tentativas.length + 1, inicio: evento.criado_em, preparo: novoPreparo(), eventos: [evento], fechada: false, resultadoEvento: null };
    } else if (ehResultado(evento)) {
      if (atual && !atual.fechada) {
        atual.eventos.push(evento);
        atual.fechada = true;
        atual.resultadoEvento = evento;
        fecharAtual();
      } else {
        // Resposta sem envio aberto (consulta à SEFAZ, retorno de contingência): vira uma "tentativa" própria, marcada como consulta.
        fecharAtual();
        atual = { numero: tentativas.length + 1, inicio: evento.criado_em, preparo: novoPreparo(), eventos: [evento], fechada: true, resultadoEvento: evento, consulta: true };
        fecharAtual();
      }
    } else if (atual && !atual.fechada) {
      atual.eventos.push(evento); // evento no meio do envio (raro): fica na tentativa
    } else {
      preparoPendente.push(evento);
    }
  }
  fecharAtual(); // envio sem resultado fica como "em andamento"
  return { tentativas, depois: preparoPendente };
}

// ─── Apresentação ────────────────────────────────────────────

function textoDuracao(duracaoMs) {
  if (duracaoMs == null) return "";
  return ` em ${duracaoMs < 1000 ? "menos de 1 s" : `${Math.round(duracaoMs / 1000)} s`}`;
}

/** Frase de uma linha por tentativa, para o cliente. */
export function fraseDaTentativa(tentativa) {
  const quem = tentativa.consulta ? "Consulta" : `Tentativa ${tentativa.numero}`;
  return `${quem}: ${tentativa.resultado.titulo}${textoDuracao(tentativa.duracaoMs)}.`;
}

/** Quantas tentativas deram cada resultado, e a última (para o resumo do topo). */
export function resumoDasTentativas(grupo) {
  const envios = grupo.tentativas.filter((t) => !t.consulta);
  const manutencoesDasTentativas = grupo.tentativas.reduce((soma, t) => soma + t.manutencoes.length, 0);
  const manutencoesDepois = grupo.depois.filter((evento) => evento.tipo === EVENTO_MANUTENCAO).length;
  return {
    envios: envios.length,
    consultas: grupo.tentativas.length - envios.length,
    manutencoes: manutencoesDasTentativas + manutencoesDepois,
    rejeicoes: envios.filter((t) => t.resultado.tipo === "rejeitada").length,
    falhasTecnicas: envios.filter((t) => ["tecnica", "tecnica_apos"].includes(t.resultado.tipo)).length,
    ultima: grupo.tentativas[grupo.tentativas.length - 1] || null,
  };
}
