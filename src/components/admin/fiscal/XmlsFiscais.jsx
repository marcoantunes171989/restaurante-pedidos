import { atalhoDePeriodo, baixarBytes, baixarLote, buscarXmls, intervaloDoPeriodo, montarZip, nomeDoZip, OPCOES_CANCELADAS, aplicarCanceladas } from "../../../lib/fiscal/xmlExportacao";
import { baixarXml, nomeArquivoXml } from "../../../lib/fiscal/xmlNota.js";
import { postarApiFiscal } from "../../../lib/fiscal/emissaoPdv.js";
import { enviarXmlPorEmail, compartilharXmlsPorWhatsApp } from "../../../lib/fiscal/xmlEnvio";
import FiltroPeriodo from "../../FiltroPeriodo.jsx";
import XmlDaNota from "./XmlDaNota.jsx";
import { useMemo, useState } from "react";
import { CAMPO_INPUT_CLS, CAMPO_SELECT_CLS, PrimeButton } from "../../Prime.jsx";
import { AcaoDaLinha, AcoesDaLinha, BarraDaLista, CLASSE_LINHA, CLASSE_LISTA, SemResultado, Situacao } from "../../Lista.jsx";

/*
 * Tela "XMLs fiscais": pesquisa os XMLs guardados (NFC-e e NF-e) por período, chave de acesso e qualquer
 * conteúdo das tags, seleciona várias notas e exporta em ZIP (um arquivo por nota, nome = chave de acesso).
 * Também envia os XMLs por e-mail ou pelo compartilhamento do aparelho (WhatsApp).
 */

const CLASSE_TEXTO_ERRO = "text-[var(--pp-danger)]";
const CLASSE_TEXTO_OK = "text-[var(--pp-success)]";

