// @vitest-environment jsdom
// Compara a Central de Ajuda nova com a versão antiga (referência reescrita ao final deste arquivo; a tela gerada
// tem de continuar idêntica à do componente original).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

// Contador de chamadas da impressão do manual (substitui a impressão real nos dois componentes).
const impressoes = [];
vi.mock("./pdvAjudaImpressao", () => ({ imprimirManual: (...argumentos) => impressoes.push(argumentos.length) }));
import Nova from "./PdvAjuda.jsx";
import { digitar } from "../../lib/testing/compararAntigoNovo.jsx";
// Importações usadas pela referência do código antigo (no fim do arquivo).
import { useMemo, useRef, useState } from "react";
import { FileDown, Lightbulb, Search, TriangleAlert } from "lucide-react";
import ModalCentral from "../../components/ModalCentral.jsx";
import { PDV_DOC_ATUALIZADO_EM, PDV_DOC_VERSAO, secoesDocumentacao } from "./pdvDocumentacao";
import { imprimirManual } from "./pdvAjudaImpressao";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = () => {};
afterEach(() => { document.body.innerHTML = ""; impressoes.length = 0; });

const TERMOS_DE_BUSCA = ["pix", "atalho", "xyzxyz", "F12", ""];

// Percorre a Central de Ajuda: abre cada tópico do índice, pesquisa vários termos, pede o PDF e fecha;
// devolve os quadros (HTML após cada passo), as impressões e quantas vezes pediu para fechar.
async function percorrerAjuda(Componente) {
  const contexto = { taxaServico: 10, totalMesas: 12, fidelidadeAtiva: true, valorPorPonto: 1, formasPagamento: [{ nome: "PIX" }] };
  const contenedor = document.createElement("div");
  document.body.appendChild(contenedor);
  const raiz = createRoot(contenedor);
  const quadros = [];
  const registrarQuadro = () => quadros.push(document.body.innerHTML);
  const aoFechar = vi.fn();
  await act(async () => { raiz.render(<Componente contexto={contexto} onFechar={aoFechar} />); });
  registrarQuadro();
  const botoesDoIndice = () => [...document.body.querySelectorAll("nav[aria-label] button")];
  for (let posicao = 0; posicao < botoesDoIndice().length; posicao++) {
    await act(async () => { botoesDoIndice()[posicao].click(); });
    registrarQuadro();
  }
  for (const termo of TERMOS_DE_BUSCA) {
    await act(async () => { digitar(document.body.querySelector("input[aria-label='Buscar na ajuda']"), termo); });
    registrarQuadro();
  }
  await act(async () => { [...document.body.querySelectorAll("button")].find((botao) => botao.textContent.includes("PDF")).click(); });
  await act(async () => { document.body.querySelector("[data-fechar]").click(); });
  await act(async () => raiz.unmount());
  return { quadros, impressoes: [...impressoes], fechou: aoFechar.mock.calls.length };
}

describe("PdvAjuda: versão nova × antiga", () => {
  it("índice, busca, PDF e fechar se comportam igual", async () => {
    const resultadoAntigo = await percorrerAjuda(Antiga);
    document.body.innerHTML = "";
    impressoes.length = 0;
    const resultadoNovo = await percorrerAjuda(Nova);
    expect(resultadoAntigo.quadros.length).toBeGreaterThan(10);
    expect(resultadoNovo).toEqual(resultadoAntigo);
  });
});

// ---- Referência do código antigo (comportamento do HEAD antes da reescrita), usada só para comparação ----
// Central de Ajuda do PDV: índice, busca e o manual em PDF (pela impressão do navegador). O texto vem de
// pdvDocumentacao.js, já com os dados da loja; aqui só se monta a tela e o impresso.

const CLASSE_TEXTO_CORRIDO = "text-[13px] leading-relaxed text-[var(--pp-text-body)]";
const CLASSE_ROTULO_DE_BLOCO = "mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";

const ESTILOS_DE_DESTAQUE = {
  aviso: { Icone: TriangleAlert, fundo: "border-[#F5DFA3] bg-[#FFFBEB]", tinta: "text-[#012E46]" },
  dica: { Icone: Lightbulb, fundo: "border-[#BFE3CB] bg-[#F2FBF5]", tinta: "text-[#1F7A3D]" },
};

