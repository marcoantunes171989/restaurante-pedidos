import { imprimirFilaProducao } from "../pages/pdv/pdvCuponsTermicos";
import { useEffect, useRef } from "react";

// Intervalo entre uma comanda e a próxima: pop-ups em sequência são bloqueados pelo navegador.
const INTERVALO_MS = 400;
const FALHA_POPUP = "Falha na impressão automática (pop-up bloqueado ou cancelado). Reimprima no painel.";
const FALHA_INESPERADA = "Erro inesperado na impressão automática.";

const semAcao = async () => {};
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Imprime uma comanda e grava na fila o que aconteceu.
async function processarJob(job, lojaInfo, atualizar) {
  const tentativas = (job.tentativas || 0) + 1;
  const registrarErro = (erroMsg) => atualizar(job.id, { status: "erro", erroMsg, tentativas, precisaIntervencao: true });

  try {
    if (await imprimirFilaProducao(job, { lojaInfo })) {
      await atualizar(job.id, { status: "impresso", tentativas, precisaIntervencao: false });
    } else {
      await registrarErro(FALHA_POPUP);
    }
  } catch (erro) {
    await registrarErro(erro?.message || FALHA_INESPERADA);
  }
}

const aguardaImpressaoAuto = (job, assumidas) =>
  job.status === "pendente" && job.impressaoAuto !== false && !assumidas.has(job.id);

// Estação silenciosa: imprime no navegador desta máquina as filas pendentes com
// impressão automática e atualiza o status. Fica montada na Operação / Cozinha.
const EstacaoImpressaoAuto = ({
  impressoes = [],
  lojaInfo = null,
  ativo = true,
  onAtualizarStatus = semAcao,
}) => {
  // Comandas que esta tela já pegou: cada uma é tentada uma vez só.
  const assumidasRef = useRef(new Set());

  useEffect(() => {
    if (!ativo) return undefined;
    const assumidas = assumidasRef.current;
    const fila = (impressoes || []).filter((job) => aguardaImpressaoAuto(job, assumidas));
    if (fila.length === 0) return undefined;

    let interrompido = false;
    (async () => {
      for (const [posicao, job] of fila.entries()) {
        if (interrompido) return;
        assumidas.add(job.id);
        if (posicao > 0) await esperar(INTERVALO_MS);
        await processarJob(job, lojaInfo, onAtualizarStatus);
      }
    })();

    return () => { interrompido = true; };
  }, [impressoes, ativo, lojaInfo, onAtualizarStatus]);

  return null;
};

export default EstacaoImpressaoAuto;