const FORMATO_DATA_HORA = { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" };

const formatarMoeda = (valor) => Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const formatarDataHora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", FORMATO_DATA_HORA) : "—");
const siglaDoModelo = (modelo) => (modelo === 55 ? "NF-e" : "NFC-e");

/** Uma nota da lista; com as tags abertas, o conteúdo do XML aparece logo abaixo. */
function LinhaDaNota({ nota, marcada, onMarcar, aberta, onVer, onBaixar, supabase }) {
  const nome = `${siglaDoModelo(nota.modelo)} ${nota.numero}`;
  return (
    <li data-testid="xmls-linha" data-nota={nota.id}>
      <div className={CLASSE_LINHA}>
        <label className="flex min-w-0 flex-[1_1_18rem] cursor-pointer items-center gap-3 max-sm:basis-full">
          <input type="checkbox" checked={marcada} onChange={onMarcar} aria-label={`Selecionar ${nome}`} className="h-5 w-5 shrink-0 accent-[#012E46]" />
          <span className="min-w-0">
            <span className="block text-sm font-medium text-[var(--pp-text)]">{nome}<span className="font-normal text-[var(--pp-text-muted)]"> · série {nota.serie} · {formatarDataHora(nota.quando)}{nota.ambiente === "homologacao" ? " · teste" : ""}</span></span>
            <span className="block break-all text-[13px] tabular-nums text-[var(--pp-text-muted)]">{nota.chave}</span>
          </span>
        </label>
        <div className="sm:w-28">{nota.status === "cancelado" ? <Situacao tom="erro">Cancelada</Situacao> : <Situacao tom="ok">Autorizada</Situacao>}</div>
        <span className="ml-auto text-sm font-semibold tabular-nums text-[#012E46] sm:w-24 sm:text-right">{formatarMoeda(nota.valorTotal)}</span>
        <AcoesDaLinha>
          <AcaoDaLinha onClick={onBaixar} aria-label={`Baixar ${nome}`}>Baixar</AcaoDaLinha>
          <AcaoDaLinha aria-expanded={aberta} onClick={onVer} aria-label={`${aberta ? "Ocultar tags" : "Ver tags"} de ${nome}`}>{aberta ? "Ocultar tags" : "Ver tags"}</AcaoDaLinha>
        </AcoesDaLinha>
      </div>
      {aberta && (
        <div className="px-4 pb-4">
          <XmlDaNota nota={{ id: nota.id, modelo: nota.modelo, numero: nota.numero }} buscar={(corpo) => postarApiFiscal(supabase, corpo)} onFechar={onVer} />
        </div>
      )}
    </li>
  );
}

function FormularioDeEmail({ quantidade, destinatario, onMudar, enviando, onEnviar, onCancelar }) {
  return (
    <form onSubmit={onEnviar} className="flex flex-wrap items-end gap-2" data-testid="xmls-email-form">
      <label className="block min-w-[220px] flex-1">
        <span className="text-[13px] font-semibold text-[var(--pp-text-muted)]">E-mail do destinatário</span>
        <input type="email" required value={destinatario} onChange={(e) => onMudar(e.target.value)} className={CAMPO_INPUT_CLS} data-testid="xmls-email-destinatario" placeholder="contador@exemplo.com.br" />
      </label>
      <PrimeButton type="submit" compacto carregando={enviando} data-testid="xmls-email-enviar">{enviando ? "Enviando…" : `Enviar ${quantidade} XML(s)`}</PrimeButton>
      <PrimeButton variante="ghost" compacto onClick={onCancelar} data-testid="xmls-email-cancelar">Cancelar</PrimeButton>
    </form>
  );
}

// Período da busca: começa no mês atual. "Datas" abre os campos com o intervalo que já valia.
function usePeriodoDaBusca() {
  const periodoInicial = atalhoDePeriodo("mes");
  const [de, setDe] = useState(periodoInicial.de);
  const [ate, setAte] = useState(periodoInicial.ate);
  const [periodo, setPeriodo] = useState("mes");

  function escolherAtalhoDePeriodo(id) {
    setPeriodo(id);
    if (id === "periodo") return;
    const intervalo = atalhoDePeriodo(id);
    setDe(intervalo.de);
    setAte(intervalo.ate);
  }

  return { de, setDe, ate, setAte, periodo, escolherAtalhoDePeriodo };
}

// Envio das notas marcadas por e-mail (formulário aberto no próprio painel) e
// pelo compartilhamento do aparelho (WhatsApp). O resultado vai para `definirAviso`.
function useEnvioDosXmls({ supabase, selecionadas, definirAviso }) {
  const [formEmail, setFormEmail] = useState(false);
  const [destinatario, setDestinatario] = useState("");
  const [enviandoEmail, setEnviandoEmail] = useState(false);
  const [enviandoWhats, setEnviandoWhats] = useState(false);

  async function enviarEmail(ev) {
    ev?.preventDefault();
    if (!selecionadas.length || enviandoEmail) return;
    setEnviandoEmail(true);
    definirAviso(null);
    try {
      const resposta = await enviarXmlPorEmail(supabase, { ids: selecionadas.map((n) => n.id), destinatario });
      if (!resposta?.ok) throw new Error(resposta?.erro || "Não foi possível enviar.");
      definirAviso({ ok: true, texto: `${resposta.enviados ?? selecionadas.length} XML(s) enviado(s) por e-mail para ${destinatario}.` });
      setFormEmail(false);
      setDestinatario("");
    } catch (err) {
      definirAviso({ ok: false, texto: err.message || "Não foi possível enviar." });
    } finally {
      setEnviandoEmail(false);
    }
  }

  async function enviarWhatsApp(notas) {
    if (!notas.length || enviandoWhats) return;
    setEnviandoWhats(true);
    definirAviso(null);
    try {
      const xmls = await baixarLote(supabase, notas.map((n) => n.id));
      const resposta = await compartilharXmlsPorWhatsApp(xmls);
      if (resposta.ok) definirAviso({ ok: true, texto: "Compartilhamento aberto — escolha o WhatsApp na lista do aparelho." });
      else if (resposta.code !== "CANCELADO") definirAviso({ ok: false, texto: resposta.erro || "Não foi possível compartilhar." });
    } catch (err) {
      definirAviso({ ok: false, texto: err.message || "Não foi possível preparar o envio." });
    } finally {
      setEnviandoWhats(false);
    }
  }

  function fecharFormularioDeEmail() {
    setFormEmail(false);
    setDestinatario("");
  }

  return { formEmail, setFormEmail, destinatario, setDestinatario, enviandoEmail, enviandoWhats, enviarEmail, enviarWhatsApp, fecharFormularioDeEmail };
}

// Notas marcadas na tabela: alternar uma, alternar todas as visíveis e a lista das selecionadas.
function useMarcacaoDeNotas(visiveis) {
  const [marcadas, setMarcadas] = useState(() => new Set([]));
  const todasMarcadas = visiveis.length > 0 && visiveis.every((n) => marcadas.has(n.id));
  const selecionadas = useMemo(() => visiveis.filter((n) => marcadas.has(n.id)), [visiveis, marcadas]);

  const limpar = () => setMarcadas(new Set());
  const alternarNota = (id) => setMarcadas((atual) => {
    const proximas = new Set(atual);
    if (proximas.has(id)) proximas.delete(id); else proximas.add(id);
    return proximas;
  });
  const alternarTodas = () => setMarcadas(todasMarcadas ? new Set() : new Set(visiveis.map((n) => n.id)));

  return { marcadas, todasMarcadas, selecionadas, limpar, alternarNota, alternarTodas };
}

// Downloads: ZIP com várias notas (com progresso) e o XML avulso de uma nota.
function useDownloadsDosXmls({ supabase, de, ate, incluirEventos, definirAviso }) {
  const [exportando, setExportando] = useState(() => null);

  async function exportar(notas) {
    if (notas.length === 0) return;
    setExportando({ feito: 0, total: notas.length });
    definirAviso(null);
    try {
      const ids = notas.map((n) => n.id);
      const aoProgredir = (feito, total) => setExportando({ feito, total });
      const xmls = await baixarLote(supabase, ids, { onProgresso: aoProgredir });
      const nomeDoArquivo = nomeDoZip({ de, ate, quantidade: xmls.length });
      baixarBytes(montarZip(xmls, { incluirEventos }), nomeDoArquivo);
      definirAviso({ ok: true, texto: `${xmls.length} XML(s) exportado(s): ${nomeDoArquivo}` });
    } catch (err) {
      definirAviso({ ok: false, texto: err.message || "Não foi possível exportar." });
    } finally {
      setExportando(null);
    }
  }

  async function baixarUm(nota) {
    definirAviso(null);
    try {
      const [xml] = await baixarLote(supabase, [nota.id]);
      if (!xml) throw new Error("XML não encontrado.");
      const nomeDoArquivo = nomeArquivoXml(xml);
      baixarXml(xml.xml, nomeDoArquivo);
      definirAviso({ ok: true, texto: `XML baixado: ${nomeDoArquivo}` });
    } catch (err) {
      definirAviso({ ok: false, texto: err.message || "Não foi possível baixar." });
    }
  }

  return { exportando, exportar, baixarUm };
}

// Linha de resumo acima da tabela: total, canceladas fora da lista, truncamento e seleção.
function descreverContagemDeNotas({ total, ocultas, truncadas, mostradas, selecionadas }) {
  const partes = [`${total} nota(s) encontrada(s)`];
  if (ocultas > 0) partes.push(` · ${ocultas} cancelada(s) fora da lista`);
  if (truncadas) partes.push(` · mostrando as ${mostradas} mais recentes: refine o período ou a busca`);
  if (selecionadas) partes.push(` · ${selecionadas} selecionada(s)`);
  return partes.join("");
}

/** Sem nada marcado, a ação é exportar tudo; com notas marcadas, valem as ações da seleção. */
function BarraDeAcoes({ contagem, todasMarcadas, onAlternarTodas, canceladas, onCanceladas, quantidadeSelecionada, exportando, totalVisivel, enviandoWhats, onExportarSelecionadas, onExportarTodas, onAlternarEmail, onWhatsApp }) {
  const andamento = exportando ? `Exportando ${exportando.feito}/${exportando.total}…` : null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-[1_1_14rem] text-sm text-[var(--pp-text)]" data-testid="xmls-contagem">{contagem}</p>
        <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-[13px] text-[var(--pp-text-muted)]">Notas canceladas
          <select value={canceladas} onChange={(e) => onCanceladas(e.target.value)} data-testid="xmls-canceladas" className={`${CAMPO_SELECT_CLS} !w-auto min-w-0 max-w-full`}>
            {OPCOES_CANCELADAS.map((opcao) => <option key={opcao.id} value={opcao.id}>{opcao.rotulo}</option>)}
          </select>
        </label>
      </div>
      {totalVisivel > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="mr-2 inline-flex min-h-11 cursor-pointer items-center gap-3 pl-4 text-sm font-semibold text-[#012E46]">
            <input type="checkbox" checked={todasMarcadas} onChange={onAlternarTodas} data-testid="xmls-todas" className="h-5 w-5 accent-[#012E46]" />Selecionar todas
          </label>
          {quantidadeSelecionada > 0 && (
            <>
              <PrimeButton disabled={!!exportando} onClick={onExportarSelecionadas} data-testid="xmls-exportar-sel">{andamento || `Exportar selecionadas (${quantidadeSelecionada})`}</PrimeButton>
              <PrimeButton variante="ghost" onClick={onAlternarEmail} data-testid="xmls-email-abrir">Enviar por e-mail ({quantidadeSelecionada})</PrimeButton>
              <PrimeButton variante="ghost" carregando={enviandoWhats} onClick={onWhatsApp} data-testid="xmls-whatsapp">{enviandoWhats ? "Preparando…" : `Enviar por WhatsApp (${quantidadeSelecionada})`}</PrimeButton>
            </>
          )}
          <PrimeButton variante="ghost" className="sm:ml-auto" disabled={!!exportando} onClick={onExportarTodas} data-testid="xmls-exportar-todas">{(!quantidadeSelecionada && andamento) || `Exportar todas (${totalVisivel})`}</PrimeButton>
        </div>
      )}
    </div>
  );
}

