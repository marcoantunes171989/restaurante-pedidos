import { useEffect, useMemo, useRef, useState } from "react";
import { baixarXml, buscarXmlDaNota, filtrarLinhas, nomeArquivoXml, resumoDoXml, trechosDestacados, xmlIndentado, xmlParaLinhas } from "../../../lib/fiscal/xmlNota";

/*
 * Painel "XML da nota": consulta as tags, pesquisa dentro delas (nome, valor ou caminho) e baixa o arquivo.
 * Dois modos de exibição: "Tags" (uma linha por tag, com caminho, valor e atributos) e "XML" (texto indentado).
 */

const ESTILO_BASE_BOTAO = "inline-flex min-h-9 items-center justify-center rounded-xl px-3 py-1.5 text-[12px] font-semibold transition";
const CLASSE_BOTAO_PRINCIPAL = `${ESTILO_BASE_BOTAO} bg-[#012E46] text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45`;
const CLASSE_BOTAO_LEVE = `${ESTILO_BASE_BOTAO} border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:border-[#012E46]`;
const CLASSE_ROTULO_PEQUENO = "text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
const CLASSE_CAIXA_ROLAVEL = "mt-1 max-h-[340px] overflow-auto rounded-lg border border-[var(--pp-border)] bg-white";
const LIMITE_LINHAS_DE_TAGS = 400;
const LIMITE_LINHAS_DE_TEXTO = 1500;
const MODOS = [["tags", "Tags"], ["xml", "XML"]];

/** Texto com o trecho pesquisado marcado em destaque. */
function Destaque({ texto, termo }) {
  return (
    <>
      {trechosDestacados(texto, termo).map((trecho, i) => (
        trecho.achou
          ? <mark key={i} className="rounded bg-[#FDE9C8] px-0.5 text-inherit">{trecho.texto}</mark>
          : <span key={i}>{trecho.texto}</span>
      ))}
    </>
  );
}

// Copia para a área de transferência; se o navegador negar, tenta pelo textarea escondido.
async function copiarParaAreaDeTransferencia(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch { /* sem permissão da área de transferência */ }
  try {
    const campo = document.createElement("textarea");
    campo.value = texto;
    campo.style.position = "fixed";
    campo.style.opacity = "0";
    document.body.appendChild(campo);
    campo.select();
    const copiou = document.execCommand("copy");
    campo.remove();
    return copiou;
  } catch {
    return false;
  }
}

function montarResumo(resumo, dados) {
  return [
    ["Chave de acesso", resumo.chave || dados.chave || "—"],
    ["Protocolo", resumo.protocolo || dados.protocolo || "—"],
    ["Emissão", resumo.emissao || "—"],
    ["Valor da nota", resumo.valorNota ? `R$ ${resumo.valorNota}` : "—"],
    ["Emitente", resumo.emitente || "—"],
    ["Itens", String(resumo.itens)],
  ];
}

function ListaDeTags({ linhas, termo }) {
  return (
    <ul className={CLASSE_CAIXA_ROLAVEL} data-testid="xml-linhas">
      {linhas.map((linha) => (
        <li key={linha.id} className="border-b border-[var(--pp-border)] px-2 py-1 text-[12px] last:border-b-0">
          <span className="block break-all text-[11px] text-[var(--pp-text-muted)]"><Destaque texto={linha.caminho} termo={termo} /></span>
          {linha.valor && <span className="block break-all font-semibold text-[var(--pp-text)]"><Destaque texto={linha.valor} termo={termo} /></span>}
          {linha.atributos && <span className="block break-all text-[11px] text-[var(--pp-text-muted)]">{linha.atributos}</span>}
        </li>
      ))}
      {linhas.length === 0 && <li className="px-2 py-2 text-[12px] text-[var(--pp-text-muted)]">Nenhuma tag encontrada para essa pesquisa.</li>}
    </ul>
  );
}

function TextoDoXml({ linhas, termo }) {
  return (
    <pre className="mt-1 max-h-[340px] overflow-auto whitespace-pre rounded-lg border border-[var(--pp-border)] bg-white p-2 text-[11px] leading-snug text-[var(--pp-text)]" data-testid="xml-texto">
      {linhas.slice(0, LIMITE_LINHAS_DE_TEXTO).map((linha, i) => <span key={i} className="block"><Destaque texto={linha} termo={termo} /></span>)}
    </pre>
  );
}

