import { atalhoDePeriodo, baixarBytes, baixarLote, buscarXmls, intervaloDoPeriodo, montarZip, nomeDoZip, OPCOES_CANCELADAS, aplicarCanceladas } from "../../../lib/fiscal/xmlExportacao";
import { baixarXml, nomeArquivoXml } from "../../../lib/fiscal/xmlNota.js";
import { postarApiFiscal } from "../../../lib/fiscal/emissaoPdv.js";
import { enviarXmlPorEmail, compartilharXmlsPorWhatsApp } from "../../../lib/fiscal/xmlEnvio";
import FiltroPeriodo from "../../FiltroPeriodo.jsx";
import XmlDaNota from "./XmlDaNota.jsx";
import { useMemo, useState } from "react";

/*
 * Tela "XMLs fiscais": pesquisa os XMLs guardados (NFC-e e NF-e) por período, chave de acesso e qualquer
 * conteúdo das tags, seleciona várias notas e exporta em ZIP (um arquivo por nota, nome = chave de acesso).
 * Também envia os XMLs por e-mail ou pelo compartilhamento do aparelho (WhatsApp).
 */

const ESTILO_BASE_BOTAO = "inline-flex min-h-9 items-center justify-center rounded-xl px-3 py-1.5 text-[12px] font-semibold transition";
const CLASSE_BOTAO_PRINCIPAL = `${ESTILO_BASE_BOTAO} bg-[#012E46] text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45`;
const CLASSE_BOTAO_LEVE = `${ESTILO_BASE_BOTAO} border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:border-[#012E46] disabled:opacity-45`;
const CLASSE_CAMPO = "min-h-9 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] text-[var(--pp-text)] outline-none focus:border-[#012E46]";
const CLASSE_ROTULO_PEQUENO = "text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
const CLASSE_CABECALHO = "px-2 py-1.5 font-semibold";
const CLASSE_TEXTO_ERRO = "text-[#C81E4A]";
const CLASSE_TEXTO_OK = "text-[#1F7A3D]";