function Antiga({ contexto = {}, onFechar }) {
  const secoes = useMemo(() => secoesDocumentacao(contexto), [contexto]);
  const [idEscolhido, setIdEscolhido] = useState(secoes[0]?.id);
  const [textoDaBusca, setTextoDaBusca] = useState("");
  const topoDoConteudo = useRef(null);

  const termoNormalizado = textoDaBusca.trim().toLowerCase();
  const secoesVisiveis = termoNormalizado ? secoes.filter((secao) => textoDaSecao(secao).includes(termoNormalizado)) : secoes;
  // Se a busca esconder o tópico aberto, mostra o primeiro que sobrou.
  const secaoAtual = secoesVisiveis.find((secao) => secao.id === idEscolhido) || secoesVisiveis[0];

  function abrirTopico(id) {
    setIdEscolhido(id);
    topoDoConteudo.current?.scrollIntoView?.({ block: "start" });
  }

  const emblemaDaVersao = (
    <span title={`Atualizada em ${PDV_DOC_ATUALIZADO_EM}`} className="rounded-md bg-[var(--pp-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pp-text-muted)]">
      v{PDV_DOC_VERSAO}
    </span>
  );
  const barraDeAcoes = (
    <>
      <label
        className="relative min-w-0 flex-1"
      >
        <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
        <input
          value={textoDaBusca}
          onChange={(evento) => setTextoDaBusca(evento.target.value)}
          placeholder="Buscar na ajuda…"
          aria-label="Buscar na ajuda"
          className="h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-9 pr-3 text-[13px] text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]"
        />
      </label>
      <button
        type="button"
        onClick={() => imprimirManual(secoes, contexto)}
        title="Gerar PDF da documentação"
        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--pp-border)] px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[var(--pp-primary)]"
      >
        <FileDown size={15} aria-hidden="true" /> PDF
      </button>
    </>
  );

  return (
    <ModalCentral
      ariaLabel="Central de ajuda do PDV"
      titulo="Central de ajuda do PDV"
      subtitulo="Documentação da tela em uso"
      badges={emblemaDaVersao}
      acoes={barraDeAcoes}
      rodape={null}
      camada="z-[130]"
      onFechar={onFechar}
    >
      <div ref={topoDoConteudo} className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-5">
        <IndiceDeTopicos secoes={secoesVisiveis} atualId={secaoAtual?.id} busca={textoDaBusca} aoEscolher={abrirTopico} />
        <div
          className="min-w-0 flex-1"
        >
          {secaoAtual ? <TopicoAberto secao={secaoAtual} /> : <p className={CLASSE_TEXTO_CORRIDO}>Use a busca para encontrar um tópico.</p>}
        </div>
      </div>
    </ModalCentral>
  );
}

