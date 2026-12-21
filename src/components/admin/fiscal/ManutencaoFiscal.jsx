import { useState, useRef, useMemo, useEffect, useCallback } from "react";
import { buscarHistoricoDocumento } from "../../../lib/fiscal/notasFiscais";
import { aplicarAlteracoes, celulasDaNota } from "../../../lib/fiscal/manutencaoCampos.js";
import { montarXmlNFe } from "../../../lib/fiscal/nfeXml.js";
import { xmlIndentado } from "../../../lib/fiscal/xmlNota.js";
import { AbaDeCampos } from "./manutencao/CamposDaNota";
import { AbaDoLog, AbaDoXml, EscolhaDeAba, RodapeDaManutencao, ResultadoDaGravacao } from "./manutencao/AbasEGravacao";
import {
  CLASSE_ACAO_CLARA,
  CLASSE_COR_ERRO,
  dataHoraBrasil,
  estadoAoFalharAbertura,
  TAMANHO_MINIMO_DO_MOTIVO,
  TEXTO_FALHA_AO_ABRIR,
  TEXTO_FALHA_AO_GRAVAR,
  TEXTO_FALHA_DE_REDE,
  TITULO_DO_EVENTO_NO_LOG,
} from "./manutencao/apoioManutencao";

/*
 * Manutenção Fiscal: mostra os dados da nota em células editáveis, a prévia do XML formatado,
 * grava as alterações com log (usuário, data e motivo) e retransmite.
 * Vale só para notas que a SEFAZ ainda não autorizou. Quantidades, valores, chave e identificação
 * ficam travados (vêm do pedido ou do cadastro).
 */

const SEM_ALTERACOES = { dados: null, aplicadas: [], erros: [], errosPorCaminho: {} };

// Junta no texto do resultado a confirmação da gravação e, se houve, o retorno da retransmissão.
function resultadoDaGravacao(resposta, mensagemEmissao) {
  const autor = resposta.usuario?.nome || "usuário";
  let texto = `Manutenção gravada por ${autor} em ${dataHoraBrasil(resposta.em || new Date().toISOString())}.`;
  let ok = true;
  if (resposta.emissao) {
    const retorno = mensagemEmissao
      ? mensagemEmissao(resposta.emissao)
      : { ok: !!resposta.emissao.ok, texto: resposta.emissao.erro || resposta.emissao.xMotivo || "" };
    ok = !!retorno.ok;
    texto += ` Retransmissão: ${retorno.texto}`;
  }
  return { ok, texto };
}

// XML formatado da nota com as alterações aplicadas; só é montado quando a aba dele está aberta.
function previaDoXml(abaAtiva, dados) {
  if (abaAtiva !== "xml" || !dados) return { texto: "", erro: "" };
  try {
    return { texto: xmlIndentado(montarXmlNFe(dados).xml), erro: "" };
  } catch (e) {
    return { texto: "", erro: e.message };
  }
}

// Corpo do pedido de gravação: só o que de fato mudou, com o motivo já sem espaços nas pontas.
function corpoDaGravacao({ notaId, motivo: justificativa, aplicadas, transmitir }) {
  return {
    acao: "manutencao_salvar",
    documentoId: notaId,
    motivo: justificativa.trim(),
    alteracoes: aplicadas.map((a) => ({ caminho: a.caminho, valor: a.para })),
    transmitir,
  };
}

// Mensagem do servidor quando a gravação é recusada: erro, detalhe e a lista de erros por campo.
function textoDaFalhaNaGravacao(resposta) {
  const partes = [resposta?.erro || TEXTO_FALHA_AO_GRAVAR, resposta?.detalhe, ...(resposta?.erros || [])];
  return partes.filter(Boolean).join(" ");
}

