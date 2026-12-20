import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { aplicarAlteracoes, celulasDaNota } from "../../../lib/fiscal/manutencaoCampos.js";
import { montarXmlNFe } from "../../../lib/fiscal/nfeXml.js";
import { buscarHistoricoDocumento } from "../../../lib/fiscal/notasFiscais";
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
function previaDoXml(aba, dados) {
  if (aba !== "xml" || !dados) return { texto: "", erro: "" };
  try {
    return { texto: xmlIndentado(montarXmlNFe(dados).xml), erro: "" };
  } catch (e) {
    return { texto: "", erro: e.message };
  }
}

// Corpo do pedido de gravação: só o que de fato mudou, com o motivo já sem espaços nas pontas.
function corpoDaGravacao({ notaId, motivo, aplicadas, transmitir }) {
  return {
    acao: "manutencao_salvar",
    documentoId: notaId,
    motivo: motivo.trim(),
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
function useLogDaManutencao({ aba, supabase, notaId, chave }) {
  const [log, setLog] = useState({ chave: "", linhas: [], erro: "" });

  useEffect(() => {
    if (aba !== "log" || !supabase) return undefined;
    let vivo = true;
    buscarHistoricoDocumento(supabase, notaId)
      .then((linhas) => { if (vivo) setLog({ chave, linhas: linhas.filter((l) => l.titulo === TITULO_DO_EVENTO_NO_LOG), erro: "" }); })
      .catch((e) => { if (vivo) setLog({ chave, linhas: [], erro: e.message }); });
    return () => { vivo = false; };
  }, [aba, supabase, notaId, chave]);

  return { log, carregando: aba === "log" && log.chave !== chave };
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

export default function ManutencaoFiscal({ nota, buscar, supabase, mensagemEmissao, onConcluido, onFechar }) {
  const [estado, setEstado] = useState({ carregando: true, erro: "", base: null, documento: null });
  const [edicoes, setEdicoes] = useState({});
  const [motivo, setMotivo] = useState("");
  const [aba, setAba] = useState("campos");
  const [salvando, setSalvando] = useState("");
  const [resultado, setResultado] = useState(null);
  const [concluida, setConcluida] = useState(false); // retransmissão deu certo: não há mais o que editar
  const chaveDoLog = `${nota.id}|${resultado?.texto || ""}`;

  // A função de busca vem do pai e pode mudar a cada render: guardamos a mais recente numa ref.
  const buscarRef = useRef(buscar);
  useEffect(() => { buscarRef.current = buscar; });

  const abrir = useCallback(async () => {
    try {
      const resposta = await buscarRef.current({ acao: "manutencao_abrir", documentoId: nota.id });
      if (!resposta?.ok) {
        setEstado({ ...estadoAoFalharAbertura(), erro: resposta?.erro || TEXTO_FALHA_AO_ABRIR });
        return;
      }
      setEstado({ carregando: false, erro: "", base: resposta.dados, documento: resposta.documento });
      setEdicoes({});
    } catch {
      setEstado(estadoAoFalharAbertura());
    }
  }, [nota.id]);
  useEffect(() => { abrir(); }, [abrir]);

  const alteracoes = useMemo(() => Object.entries(edicoes).map(([caminho, valor]) => ({ caminho, valor })), [edicoes]);
  const aplicado = useMemo(
    () => (estado.base ? aplicarAlteracoes(estado.base, alteracoes) : SEM_ALTERACOES),
    [estado.base, alteracoes],
  );
  const celulas = useMemo(() => (estado.base ? celulasDaNota(estado.base) : []), [estado.base]);
  const alteradas = useMemo(() => new Set(aplicado.aplicadas.map((a) => a.caminho)), [aplicado.aplicadas]);

  // O XML só é montado quando a aba dele está aberta.
  const xml = useMemo(() => previaDoXml(aba, aplicado.dados), [aba, aplicado.dados]);
  const { log, carregando: logCarregando } = useLogDaManutencao({ aba, supabase, notaId: nota.id, chave: chaveDoLog });

  // Voltar ao valor original remove a edição daquele campo.
  const registrarEdicao = (caminho, valor) => setEdicoes((anteriores) => {
    const original = String(celulas.find((c) => c.caminho === caminho)?.valor ?? "");
    const proximas = { ...anteriores };
    if (valor === original) delete proximas[caminho]; else proximas[caminho] = valor;
    return proximas;
  });

  const temErro = aplicado.erros.length > 0;
  const motivoValido = motivo.trim().length >= TAMANHO_MINIMO_DO_MOTIVO;
  const podeGravar = !salvando && aplicado.aplicadas.length > 0 && !temErro && motivoValido;

  async function gravar(transmitir) {
    setSalvando(transmitir ? "transmitir" : "gravar");
    setResultado(null);
    try {
      const resposta = await buscarRef.current(corpoDaGravacao({ notaId: nota.id, motivo, aplicadas: aplicado.aplicadas, transmitir }));
      if (!resposta?.ok) {
        setResultado({ ok: false, texto: textoDaFalhaNaGravacao(resposta) });
        return;
      }
      const desfecho = resultadoDaGravacao(resposta, mensagemEmissao);
      setResultado(desfecho);
      setMotivo("");
      onConcluido?.(desfecho);
      if (resposta.emissao?.ok) {
        // some o editor: nada de "alterações a gravar" numa nota já transmitida
        setEdicoes({});
        setConcluida(true);
      } else {
        await abrir(); // continua editável: mostra os dados já gravados
      }
    } catch {
      setResultado({ ok: false, texto: TEXTO_FALHA_DE_REDE });
    } finally {
      setSalvando("");
    }
  }

  const sigla = Number(nota.modelo) === 55 ? "NF-e" : "NFC-e";
  const estadoDosCampos = { celulas, edicoes, erros: aplicado.errosPorCaminho, alteradas, onMudar: registrarEdicao };
  const ajuda = concluida
    ? "Nota retransmitida. Feche para voltar à lista; o log fica em Detalhes e histórico."
    : "Altere os campos permitidos, grave e transmita de novo. Tudo fica registrado no log (usuário, data e motivo). Cinza = travado.";
  const { documento } = estado;

  return (
    <div className="mt-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3" data-testid="manutencao-fiscal">
      <CabecalhoDaManutencao titulo={`Manutenção fiscal da ${sigla} nº ${nota.numero}`} ajuda={ajuda} aoFechar={onFechar} />

      {estado.carregando && <p className="mt-2 text-[12px] text-[var(--pp-text-muted)]">Abrindo os dados da nota…</p>}
      {estado.erro && <p className={`mt-2 text-[12px] font-semibold ${CLASSE_COR_ERRO}`} data-testid="manutencao-erro">{estado.erro}</p>}

      {concluida && resultado && <ResultadoDaGravacao resultado={resultado} />}

      {estado.base && !concluida && (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <EscolhaDeAba aba={aba} onEscolher={setAba} />
            {documento?.xMotivo && <span className="text-[11px] text-[var(--pp-text-muted)]">Último retorno: {documento.cStat ? `${documento.cStat} — ` : ""}{documento.xMotivo}</span>}
          </div>

          {aba === "campos" && <AbaDeCampos {...estadoDosCampos} />}
          {aba === "xml" && <AbaDoXml xml={xml} />}
          {aba === "log" && <AbaDoLog log={log} carregando={logCarregando} />}

          <RodapeDaManutencao
            aplicado={aplicado}
            temErro={temErro}
            motivo={motivo}
            onMotivo={setMotivo}
            salvando={salvando}
            pode={podeGravar}
            resultado={resultado}
            temEdicoes={Object.keys(edicoes).length > 0}
            onGravar={gravar}
            onDescartar={() => setEdicoes({})}
          />
        </>
      )}
    </div>
  );
}
