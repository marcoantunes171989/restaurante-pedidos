// Roteiro da emissão fiscal mostrado no modal do PDV. Junta as etapas previstas com os avisos
// reais de src/lib/fiscal/emissaoPdv.js (`onPasso`): sem aviso, a etapa continua "Aguardando".

export const SEGUNDOS_PARA_AVISAR_DEMORA = 12;

const ETAPAS_PREVISTAS = [
  { chave: "venda", titulo: () => "Conferência da venda", explicacao: () => "Confere itens, valores, formas de pagamento e a tributação de cada produto." },
  { chave: "validacao", titulo: () => "Validação dos dados fiscais", explicacao: () => "Confere o emitente e o destinatário antes de gastar um número de nota." },
  { chave: "reserva", titulo: () => "Reserva da numeração", explicacao: () => "Separa o número da nota para esta venda, sem risco de duplicar." },
  { chave: "envio", titulo: () => "Envio e autorização na SEFAZ", explicacao: (sigla) => `O servidor monta o XML da ${sigla}, assina com o certificado digital, transmite e aguarda a resposta.` },
];

// Só entra no roteiro quando a SEFAZ está indisponível.
const ETAPA_CONTINGENCIA = { chave: "contingencia", titulo: () => "Contingência", explicacao: () => "Caminho alternativo para quando a SEFAZ não responde." };

/**
 * @returns {{ chave, estado:'aguardando'|'andamento'|'ok'|'alerta'|'erro', titulo, explicacao, situacao, detalhe?, hora? }[]}
 */
export function etapasDaEmissao({ passos = [], nfe = false, concluido = false } = {}) {
  const sigla = nfe ? "NF-e" : "NFC-e";
  const previstas = passos.some((p) => p.chave === ETAPA_CONTINGENCIA.chave) ? [...ETAPAS_PREVISTAS, ETAPA_CONTINGENCIA] : ETAPAS_PREVISTAS;
  return previstas.map((prevista) => {
    const base = { chave: prevista.chave, explicacao: prevista.explicacao(sigla) };
    const passo = passos.find((p) => p.chave === prevista.chave);
    if (!passo) return { ...base, estado: "aguardando", titulo: prevista.titulo(sigla), situacao: concluido ? "Não executado" : "Aguardando" };
    // Processo encerrado com a etapa ainda aberta (prazo estourado): para de girar.
    const semResposta = concluido && passo.estado === "andamento";
    return {
      ...base,
      estado: semResposta ? "alerta" : passo.estado,
      titulo: passo.titulo,
      detalhe: semResposta ? "Sem resposta dentro do prazo." : passo.detalhe,
      hora: passo.hora,
      situacao: "",
    };
  });
}

/** Barra do topo: quanto do roteiro já terminou e qual é a etapa da vez. */
export function progressoDaEmissao({ etapas = [], resultado = null } = {}) {
  const total = etapas.length;
  const feitas = etapas.filter((e) => e.estado === "ok" || e.estado === "alerta").length;
  const porcento = total ? Math.round((feitas / total) * 100) : 0;
  if (resultado?.estado === "autorizada") return { porcento: 100, rotulo: "Nota autorizada" };
  if (resultado?.estado === "contingencia") return { porcento: 100, rotulo: "Nota emitida em contingência" };
  if (resultado) return { porcento, rotulo: "Emissão não concluída" };
  const atual = etapas.findIndex((e) => e.estado === "andamento");
  const indice = atual >= 0 ? atual : Math.min(feitas, total - 1);
  return { porcento, rotulo: `Etapa ${indice + 1} de ${total}` };
}