// Histórico da manutenção: só é buscado com a aba "log" aberta; "vivo" evita gravar estado depois de fechar.
function useLogDaManutencao({ aba: abaAtiva, supabase, notaId, chave }) {
  const [log, setLog] = useState(() => ({ chave: "", linhas: [], erro: "" }));

  useEffect(() => {
    if (abaAtiva !== "log" || !supabase) return undefined;
    let vivo = true;
    buscarHistoricoDocumento(supabase, notaId)
      .then((linhas) => { if (vivo) setLog({ chave, linhas: linhas.filter((l) => l.titulo === TITULO_DO_EVENTO_NO_LOG), erro: "" }); })
      .catch((e) => { if (vivo) setLog({ chave, linhas: [], erro: e.message }); });
    return () => { vivo = false; };
  }, [abaAtiva, supabase, notaId, chave]);

  return { log, carregando: abaAtiva === "log" && log.chave !== chave };
}

function CabecalhoDaManutencao({ titulo, ajuda, aoFechar }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="text-[13px] font-semibold text-[var(--pp-text)]">{titulo}</p>
        <p className="text-[11px] text-[var(--pp-text-muted)]">{ajuda}</p>
      </div>
      <button type="button" className={CLASSE_ACAO_CLARA} onClick={aoFechar}>Fechar</button>
    </div>
  );
}

