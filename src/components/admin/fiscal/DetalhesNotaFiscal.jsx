import { useEffect, useMemo, useState } from "react";
import { postarApiFiscal } from "../../../lib/fiscal/emissaoPdv";
import { agruparTentativas, categoriaDoEvento, resumoDasTentativas } from "../../../lib/fiscal/historicoTentativas";
import { buscarHistoricoDocumento, conferirNotaSefaz, explicarNota, textoDiagnostico } from "../../../lib/fiscal/notasFiscais";
import { buscarXmlDaNota, consumidorDoXml } from "../../../lib/fiscal/xmlNota";
import {
  camposDaNota,
  CLASSE_ACAO_DISCRETA,
  CLASSE_COR_FALHA,
  CLASSE_COR_SUCESSO,
  CLASSE_TITULO_MINUSCULO,
  copiarTexto,
  ordemDecrescente,
  SITUACOES_EMITIDAS,
} from "./detalhes/apoioDetalhes";
import { ConteudoDoHistorico } from "./detalhes/ConteudoDoHistorico";
import { AcoesDestaTela, BaixaDoNumero, ExplicacaoDoStatus, ValidacaoNaSefaz } from "./detalhes/PecasDaAbaDetalhes";
import { CarregandoTexto } from "../../Estados.jsx";

/*
 * Painel "Detalhes e histórico" de uma nota, em duas abas:
 *  - Detalhes: o que aconteceu (explicação e próximo passo), os dados da nota e as ações feitas nesta tela.
 *  - Histórico: agrupado POR TENTATIVA DE ENVIO. Cada cartão traz o que foi preparado antes, o resultado
 *    da SEFAZ, a causa provável, o que fazer e (para o técnico) os campos técnicos de cada evento.
 */

// Histórico da nota (recarrega quando a situação muda ou depois de uma conferência).
function useHistoricoDaNota(supabase, nota, versao) {
  const [hist, setHist] = useState({ carregando: true, linhas: [], erro: "", pendente: false });
  useEffect(() => {
    let vivo = true;
    buscarHistoricoDocumento(supabase, nota.id)
      .then((linhas) => { if (vivo) setHist({ carregando: false, linhas, erro: "", pendente: false }); })
      .catch((e) => { if (vivo) setHist({ carregando: false, linhas: [], erro: e.message, pendente: e.code === "MIGRACAO_PENDENTE" }); });
    return () => { vivo = false; };
  }, [supabase, nota.id, nota.status, nota.cStat, versao]);
  return hist;
}

// Documento do consumidor, lido do XML (só existe XML para nota autorizada ou cancelada).
// undefined = carregando ou indisponível, null = nota sem CPF/CNPJ.
function useConsumidorDoXml(supabase, nota) {
  const [consumidor, setConsumidor] = useState(undefined);
  useEffect(() => {
    let vivo = true;
    if (!SITUACOES_EMITIDAS.includes(nota.status)) return undefined;
    buscarXmlDaNota({ documentoId: nota.id, buscar: (corpo) => postarApiFiscal(supabase, corpo) })
      .then((r) => { if (vivo) setConsumidor(r.ok ? consumidorDoXml(r.xml) : undefined); })
      .catch(() => { if (vivo) setConsumidor(undefined); });
    return () => { vivo = false; };
  }, [supabase, nota.id, nota.status]);
  return consumidor;
}

function AbaDoPainel({ id, rotulo, ativa, onEscolher }) {
  return (
    <button type="button" role="tab" aria-selected={ativa} data-testid={`aba-${id}`} onClick={() => onEscolher(id)}
      className={`px-3 py-1.5 text-[12px] font-semibold ${ativa ? "bg-[#012E46] text-white" : "bg-white text-[var(--pp-text-body)]"}`}>{rotulo}</button>
  );
}

function MensagemDoHistorico({ hist, vazio }) {
  if (hist.carregando) return <CarregandoTexto rotulo="Carregando o histórico…" />;
  if (hist.erro) {
    const corDoErro = hist.pendente ? "text-[var(--pp-laranja)]" : CLASSE_COR_FALHA;
    const complemento = hist.pendente ? " Peça para rodar o script no banco. Enquanto isso, a aba Detalhes já mostra a situação e o motivo atuais." : "";
    return (
      <p className={`text-[12px] ${corDoErro}`} data-testid="historico-erro">
        {hist.erro}{complemento}
      </p>
    );
  }
  return vazio ? <p className="text-[12px] text-[var(--pp-text-muted)]">Nenhum evento registrado ainda.</p> : null;
}