const FORMATO_DATA_HORA = { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" };

const formatarMoeda = (valor) => Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const formatarDataHora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", FORMATO_DATA_HORA) : "—");
const siglaDoModelo = (modelo) => (modelo === 55 ? "NF-e" : "NFC-e");

/** Campo de texto/data/seleção com o rótulo pequeno em cima. */
function CampoComRotulo({ rotulo, children }) {
  return (
    <label className="block">
      <span className={CLASSE_ROTULO_PEQUENO}>{rotulo}</span>
      {children}
    </label>
  );
}

function SeloDaSituacao({ nota }) {
  return (
    <>
      {nota.status === "cancelado"
        ? <span className={`rounded bg-[#FDECEF] px-1.5 py-0.5 font-semibold ${CLASSE_TEXTO_ERRO}`}>Cancelada</span>
        : <span className={`rounded bg-[#E8F5EC] px-1.5 py-0.5 font-semibold ${CLASSE_TEXTO_OK}`}>Autorizada</span>}
      {nota.ambiente === "homologacao" ? <span className="ml-1 text-[11px] text-[var(--pp-text-muted)]">teste</span> : null}
    </>
  );
}

/** Linha da tabela de notas; quando aberta, traz logo abaixo o painel com as tags do XML. */
function LinhaDaNota({ nota, marcada, onMarcar, aberta, onVer, onBaixar, supabase }) {
  const sigla = siglaDoModelo(nota.modelo);
  return (
    <>
      <tr className="border-t border-[var(--pp-border)] align-top" data-testid="xmls-linha" data-nota={nota.id}>
        <td className="px-2 py-1.5"><input type="checkbox" checked={marcada} onChange={onMarcar} aria-label={`Selecionar ${sigla} ${nota.numero}`} /></td>
        <td className="whitespace-nowrap px-2 py-1.5">{formatarDataHora(nota.quando)}</td>
        <td className="whitespace-nowrap px-2 py-1.5 font-semibold text-[var(--pp-text)]">{sigla} {nota.numero}/{nota.serie}</td>
        <td className="break-all px-2 py-1.5 font-mono text-[11px]">{nota.chave}</td>
        <td className="whitespace-nowrap px-2 py-1.5">{formatarMoeda(nota.valorTotal)}</td>
        <td className="px-2 py-1.5"><SeloDaSituacao nota={nota} /></td>
        <td
          className="whitespace-nowrap px-2 py-1.5 text-right"
        >
          <button type="button" className={CLASSE_BOTAO_LEVE} onClick={onBaixar}>Baixar</button>{" "}
          <button type="button" className={CLASSE_BOTAO_LEVE} aria-expanded={aberta} onClick={onVer}>{aberta ? "Ocultar tags" : "Ver tags"}</button>
        </td>
      </tr>
      {aberta && (
        <tr>
          <td colSpan={7} className="px-2 pb-2">
            <XmlDaNota nota={{ id: nota.id, modelo: nota.modelo, numero: nota.numero }} buscar={(corpo) => postarApiFiscal(supabase, corpo)} onFechar={onVer} />
          </td>
        </tr>
      )}
    </>
  );
}

function TabelaDeNotas({ visiveis, marcadas, todasMarcadas, onAlternarTodas, onAlternar, verId, onVer, onBaixar, supabase }) {
  return (
    <div
      className="mt-2 overflow-x-auto rounded-lg border border-[var(--pp-border)]"
    >
      <table
        className="w-full text-left text-[12px]"
        data-testid="xmls-tabela"
      >
        <thead>
          <tr className="bg-[var(--pp-bg)] text-[var(--pp-text-muted)]">
            <th className="px-2 py-1.5"><input type="checkbox" checked={todasMarcadas} onChange={onAlternarTodas} aria-label="Selecionar todas" data-testid="xmls-todas" /></th>
            <th className={CLASSE_CABECALHO}>Data</th>
            <th className={CLASSE_CABECALHO}>Nota</th>
            <th className={CLASSE_CABECALHO}>Chave de acesso</th>
            <th className={CLASSE_CABECALHO}>Valor</th>
            <th className={CLASSE_CABECALHO}>Situação</th>
            <th className="px-2 py-1.5" />
          </tr>
        </thead>
        <tbody>
          {visiveis.map((nota) => (
            <LinhaDaNota key={nota.id} nota={nota} marcada={marcadas.has(nota.id)} onMarcar={() => onAlternar(nota.id)}
              aberta={verId === nota.id} onVer={() => onVer(nota.id)} onBaixar={() => onBaixar(nota)} supabase={supabase} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FormularioDeEmail({ quantidade, destinatario, onMudar, enviando, onEnviar, onCancelar }) {
  return (
    <form onSubmit={onEnviar} className="mt-2 flex flex-wrap items-end gap-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-2" data-testid="xmls-email-form">
      <label className="block min-w-[220px] flex-1">
        <span className={CLASSE_ROTULO_PEQUENO}>E-mail do destinatário</span>
        <input type="email" required value={destinatario} onChange={(e) => onMudar(e.target.value)} className={`${CLASSE_CAMPO} mt-0.5 block w-full`} data-testid="xmls-email-destinatario" placeholder="contador@exemplo.com.br" />
      </label>
      <button type="submit" className={CLASSE_BOTAO_PRINCIPAL} disabled={enviando} data-testid="xmls-email-enviar">{enviando ? "Enviando…" : `Enviar ${quantidade} XML(s)`}</button>
      <button type="button" className={CLASSE_BOTAO_LEVE} onClick={onCancelar} data-testid="xmls-email-cancelar">Cancelar</button>
    </form>
  );
}

// Período da busca: começa no mês atual. "Datas" mantém o que está nos campos;
// os demais atalhos preenchem De e Até.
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

  return { de, setDe, ate, setAte, periodo, setPeriodo, escolherAtalhoDePeriodo };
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

function BarraDeAcoes({ contagem, canceladas, onCanceladas, quantidadeSelecionada, exportando, totalVisivel, enviandoWhats, onExportarSelecionadas, onExportarTodas, onAlternarEmail, onWhatsApp }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p
        className="text-[12px] font-semibold text-[var(--pp-text)]"
        data-testid="xmls-contagem"
      >
        {contagem}
      </p>
      <div
        className="flex min-w-0 max-w-full flex-wrap items-center gap-2"
      >
        <label className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 text-[12px] text-[var(--pp-text-body)]">Notas canceladas
          <select value={canceladas} onChange={(e) => onCanceladas(e.target.value)} data-testid="xmls-canceladas" className={`${CLASSE_CAMPO} min-h-9 min-w-0 max-w-full py-0 text-[12px]`}>
            {OPCOES_CANCELADAS.map((opcao) => <option key={opcao.id} value={opcao.id}>{opcao.rotulo}</option>)}
          </select>
        </label>
        <button type="button" className={CLASSE_BOTAO_PRINCIPAL} disabled={!quantidadeSelecionada || !!exportando} onClick={onExportarSelecionadas} data-testid="xmls-exportar-sel">
          {exportando ? `Exportando ${exportando.feito}/${exportando.total}…` : `Exportar selecionadas (${quantidadeSelecionada})`}
        </button>
        <button type="button" className={CLASSE_BOTAO_LEVE} disabled={!totalVisivel || !!exportando} onClick={onExportarTodas} data-testid="xmls-exportar-todas">Exportar todas as {totalVisivel}</button>
        <button type="button" className={CLASSE_BOTAO_LEVE} disabled={!quantidadeSelecionada} onClick={onAlternarEmail} data-testid="xmls-email-abrir">Enviar por e-mail ({quantidadeSelecionada})</button>
        <button type="button" className={CLASSE_BOTAO_LEVE} disabled={!quantidadeSelecionada || enviandoWhats} onClick={onWhatsApp} data-testid="xmls-whatsapp">
          {enviandoWhats ? "Preparando…" : `Enviar por WhatsApp (${quantidadeSelecionada})`}
        </button>
      </div>
    </div>
  );
}

export default function XmlsFiscais({ lojaInfo, supabase }) {
  const lojaId = lojaInfo ? (lojaInfo.id ?? null) : null;
  const { de, setDe, ate, setAte, periodo, setPeriodo, escolherAtalhoDePeriodo } = usePeriodoDaBusca();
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
    <section aria-label="XMLs fiscais" data-testid="xmls-fiscais" className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
      <form onSubmit={pesquisar} className="space-y-2" data-testid="xmls-form">
        <div
          className="flex flex-wrap items-end gap-2"
        >
          <CampoComRotulo rotulo="De">
            <input type="date" value={de} onChange={(e) => { setDe(e.target.value); setPeriodo("periodo"); }} className={`${CLASSE_CAMPO} mt-0.5 block`} data-testid="xmls-de" />
          </CampoComRotulo>
          <CampoComRotulo rotulo="Até">
            <input type="date" value={ate} onChange={(e) => { setAte(e.target.value); setPeriodo("periodo"); }} className={`${CLASSE_CAMPO} mt-0.5 block`} data-testid="xmls-ate" />
          </CampoComRotulo>
          <CampoComRotulo rotulo="Tipo">
            <select value={modeloFiltro} onChange={(e) => setModeloFiltro(e.target.value)} className={`${CLASSE_CAMPO} mt-0.5 block`} data-testid="xmls-modelo">
              <option value="">NFC-e e NF-e</option>
              <option value="65">Só NFC-e</option>
              <option value="55">Só NF-e</option>
            </select>
          </CampoComRotulo>
          <FiltroPeriodo semDatas valor={periodo} onMudar={escolherAtalhoDePeriodo} className="w-full lg:w-auto" />
        </div>
        <div
          className="flex flex-wrap gap-2"
        >
          <input type="search" value={termoBusca} onChange={(e) => setTermoBusca(e.target.value)} aria-label="Pesquisar por chave de acesso ou conteúdo do XML" data-testid="xmls-busca"
            placeholder="Chave de acesso ou qualquer campo do XML (ex.: 3526…, burger, 21069090, xProd=burger, vNF=36.90)" className={`${CLASSE_CAMPO} min-w-[240px] flex-1`} />
          <button type="submit" className={CLASSE_BOTAO_PRINCIPAL} disabled={resultadoBusca.carregando} data-testid="xmls-pesquisar">{resultadoBusca.carregando ? "Pesquisando…" : "Pesquisar"}</button>
        </div>
        <p
          className="text-[11px] text-[var(--pp-text-muted)]"
        >Várias palavras = todas precisam aparecer no XML. <b>tag=valor</b> procura só naquela tag (ex.: <code>NCM=21069090</code>, <code>xNome=maria</code>). Não diferencia maiúscula, mas diferencia acento.</p>
      </form>

      {resultadoBusca.erro && <p className={`mt-3 text-[13px] font-semibold ${CLASSE_TEXTO_ERRO}`} data-testid="xmls-erro">{resultadoBusca.erro}</p>}
      {mensagemAviso && <p role="status" data-testid="xmls-aviso" className={`mt-3 text-[12px] font-semibold ${mensagemAviso.ok ? CLASSE_TEXTO_OK : CLASSE_TEXTO_ERRO}`}>{mensagemAviso.texto}</p>}

      {resultadoBusca.buscou && !resultadoBusca.erro && (
        <div
          className="mt-3"
        >
          <BarraDeAcoes
            contagem={descreverContagemDeNotas({ total: totalMostrado, ocultas, truncadas: resultadoBusca.truncado, mostradas: resultadoBusca.notas.length, selecionadas: quantidadeSelecionada })}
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

          {formEmail && (
            <FormularioDeEmail quantidade={quantidadeSelecionada} destinatario={destinatario} onMudar={setDestinatario}
              enviando={enviandoEmail} onEnviar={enviarEmail} onCancelar={fecharFormularioDeEmail} />
          )}

          {visiveis.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-[var(--pp-border)] p-4 text-center text-[13px] text-[var(--pp-text-muted)]" data-testid="xmls-vazio">{mensagemDeVazio}</p>
          ) : (
            <TabelaDeNotas visiveis={visiveis} marcadas={marcadas} todasMarcadas={todasMarcadas} onAlternarTodas={alternarTodas} onAlternar={alternarNota}
              verId={idEmVisualizacao} onVer={alternarTagsDaNota} onBaixar={baixarUm} supabase={supabase} />
          )}
        </div>
      )}
    </section>
  );
}
