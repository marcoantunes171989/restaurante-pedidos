import { useEffect, useMemo, useRef, useState } from "react";
import { baixarXml, buscarXmlDaNota, filtrarLinhas, nomeArquivoXml, resumoDoXml, xmlIndentado, xmlParaLinhas } from "../../../lib/fiscal/xmlNota";
import { copiarTexto } from "./detalhes/apoioDetalhes";
import {
  CLASSE_ACAO_CLARA,
  CLASSE_ACAO_ESCURA,
  CLASSE_TITULO_DE_CAMPO,
  LIMITE_DE_TAGS_NA_TELA,
  linhasDoResumo,
} from "./xml/apoioDoXml";
import { EscolhaDeExibicao, TagsEncontradas, XmlIndentado } from "./xml/PecasDoXml";
import { CarregandoTexto } from "../../Estados.jsx";

/*
 * Painel "XML da nota": consulta as tags, pesquisa dentro delas (nome, valor ou caminho) e baixa o arquivo.
 * Dois modos de exibição: "Tags" (uma linha por tag, com caminho, valor e atributos) e "XML" (texto indentado).
 */

const ERRO_AO_OBTER = "Não foi possível obter o XML desta nota.";

// Busca o XML da nota; a função de busca vem recriada a cada tela e não pode disparar nova busca.
function useXmlDaNota(notaId, buscar) {
  const [leitura, setLeitura] = useState({ carregando: true, erro: "", dados: null });
  const buscarRef = useRef(buscar);
  useEffect(() => {
    buscarRef.current = buscar;
  });

  useEffect(() => {
    let montado = true;
    buscarXmlDaNota({ documentoId: notaId, buscar: (corpo) => buscarRef.current(corpo) })
      .then((r) => {
        if (!montado) return;
        setLeitura(r.ok ? { carregando: false, erro: "", dados: r } : { carregando: false, erro: r.erro, dados: null });
      })
      .catch(() => { if (montado) setLeitura({ carregando: false, erro: ERRO_AO_OBTER, dados: null }); });
    return () => { montado = false; };
  }, [notaId]);

  return leitura;
}

// Se o XML não puder ser lido como árvore, devolve o erro e deixa só o download.
function interpretarXml(dados) {
  if (!dados) return { linhas: [], erro: "", texto: "" };
  try {
    return { linhas: xmlParaLinhas(dados.xml), erro: "", texto: xmlIndentado(dados.xml) };
  } catch (e) {
    return { linhas: [], erro: e.message, texto: dados.xml };
  }
}

// No modo "XML", a pesquisa filtra as linhas do texto indentado (cada linha vira um "caminho" para o filtro das tags).
function filtrarLinhasDoTexto(linhas, termo) {
  return linhas.filter((linha) => filtrarLinhas([{ caminho: linha, valor: "", atributos: "", tag: "" }], termo).length);
}

// Texto de contagem sob a busca: tags no modo "Tags", linhas no modo "XML".
function descreverContagem({ modo, pesquisando, achadas: linhasEncontradas, totalDeTags, textoFiltrado, totalDeLinhas }) {
  if (modo === "tags") return pesquisando ? `${linhasEncontradas} de ${totalDeTags} tags` : `${totalDeTags} tags`;
  return textoFiltrado ? `${textoFiltrado.length} linhas encontradas` : `${totalDeLinhas} linhas`;
}

function CabecalhoDoXml({ titulo, podeAgir, aoBaixar, aoCopiar, aoFechar }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-[13px] font-semibold text-[var(--pp-text)]">{titulo}</p>
      <div
        className="flex flex-wrap gap-2"
      >
        <button type="button" className={CLASSE_ACAO_ESCURA} disabled={!podeAgir} onClick={aoBaixar} data-testid="xml-baixar">Baixar XML</button>
        <button type="button" className={CLASSE_ACAO_CLARA} disabled={!podeAgir} onClick={aoCopiar}>Copiar XML</button>
        <button type="button" className={CLASSE_ACAO_CLARA} onClick={aoFechar}>Fechar</button>
      </div>
    </div>
  );
}

function CampoDePesquisa({ valor, aoMudar }) {
  return (
    <input type="search" value={valor} onChange={(e) => aoMudar(e.target.value)} placeholder="Pesquisar nas tags: nome, valor ou caminho (ex.: xProd, vNF, 21069090, xProd=burger)"
      aria-label="Pesquisar dentro do XML"
      data-testid="xml-busca"
      className="min-h-9 min-w-[220px] flex-1 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] text-[var(--pp-text)] outline-none focus:border-[#012E46]"
    />
  );
}