/** Faixa que rola para o lado no celular; coluna fixa no computador. */
function IndiceDeTopicos({ secoes, atualId, busca, aoEscolher }) {
  const semResultado = secoes.length === 0;
  return (
    <nav aria-label="Índice da documentação" className="shrink-0 overflow-x-auto lg:sticky lg:top-0 lg:max-h-[calc(92dvh-13rem)] lg:w-56 lg:overflow-y-auto">
      {semResultado ? (
        <p className="py-2 text-[12px] text-[var(--pp-text-muted)]">Nada encontrado para “{busca}”.</p>
      ) : (
        <ol
          className="flex gap-1 lg:flex-col"
        >
          {secoes.map((secao, posicao) => {
            const estaAberta = secao.id === atualId;
            const classeDoBotao = estaAberta ? "bg-[var(--pp-primary-soft)] text-[#012E46]" : "text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]";
            const classeDoNumero = estaAberta ? "bg-[var(--pp-primary)] text-white" : "bg-[var(--pp-border)]";
            return (
              <li key={secao.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => aoEscolher(secao.id)}
                  aria-current={estaAberta ? "true" : undefined}
                  className={`flex min-h-11 w-full items-center gap-2 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-left text-[12px] font-semibold transition lg:min-h-9 lg:whitespace-normal ${classeDoBotao}`}
                >
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md text-[10px] ${classeDoNumero}`}>
                    {posicao + 1}
                  </span>
                  <span className="min-w-0 flex-1">{secao.titulo}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </nav>
  );
}

function TopicoAberto({ secao }) {
  return (
    <article>
      <h3 className="text-base font-semibold text-[#012E46]">{secao.titulo}</h3>
      {secao.resumo && <p className="mt-0.5 text-[13px] text-[var(--pp-text-muted)]">{secao.resumo}</p>}
      <div
        className="mt-3 space-y-3"
      >
        {secao.blocos.map((bloco, posicao) => <BlocoDoTopico key={`${secao.id}-${posicao}`} bloco={bloco} />)}
      </div>
    </article>
  );
}

function BlocoDoTopico({ bloco }) {
  switch (bloco.tipo) {
    case "p":
      return <p className={CLASSE_TEXTO_CORRIDO}>{bloco.texto}</p>;
    case "lista":
    case "passos":
      return <ListaDeItens titulo={bloco.titulo} itens={bloco.itens} numerada={bloco.tipo === "passos"} />;
    case "tabela":
      return <TabelaDoTopico cabecalho={bloco.cabecalho} linhas={bloco.linhas} />;
    case "aviso":
    case "dica":
      return <CaixaDeDestaque tipo={bloco.tipo} titulo={bloco.titulo} texto={bloco.texto} />;
    default:
      return null;
  }
}

function ListaDeItens({ titulo, itens, numerada }) {
  const Lista = numerada ? "ol" : "ul";
  return (
    <div>
      {titulo && <p className={CLASSE_ROTULO_DE_BLOCO}>{titulo}</p>}
      <Lista
        className="space-y-1.5"
      >
        {itens.map((item, posicao) => (
          <li key={item} className="flex gap-2">
            {numerada ? (
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--pp-primary-soft)] text-[10px] font-semibold text-[#012E46]">{posicao + 1}</span>
            ) : (
              <span
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pp-primary)]"
              />
            )}
            <span className={CLASSE_TEXTO_CORRIDO}>{item}</span>
          </li>
        ))}
      </Lista>
    </div>
  );
}

function TabelaDoTopico({ cabecalho, linhas }) {
  return (
    <div
      className="overflow-x-auto rounded-xl border border-[var(--pp-border)]"
    >
      <table
        className="w-full border-collapse text-left"
      >
        <thead>
          <tr
            className="bg-[var(--pp-bg)]"
          >
            {cabecalho.map((coluna) => (
              <th key={coluna} className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{coluna}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr key={linha.join("|")} className="border-t border-[var(--pp-border)] align-top">
              {linha.map((celula, indiceDaColuna) => {
                const classeDaCelula = indiceDaColuna === 0 ? "font-semibold text-[var(--pp-text)]" : "text-[var(--pp-text-body)]";
                return (
                  <td key={indiceDaColuna} className={`px-3 py-2 text-[12px] leading-snug ${classeDaCelula}`}>
                    {celula}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CaixaDeDestaque({ tipo, titulo, texto }) {
  const { Icone, fundo, tinta } = ESTILOS_DE_DESTAQUE[tipo];
  return (
    <div className={`flex gap-2 rounded-xl border px-3 py-2.5 ${fundo}`}>
      <Icone size={16} aria-hidden="true" className={`mt-0.5 shrink-0 ${tinta}`} />
      <div
        className="min-w-0"
      >
        {titulo && <p className={`text-[12px] font-semibold ${tinta}`}>{titulo}</p>}
        <p className={CLASSE_TEXTO_CORRIDO}>{texto}</p>
      </div>
    </div>
  );
}

/** Tudo o que o operador lê no tópico, em minúsculas, para a busca. */
function textoDaSecao({ titulo, resumo, blocos }) {
  const trechosDosBlocos = blocos.flatMap((bloco) => [bloco.titulo, bloco.texto, ...(bloco.itens || []), ...(bloco.linhas || []).flat()]);
  return [titulo, resumo, ...trechosDosBlocos].filter(Boolean).join(" ").toLowerCase();
}