export default function ManutencaoFiscal({ nota, supabase, buscar, mensagemEmissao, onConcluido, onFechar }) {
  const [situacaoManutencao, definirSituacaoManutencao] = useState({ carregando: true, erro: "", base: null, documento: null });
  const [edicoes, setEdicoes] = useState({});
  const [justificativa, definirJustificativa] = useState("");
  const [abaAtiva, trocarAba] = useState("campos");
  const [gravandoAcao, definirGravandoAcao] = useState("");
  const [retornoGravacao, definirRetornoGravacao] = useState(null);
  const [concluida, setConcluida] = useState(false); // retransmissão deu certo: não há mais o que editar
  const chaveDoLog = `${nota.id}|${retornoGravacao?.texto || ""}`;

  // A função de busca vem do pai e pode mudar a cada render: guardamos a mais recente numa ref.
  const buscaMaisRecenteRef = useRef(buscar);
  useEffect(() => { buscaMaisRecenteRef.current = buscar; });

  const carregarDadosDaNota = useCallback(async () => {
    try {
      const resposta = await buscaMaisRecenteRef.current({ acao: "manutencao_abrir", documentoId: nota.id });
      if (!resposta?.ok) {
        definirSituacaoManutencao({ ...estadoAoFalharAbertura(), erro: resposta?.erro || TEXTO_FALHA_AO_ABRIR });
        return;
      }
      definirSituacaoManutencao({ carregando: false, erro: "", base: resposta.dados, documento: resposta.documento });
      setEdicoes({});
    } catch {
      definirSituacaoManutencao(estadoAoFalharAbertura());
    }
  }, [nota.id]);
  useEffect(() => { carregarDadosDaNota(); }, [carregarDadosDaNota]);

  const alteracoes = useMemo(() => Object.entries(edicoes).map(([caminho, valor]) => ({ caminho, valor })), [edicoes]);
  const aplicado = useMemo(
    () => (situacaoManutencao.base ? aplicarAlteracoes(situacaoManutencao.base, alteracoes) : SEM_ALTERACOES),
    [situacaoManutencao.base, alteracoes],
  );
  const camposDaNota = useMemo(() => (situacaoManutencao.base ? celulasDaNota(situacaoManutencao.base) : []), [situacaoManutencao.base]);
  const alteradas = useMemo(() => new Set(aplicado.aplicadas.map((a) => a.caminho)), [aplicado.aplicadas]);

  // O XML só é montado quando a aba dele está aberta.
  const xml = useMemo(() => previaDoXml(abaAtiva, aplicado.dados), [abaAtiva, aplicado.dados]);
  const { log, carregando: logCarregando } = useLogDaManutencao({ aba: abaAtiva, supabase, notaId: nota.id, chave: chaveDoLog });

  // Voltar ao valor original remove a edição daquele campo.
  const registrarEdicao = (caminho, valor) => setEdicoes((anteriores) => {
    const original = String(camposDaNota.find((c) => c.caminho === caminho)?.valor ?? "");
    const proximas = { ...anteriores };
    if (valor === original) delete proximas[caminho]; else proximas[caminho] = valor;
    return proximas;
  });

  const possuiErros = aplicado.erros.length > 0;
  const motivoValido = justificativa.trim().length >= TAMANHO_MINIMO_DO_MOTIVO;
  const podeGravar = !gravandoAcao && aplicado.aplicadas.length > 0 && !possuiErros && motivoValido;

  async function gravarAlteracoes(transmitir) {
    definirGravandoAcao(transmitir ? "transmitir" : "gravar");
    definirRetornoGravacao(null);
    try {
      const resposta = await buscaMaisRecenteRef.current(corpoDaGravacao({ notaId: nota.id, motivo: justificativa, aplicadas: aplicado.aplicadas, transmitir }));
      if (!resposta?.ok) {
        definirRetornoGravacao({ ok: false, texto: textoDaFalhaNaGravacao(resposta) });
        return;
      }
      const desfecho = resultadoDaGravacao(resposta, mensagemEmissao);
      definirRetornoGravacao(desfecho);
      definirJustificativa("");
      onConcluido?.(desfecho);
      if (resposta.emissao?.ok) {
        // some o editor: nada de "alterações a gravar" numa nota já transmitida
        setEdicoes({});
        setConcluida(true);
      } else {
        await carregarDadosDaNota(); // continua editável: mostra os dados já gravados
      }
    } catch {
      definirRetornoGravacao({ ok: false, texto: TEXTO_FALHA_DE_REDE });
    } finally {
      definirGravandoAcao("");
    }
  }

  const siglaDoModelo = Number(nota.modelo) === 55 ? "NF-e" : "NFC-e";
  const estadoDosCampos = { celulas: camposDaNota, edicoes, erros: aplicado.errosPorCaminho, alteradas, onMudar: registrarEdicao };
  const ajuda = concluida
    ? "Nota retransmitida. Feche para voltar à lista; o log fica em Detalhes e histórico."
    : "Altere os campos permitidos, grave e transmita de novo. Tudo fica registrado no log (usuário, data e motivo). Cinza = travado.";
  const { documento } = situacaoManutencao;

  return (
    <div
      data-testid="manutencao-fiscal"
      className="mt-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3"
    >
      <CabecalhoDaManutencao titulo={`Manutenção fiscal da ${siglaDoModelo} nº ${nota.numero}`} ajuda={ajuda} aoFechar={onFechar} />

      {situacaoManutencao.carregando && <p className="mt-2 text-[12px] text-[var(--pp-text-muted)]">Abrindo os dados da nota…</p>}
      {situacaoManutencao.erro && <p className={`mt-2 text-[12px] font-semibold ${CLASSE_COR_ERRO}`} data-testid="manutencao-erro">{situacaoManutencao.erro}</p>}

      {concluida && retornoGravacao && <ResultadoDaGravacao resultado={retornoGravacao} />}

      {situacaoManutencao.base && !concluida && (
        <>
          <div
            className="mt-2 flex flex-wrap items-center gap-2"
          >
            <EscolhaDeAba aba={abaAtiva} onEscolher={trocarAba} />
            {documento?.xMotivo && <span className="text-[11px] text-[var(--pp-text-muted)]">Último retorno: {documento.cStat ? `${documento.cStat} — ` : ""}{documento.xMotivo}</span>}
          </div>

          {abaAtiva === "campos" && <AbaDeCampos {...estadoDosCampos} />}
          {abaAtiva === "xml" && <AbaDoXml xml={xml} />}
          {abaAtiva === "log" && <AbaDoLog log={log} carregando={logCarregando} />}

          <RodapeDaManutencao
            aplicado={aplicado}
            temErro={possuiErros}
            motivo={justificativa}
            onMotivo={definirJustificativa}
            salvando={gravandoAcao}
            pode={podeGravar}
            resultado={retornoGravacao}
            temEdicoes={Object.keys(edicoes).length > 0}
            onGravar={gravarAlteracoes}
            onDescartar={() => setEdicoes({})}
          />
        </>
      )}
    </div>
  );
}
