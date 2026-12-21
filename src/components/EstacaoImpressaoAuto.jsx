import { imprimirFilaProducao } from "../pages/pdv/pdvCuponsTermicos";
import { useRef, useEffect } from "react";

// Intervalo entre uma comanda e a seguinte: o navegador bloqueia pop-ups em sequência.
const PAUSA_ENTRE_COMANDAS_MS = 400;
const MSG_POPUP_BLOQUEADO = "Falha na impressão automática (pop-up bloqueado ou cancelado). Reimprima no painel.";
const MSG_ERRO_INESPERADO = "Erro inesperado na impressão automática.";

const nadaAFazer = async () => {};
const aguardar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Uma comanda só entra na fila se estiver pendente, com impressão automática
// ligada e ainda não tiver sido pega por esta tela.
const deveImprimirSozinha = (job, jaAssumidas) =>
  job.status === "pendente" && job.impressaoAuto !== false && !jaAssumidas.has(job.id);

// Imprime uma comanda e registra na fila o que aconteceu (impresso ou erro).
async function imprimirEAtualizar(job, lojaInfo, atualizarStatus) {
  const tentativas = (job.tentativas || 0) + 1;
  const marcarErro = (erroMsg) => atualizarStatus(job.id, { status: "erro", erroMsg, tentativas, precisaIntervencao: true });

  try {
    const imprimiu = await imprimirFilaProducao(job, { lojaInfo });
    if (imprimiu) await atualizarStatus(job.id, { status: "impresso", tentativas, precisaIntervencao: false });
    else await marcarErro(MSG_POPUP_BLOQUEADO);
  } catch (erro) {
    await marcarErro(erro?.message || MSG_ERRO_INESPERADO);
  }
}

// Estação silenciosa: imprime no navegador desta máquina as filas pendentes
// com impressão automática e atualiza o status. Fica montada na Operação e na
// Cozinha.
const EstacaoImpressaoAuto = ({
  ativo = true,
  lojaInfo = null,
  impressoes = [],
  onAtualizarStatus = nadaAFazer,
}) => {
  // Comandas já assumidas por esta tela; cada uma só é tentada uma vez.
  const assumidasRef = useRef(new Set());

  useEffect(() => {
    if (!ativo) { return undefined; }
    const assumidas = assumidasRef.current;
    const pendentes = (impressoes || []).filter((job) => deveImprimirSozinha(job, assumidas));
    if (!pendentes.length) { return undefined; }

    let cancelado = false;
    const imprimirPendentes = async () => {
      for (const [posicao, job] of pendentes.entries()) {
        if (cancelado) { return; }
        assumidas.add(job.id);
        if (posicao > 0) await aguardar(PAUSA_ENTRE_COMANDAS_MS);
        await imprimirEAtualizar(job, lojaInfo, onAtualizarStatus);
      }
    };
    imprimirPendentes();

    return () => { cancelado = true; };
  }, [ativo, impressoes, lojaInfo, onAtualizarStatus]);

  return null;
};

export default EstacaoImpressaoAuto;