export default function XmlDaNota({ buscar, nota, onFechar }) {
  const leituraDoXml = useXmlDaNota(nota.id, buscar);
  const [termo, setTermo] = useState(() => "");
  const [modo, setModo] = useState(() => "tags");
  const [aviso, setAviso] = useState(() => "");

  const analise = useMemo(() => interpretarXml(leituraDoXml.dados), [leituraDoXml.dados]);
  const linhasEncontradas = useMemo(() => filtrarLinhas(analise.linhas, termo), [analise.linhas, termo]);
  const sumarioDasTags = useMemo(() => resumoDoXml(analise.linhas), [analise.linhas]);
  const nomeDoArquivo = leituraDoXml.dados ? nomeArquivoXml(leituraDoXml.dados) : "";

  function baixar() {
    baixarXml(leituraDoXml.dados.xml, nomeDoArquivo);
    setAviso(`Arquivo ${nomeDoArquivo} baixado.`);
  }
  async function copiarXml() {
    const copiou = await copiarTexto(leituraDoXml.dados.xml);
    setAviso(copiou ? "XML copiado." : "Não foi possível copiar: baixe o arquivo.");
  }

  const siglaDoModelo = Number(nota.modelo) === 55 ? "NF-e" : "NFC-e";
  const linhasDoTexto = analise.texto.split("\n");
  const pesquisando = !!termo.trim();
  // No modo "XML", a pesquisa filtra as linhas do texto indentado.
  const textoFiltrado = pesquisando ? filtrarLinhasDoTexto(linhasDoTexto, termo) : null;
  const contagem = descreverContagem({
    modo, pesquisando, achadas: linhasEncontradas.length, totalDeTags: analise.linhas.length, textoFiltrado, totalDeLinhas: linhasDoTexto.length,
  });
  const avisoDeLimite = modo === "tags" && linhasEncontradas.length > LIMITE_DE_TAGS_NA_TELA ? ` (mostrando as ${LIMITE_DE_TAGS_NA_TELA} primeiras: refine a pesquisa)` : "";

  return (
    <div
      className="mt-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3"
      data-testid="xml-nota"
    >
      <CabecalhoDoXml titulo={`XML da ${siglaDoModelo} nº ${nota.numero}`} podeAgir={!!leituraDoXml.dados} aoBaixar={baixar} aoCopiar={copiarXml} aoFechar={onFechar} />
      {aviso && (
        <p role="status" className="mt-1 text-[12px] font-semibold text-[#1F7A3D]">{aviso}</p>
      )}
      {leituraDoXml.carregando && <CarregandoTexto rotulo="Carregando o XML…" className="mt-2" />}
      {leituraDoXml.erro && <p className="mt-2 text-[12px] font-semibold text-[#C81E4A]" data-testid="xml-erro">{leituraDoXml.erro}</p>}
      {analise.erro && (
        <p className="mt-2 text-[12px] font-semibold text-[#C81E4A]">{analise.erro} Você ainda pode baixar o arquivo.</p>
      )}

      {leituraDoXml.dados && !analise.erro && (
        <>
          <dl
            className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2"
            data-testid="xml-resumo"
          >
            {linhasDoResumo(sumarioDasTags, leituraDoXml.dados).map(([nome, valor]) => (
              <div key={nome} className="min-w-0">
                <dt className={CLASSE_TITULO_DE_CAMPO}>{nome}</dt>
                <dd className="break-all text-[12px] text-[var(--pp-text)]">{valor}</dd>
              </div>
            ))}
          </dl>

          <div
            className="mt-3 flex flex-wrap items-center gap-2"
          >
            <CampoDePesquisa valor={termo} aoMudar={setTermo} />
            <EscolhaDeExibicao modo={modo} onEscolher={setModo} />
          </div>
          <p
            className="mt-1 text-[11px] text-[var(--pp-text-muted)]"
            data-testid="xml-contagem"
          >
            {contagem}
            {avisoDeLimite}
          </p>

          {modo === "tags"
            ? <TagsEncontradas linhas={linhasEncontradas.slice(0, LIMITE_DE_TAGS_NA_TELA)} termo={termo} />
            : <XmlIndentado linhas={textoFiltrado || linhasDoTexto} termo={termo} />}
        </>
      )}
    </div>
  );
}