export default function XmlsFiscais({ lojaInfo, supabase }) {
  const lojaId = lojaInfo ? (lojaInfo.id ?? null) : null;
  const { de, setDe, ate, setAte, periodo, escolherAtalhoDePeriodo } = usePeriodoDaBusca();
  const [modeloFiltro, setModeloFiltro] = useState("");
  const [termoBusca, setTermoBusca] = useState("");
  const [resultadoBusca, setResultadoBusca] = useState({ buscou: false, carregando: false, erro: "", notas: [], total: 0, truncado: false });
  const [canceladas, setCanceladas] = useState("com_evento"); // com_evento | sem_evento | nao | so
  const [mensagemAviso, setMensagemAviso] = useState(null);
  const [idEmVisualizacao, setIdEmVisualizacao] = useState(null);

  async function pesquisar(ev) {
    ev?.preventDefault();
    setResultadoBusca((s) => ({ ...s, carregando: true, erro: "" }));
    setMensagemAviso(null);
    limpar();
    setIdEmVisualizacao(null);
    try {
      const intervalo = intervaloDoPeriodo(de, ate);
      const resposta = await buscarXmls(supabase, { lojaId, de: intervalo.de, ate: intervalo.ate, modelo: modeloFiltro, termo: termoBusca });
      setResultadoBusca({ buscou: true, carregando: false, erro: "", ...resposta });
    } catch (err) {
      setResultadoBusca((s) => ({ ...s, buscou: true, carregando: false, erro: err.message, notas: [] }));
    }
  }

  const filtradas = aplicarCanceladas(resultadoBusca.notas, canceladas);
  const visiveis = useMemo(() => aplicarCanceladas(resultadoBusca.notas, canceladas).notas, [resultadoBusca.notas, canceladas]);
  const incluirEventos = filtradas.incluirEventos;
  const { marcadas, todasMarcadas, selecionadas, limpar, alternarNota, alternarTodas } = useMarcacaoDeNotas(visiveis);
  const { exportando, exportar, baixarUm } = useDownloadsDosXmls({ supabase, de, ate, incluirEventos, definirAviso: setMensagemAviso });
  const ocultas = resultadoBusca.notas.length - visiveis.length;

  const {
    formEmail, setFormEmail, destinatario, setDestinatario, enviandoEmail, enviandoWhats,
    enviarEmail, enviarWhatsApp, fecharFormularioDeEmail,
  } = useEnvioDosXmls({ supabase, selecionadas, definirAviso: setMensagemAviso });

  const alternarTagsDaNota = (id) => setIdEmVisualizacao((aberto) => (aberto === id ? null : id));

  if (lojaId == null) {
    return <p className="text-[13px] text-[var(--pp-text-muted)]">Selecione uma empresa.</p>;
  }

  const quantidadeSelecionada = selecionadas.length;
  const totalMostrado = resultadoBusca.truncado && ocultas === 0 ? resultadoBusca.total : visiveis.length;
  const mensagemDeVazio = resultadoBusca.notas.length > 0
    ? "Nenhuma nota com essa opção de canceladas. Troque o filtro \"Notas canceladas\"."
    : "Nenhum XML encontrado para esse período e essa busca.";

  return (
    <section aria-label="XMLs fiscais" data-testid="xmls-fiscais" className="space-y-4">
      <form onSubmit={pesquisar} className="space-y-3" data-testid="xmls-form">
        <BarraDaLista>
          <input type="search" value={termoBusca} onChange={(e) => setTermoBusca(e.target.value)} aria-label="Pesquisar por chave de acesso ou conteúdo do XML" data-testid="xmls-busca"
            placeholder="Chave de acesso, produto ou cliente" className={`${CAMPO_INPUT_CLS} min-h-11 !w-auto min-w-0 flex-[1_1_260px]`} />
          <select value={modeloFiltro} onChange={(e) => setModeloFiltro(e.target.value)} aria-label="Tipo de nota" className={`${CAMPO_SELECT_CLS} min-h-11 !w-auto`} data-testid="xmls-modelo">
            <option value="">NFC-e e NF-e</option>
            <option value="65">Só NFC-e</option>
            <option value="55">Só NF-e</option>
          </select>
          <PrimeButton type="submit" carregando={!!resultadoBusca.carregando} data-testid="xmls-pesquisar">{resultadoBusca.carregando ? "Pesquisando…" : "Pesquisar"}</PrimeButton>
        </BarraDaLista>
        <FiltroPeriodo valor={periodo} onMudar={escolherAtalhoDePeriodo} ini={de} fim={ate} onIni={setDe} onFim={setAte} className="w-fit max-w-full" />
        <details className="text-[13px] text-[var(--pp-text-muted)]">
          <summary className="w-fit cursor-pointer py-1 font-semibold text-[#012E46]">Como buscar em um campo do XML</summary>
          <p className="mt-1">Escreva <b>campo=valor</b>, por exemplo <code>NCM=21069090</code> ou <code>xNome=maria</code>. Com várias palavras, todas precisam aparecer na nota. Acentos fazem diferença; maiúsculas, não.</p>
        </details>
      </form>

      {resultadoBusca.erro && <p role="alert" className={`text-sm font-semibold ${CLASSE_TEXTO_ERRO}`} data-testid="xmls-erro">{resultadoBusca.erro}</p>}
      {mensagemAviso && <p role="status" data-testid="xmls-aviso" className={`text-sm font-semibold ${mensagemAviso.ok ? CLASSE_TEXTO_OK : CLASSE_TEXTO_ERRO}`}>{mensagemAviso.texto}</p>}

      {resultadoBusca.buscou && !resultadoBusca.erro && (
        <>
          <BarraDeAcoes
            contagem={descreverContagemDeNotas({ total: totalMostrado, ocultas, truncadas: resultadoBusca.truncado, mostradas: resultadoBusca.notas.length, selecionadas: quantidadeSelecionada })}
            todasMarcadas={todasMarcadas}
            onAlternarTodas={alternarTodas}
            canceladas={canceladas}
            onCanceladas={setCanceladas}
            quantidadeSelecionada={quantidadeSelecionada}
            exportando={exportando}
            totalVisivel={visiveis.length}
            enviandoWhats={enviandoWhats}
            onExportarSelecionadas={() => exportar(selecionadas)}
            onExportarTodas={() => exportar(visiveis)}
            onAlternarEmail={() => setFormEmail((aberto) => !aberto)}
            onWhatsApp={() => enviarWhatsApp(selecionadas)}
          />

          {formEmail && quantidadeSelecionada > 0 && (
            <FormularioDeEmail quantidade={quantidadeSelecionada} destinatario={destinatario} onMudar={setDestinatario}
              enviando={enviandoEmail} onEnviar={enviarEmail} onCancelar={fecharFormularioDeEmail} />
          )}

          {visiveis.length === 0 ? (
            <div className={CLASSE_LISTA} data-testid="xmls-vazio"><SemResultado>{mensagemDeVazio}</SemResultado></div>
          ) : (
            <ul className={CLASSE_LISTA} data-testid="xmls-tabela">
              {visiveis.map((nota) => (
                <LinhaDaNota key={nota.id} nota={nota} marcada={marcadas.has(nota.id)} onMarcar={() => alternarNota(nota.id)}
                  aberta={idEmVisualizacao === nota.id} onVer={() => alternarTagsDaNota(nota.id)} onBaixar={() => baixarUm(nota)} supabase={supabase} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