export default function DetalhesNotaFiscal({ nota, supabase, tentativas = [], onFechar }) {
  const [abaSelecionada, selecionarAba] = useState("detalhes");
  const [filtroDoHistorico, definirFiltroDoHistorico] = useState("tudo");
  const [copiado, setCopiado] = useState("");
  const [versao, setVersao] = useState(0); // sobe depois de uma conferência: recarrega o histórico
  const [conferencia, setConferencia] = useState({ ocupado: false, ok: null, texto: "" });
  const hist = useHistoricoDaNota(supabase, nota, versao);
  const consumidor = useConsumidorDoXml(supabase, nota);
  const explicacao = explicarNota(nota);

  const eventosBrutos = useMemo(() => hist.linhas.map((l) => l.bruto).filter(Boolean), [hist.linhas]);
  const indiceDeLinhas = useMemo(() => new Map(hist.linhas.map((l) => [l.id, l])), [hist.linhas]);
  const tentativasAgrupadas = useMemo(() => agruparTentativas(eventosBrutos), [eventosBrutos]);
  const sumarioDasTentativas = useMemo(() => resumoDasTentativas(tentativasAgrupadas), [tentativasAgrupadas]);
  const manutencoes = useMemo(() => eventosBrutos.filter((e) => categoriaDoEvento(e) === "manutencao").sort(ordemDecrescente), [eventosBrutos]);
  const sistema = useMemo(() => eventosBrutos.filter((e) => categoriaDoEvento(e) === "sistema" && e.tipo !== "MANUTENCAO_FISCAL").sort(ordemDecrescente), [eventosBrutos]);

  // Controle fiscal: a última conferência na base nacional e, se o número foi inutilizado / não usado, como e quando.
  const ultimoDoTipo = (tipos) => eventosBrutos.filter((e) => tipos.includes(e.tipo)).sort(ordemDecrescente)[0] || null;
  const ultimaConferencia = ultimoDoTipo(["CONFERIDA_SEFAZ"]);
  const baixaDoNumero = ultimoDoTipo(["INUTILIZADO", "NUMERO_NAO_USADO"]);
  const emitida = SITUACOES_EMITIDAS.includes(nota.status) && !!nota.chave;

  async function conferirNaSefaz() {
    setConferencia({ ocupado: true, ok: null, texto: "" });
    try {
      const r = await conferirNotaSefaz(supabase, nota.id);
      const protocolo = r.protocolo ? `, protocolo ${r.protocolo}` : "";
      const texto = r.conforme
        ? `Conforme: a SEFAZ confirma a nota (código ${r.cStat}${protocolo}).`
        : `DIVERGENTE: ${(r.divergencias || []).join(" ")}`;
      setConferencia({ ocupado: false, ok: r.conforme, texto });
      setVersao((v) => v + 1);
    } catch (e) {
      setConferencia({ ocupado: false, ok: false, texto: e.message });
    }
  }

  async function copiarDiagnostico() {
    const copiou = await copiarTexto(textoDiagnostico(nota, hist.linhas, tentativas));
    setCopiado(copiou ? "Diagnóstico copiado. Cole na conversa com o suporte." : "Não foi possível copiar: selecione e copie o texto manualmente.");
  }

  const sufixoDeEnvios = sumarioDasTentativas.envios ? ` (${sumarioDasTentativas.envios} envio${sumarioDasTentativas.envios > 1 ? "s" : ""})` : "";
  const historicoPronto = !hist.carregando && !hist.erro;
  const naAbaDetalhes = abaSelecionada === "detalhes";
  const naAbaHistorico = abaSelecionada === "historico";

  return (
    <div className="mt-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3" data-testid="detalhes-nota">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-[var(--pp-text)]">Detalhes e histórico</p>
        <div className="flex gap-2">
          <button type="button" className={CLASSE_ACAO_DISCRETA} onClick={copiarDiagnostico}>Copiar diagnóstico</button>
          <button type="button" className={CLASSE_ACAO_DISCRETA} onClick={onFechar}>Fechar</button>
        </div>
      </div>
      {copiado && <p role="status" className={`mt-1 text-[12px] font-semibold ${CLASSE_COR_SUCESSO}`}>{copiado}</p>}

      <div aria-label="Detalhes e histórico" className="mt-2 inline-flex overflow-hidden rounded-xl border border-[var(--pp-border)]" role="tablist">
        <AbaDoPainel id="detalhes" rotulo="Detalhes" ativa={abaSelecionada === "detalhes"} onEscolher={selecionarAba} />
        <AbaDoPainel id="historico" rotulo={`Histórico${sufixoDeEnvios}`} ativa={abaSelecionada === "historico"} onEscolher={selecionarAba} />
      </div>

      {naAbaDetalhes && (
        <div data-testid="painel-detalhes">
          {explicacao && <ExplicacaoDoStatus explicacao={explicacao} />}
          <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {camposDaNota(nota, consumidor).map(([nome, valor]) => (
              <div key={nome} className="min-w-0">
                <dt className={CLASSE_TITULO_MINUSCULO}>{nome}</dt>
                <dd className="break-words text-[12px] text-[var(--pp-text)]">{valor}</dd>
              </div>
            ))}
          </dl>
          {emitida && <ValidacaoNaSefaz ultimaConferencia={ultimaConferencia} conferencia={conferencia} onConferir={conferirNaSefaz} />}
          {nota.status === "descartado" && <BaixaDoNumero nota={nota} baixa={baixaDoNumero} />}
          {tentativas.length > 0 && <AcoesDestaTela tentativas={tentativas} />}
        </div>
      )}

      {naAbaHistorico && (
        <div className="mt-2" data-testid="painel-historico">
          <MensagemDoHistorico hist={hist} vazio={historicoPronto && eventosBrutos.length === 0} />
          {historicoPronto && eventosBrutos.length > 0 && (
            <ConteudoDoHistorico filtro={filtroDoHistorico} onEscolherFiltro={definirFiltroDoHistorico} grupo={tentativasAgrupadas} resumo={sumarioDasTentativas} manutencoes={manutencoes} sistema={sistema} linhasPorId={indiceDeLinhas} />
          )}
        </div>
      )}
    </div>
  );
}