export default function XmlDaNota({ nota, buscar, onFechar }) {
  const [estado, setEstado] = useState({ carregando: true, erro: "", dados: null });
  const [termo, setTermo] = useState("");
  const [modo, setModo] = useState("tags");
  const [aviso, setAviso] = useState("");
  const buscarRef = useRef(buscar); // a função vem recriada a cada tela: não pode disparar nova busca
  useEffect(() => { buscarRef.current = buscar; });

  useEffect(() => {
    let vivo = true;
    buscarXmlDaNota({ documentoId: nota.id, buscar: (corpo) => buscarRef.current(corpo) })
      .then((r) => {
        if (!vivo) return;
        setEstado(r.ok ? { carregando: false, erro: "", dados: r } : { carregando: false, erro: r.erro, dados: null });
      })
      .catch(() => { if (vivo) setEstado({ carregando: false, erro: "Não foi possível obter o XML desta nota.", dados: null }); });
    return () => { vivo = false; };
  }, [nota.id]);

  // Se o XML não puder ser lido como árvore, mostra o erro e deixa só o download.
  const analise = useMemo(() => {
    if (!estado.dados) return { linhas: [], erro: "", texto: "" };
    try {
      return { linhas: xmlParaLinhas(estado.dados.xml), erro: "", texto: xmlIndentado(estado.dados.xml) };
    } catch (e) {
      return { linhas: [], erro: e.message, texto: estado.dados.xml };
    }
  }, [estado.dados]);
  const achadas = useMemo(() => filtrarLinhas(analise.linhas, termo), [analise.linhas, termo]);
  const resumo = useMemo(() => resumoDoXml(analise.linhas), [analise.linhas]);
  const nomeDoArquivo = estado.dados ? nomeArquivoXml(estado.dados) : "";

  function baixar() {
    baixarXml(estado.dados.xml, nomeDoArquivo);
    setAviso(`Arquivo ${nomeDoArquivo} baixado.`);
  }
  async function copiarXml() {
    const copiou = await copiarParaAreaDeTransferencia(estado.dados.xml);
    setAviso(copiou ? "XML copiado." : "Não foi possível copiar: baixe o arquivo.");
  }

  const sigla = Number(nota.modelo) === 55 ? "NF-e" : "NFC-e";
  const tagsVisiveis = achadas.slice(0, LIMITE_LINHAS_DE_TAGS);
  const todasAsLinhasDeTexto = analise.texto.split("\n");
  // No modo "XML", a pesquisa filtra as linhas do texto indentado.
  const linhasDeTextoFiltradas = termo.trim()
    ? todasAsLinhasDeTexto.filter((linha) => filtrarLinhas([{ caminho: linha, valor: "", atributos: "", tag: "" }], termo).length)
    : null;

  let contagem;
  if (modo === "tags") contagem = termo.trim() ? `${achadas.length} de ${analise.linhas.length} tags` : `${analise.linhas.length} tags`;
  else contagem = linhasDeTextoFiltradas ? `${linhasDeTextoFiltradas.length} linhas encontradas` : `${todasAsLinhasDeTexto.length} linhas`;
  const avisoDeLimite = modo === "tags" && achadas.length > LIMITE_LINHAS_DE_TAGS ? ` (mostrando as ${LIMITE_LINHAS_DE_TAGS} primeiras: refine a pesquisa)` : "";

  return (
    <div className="mt-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3" data-testid="xml-nota">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-[var(--pp-text)]">XML da {sigla} nº {nota.numero}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={CLASSE_BOTAO_PRINCIPAL} disabled={!estado.dados} onClick={baixar} data-testid="xml-baixar">Baixar XML</button>
          <button type="button" className={CLASSE_BOTAO_LEVE} disabled={!estado.dados} onClick={copiarXml}>Copiar XML</button>
          <button type="button" className={CLASSE_BOTAO_LEVE} onClick={onFechar}>Fechar</button>
        </div>
      </div>
      {aviso && <p role="status" className="mt-1 text-[12px] font-semibold text-[#1F7A3D]">{aviso}</p>}
      {estado.carregando && <p className="mt-2 text-[12px] text-[var(--pp-text-muted)]">Carregando o XML…</p>}
      {estado.erro && <p className="mt-2 text-[12px] font-semibold text-[#C81E4A]" data-testid="xml-erro">{estado.erro}</p>}
      {analise.erro && <p className="mt-2 text-[12px] font-semibold text-[#C81E4A]">{analise.erro} Você ainda pode baixar o arquivo.</p>}

      {estado.dados && !analise.erro && (
        <>
          <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2" data-testid="xml-resumo">
            {montarResumo(resumo, estado.dados).map(([nome, valor]) => (
              <div key={nome} className="min-w-0">
                <dt className={CLASSE_ROTULO_PEQUENO}>{nome}</dt>
                <dd className="break-all text-[12px] text-[var(--pp-text)]">{valor}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input type="search" value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Pesquisar nas tags: nome, valor ou caminho (ex.: xProd, vNF, 21069090, xProd=burger)"
              aria-label="Pesquisar dentro do XML" data-testid="xml-busca" className="min-h-9 min-w-[220px] flex-1 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] text-[var(--pp-text)] outline-none focus:border-[#012E46]" />
            <div className="inline-flex overflow-hidden rounded-xl border border-[var(--pp-border)]" role="group" aria-label="Forma de exibição">
              {MODOS.map(([id, rotulo]) => (
                <button key={id} type="button" aria-pressed={modo === id} onClick={() => setModo(id)} className={`px-3 py-1.5 text-[12px] font-semibold ${modo === id ? "bg-[#012E46] text-white" : "bg-white text-[var(--pp-text-body)]"}`}>{rotulo}</button>
              ))}
            </div>
          </div>
          <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]" data-testid="xml-contagem">
            {contagem}
            {avisoDeLimite}
          </p>

          {modo === "tags"
            ? <ListaDeTags linhas={tagsVisiveis} termo={termo} />
            : <TextoDoXml linhas={linhasDeTextoFiltradas || todasAsLinhasDeTexto} termo={termo} />}
        </>
      )}
    </div>
  );
}
