// Central de Ajuda do PDV: índice, busca e o manual em PDF (pela impressão do navegador).
// O texto vem de pdvDocumentacao.js, já com os dados da loja; aqui só se monta a tela e o impresso.

// Pacotes externos
import {
  useMemo,
  useRef,
  useState,
} from "react";
import {
  FileDown,
  Lightbulb,
  Search,
  TriangleAlert,
} from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import ModalCentral from "../../components/ModalCentral.jsx";

// Módulos do PDV
import {
  PDV_DOC_ATUALIZADO_EM,
  PDV_DOC_VERSAO,
  secoesDocumentacao,
} from "./pdvDocumentacao";
import { imprimirManual } from "./pdvAjudaImpressao";

const textoCorrido = "text-[13px] leading-relaxed text-[var(--pp-text-body)]";
const rotuloDeBloco = "mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";

const CAIXAS = {
  aviso: { Icone: TriangleAlert, fundo: "border-[#F5DFA3] bg-[#FFFBEB]", tinta: "text-[#012E46]" },
  dica: { Icone: Lightbulb, fundo: "border-[#BFE3CB] bg-[#F2FBF5]", tinta: "text-[#1F7A3D]" },
};

export default function PdvAjuda({ contexto = {}, onFechar }) {
  const secoes = useMemo(() => secoesDocumentacao(contexto), [contexto]);
  const [escolhida, setEscolhida] = useState(secoes[0]?.id);
  const [busca, setBusca] = useState("");
  const topoRef = useRef(null);

  const termo = busca.trim().toLowerCase();
  const visiveis = termo ? secoes.filter((secao) => textoDaSecao(secao).includes(termo)) : secoes;
  // Se a busca esconder o tópico aberto, mostra o primeiro que sobrou.
  const atual = visiveis.find((secao) => secao.id === escolhida) || visiveis[0];

  function abrirTopico(id) {
    setEscolhida(id);
    topoRef.current?.scrollIntoView?.({ block: "start" });
  }

  return (
    <ModalCentral
      ariaLabel="Central de ajuda do PDV"
      titulo="Central de ajuda do PDV"
      subtitulo="Documentação da tela em uso"
      badges={(
        <span title={`Atualizada em ${PDV_DOC_ATUALIZADO_EM}`} className="rounded-md bg-[var(--pp-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pp-text-muted)]">
          v{PDV_DOC_VERSAO}
        </span>
      )}
      acoes={<BarraDeAcoes busca={busca} aoBuscar={setBusca} aoGerarPdf={() => imprimirManual(secoes, contexto)} />}
      rodape={null}
      camada="z-[130]"
      onFechar={onFechar}
    >
      <div ref={topoRef} className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-5">
        <Indice secoes={visiveis} atualId={atual?.id} busca={busca} onEscolher={abrirTopico} />
        <div className="min-w-0 flex-1">
          {atual ? <Topico secao={atual} /> : <p className={textoCorrido}>Use a busca para encontrar um tópico.</p>}
        </div>
      </div>
    </ModalCentral>
  );
}

/** Campo de busca e botão do PDF, fixos no alto da janela. */
function BarraDeAcoes({ busca, aoBuscar, aoGerarPdf }) {
  return (
    <>
      <label className="relative min-w-0 flex-1">
        <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
        <input
          value={busca}
          onChange={(evento) => aoBuscar(evento.target.value)}
          placeholder="Buscar na ajuda…"
          aria-label="Buscar na ajuda"
          className="h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-9 pr-3 text-[13px] text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]"
        />
      </label>
      <button
        type="button"
        onClick={aoGerarPdf}
        title="Gerar PDF da documentação"
        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--pp-border)] px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[var(--pp-primary)]"
      >
        <FileDown size={15} aria-hidden="true" /> PDF
      </button>
    </>
  );
}

/** Faixa que rola para o lado no celular; coluna fixa no computador. */
function Indice({ secoes, atualId, busca, onEscolher }) {
  return (
    <nav aria-label="Índice da documentação" className="shrink-0 overflow-x-auto lg:sticky lg:top-0 lg:max-h-[calc(92dvh-13rem)] lg:w-56 lg:overflow-y-auto">
      {secoes.length === 0 ? (
        <p className="py-2 text-[12px] text-[var(--pp-text-muted)]">Nada encontrado para “{busca}”.</p>
      ) : (
        <ol className="flex gap-1 lg:flex-col">
          {secoes.map((secao, posicao) => (
            <ItemDoIndice key={secao.id} secao={secao} posicao={posicao} aberta={secao.id === atualId} aoEscolher={onEscolher} />
          ))}
        </ol>
      )}
    </nav>
  );
}

function ItemDoIndice({ secao, posicao, aberta, aoEscolher }) {
  return (
    <li className="shrink-0">
      <button
        type="button"
        onClick={() => aoEscolher(secao.id)}
        aria-current={aberta ? "true" : undefined}
        className={`flex min-h-11 w-full items-center gap-2 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-left text-[12px] font-semibold transition lg:min-h-9 lg:whitespace-normal ${
          aberta ? "bg-[var(--pp-primary-soft)] text-[#012E46]" : "text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]"
        }`}
      >
        <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md text-[10px] ${aberta ? "bg-[var(--pp-primary)] text-white" : "bg-[var(--pp-border)]"}`}>
          {posicao + 1}
        </span>
        <span className="min-w-0 flex-1">{secao.titulo}</span>
      </button>
    </li>
  );
}

function Topico({ secao }) {
  return (
    <article>
      <h3 className="text-base font-semibold text-[#012E46]">{secao.titulo}</h3>
      {secao.resumo && <p className="mt-0.5 text-[13px] text-[var(--pp-text-muted)]">{secao.resumo}</p>}
      <div className="mt-3 space-y-3">
        {secao.blocos.map((bloco, i) => <Bloco key={`${secao.id}-${i}`} bloco={bloco} />)}
      </div>
    </article>
  );
}

function Bloco({ bloco }) {
  switch (bloco.tipo) {
    case "p":
      return <p className={textoCorrido}>{bloco.texto}</p>;
    case "lista":
    case "passos":
      return <Itens titulo={bloco.titulo} itens={bloco.itens} numerados={bloco.tipo === "passos"} />;
    case "tabela":
      return <Tabela cabecalho={bloco.cabecalho} linhas={bloco.linhas} />;
    case "aviso":
    case "dica":
      return <Destaque tipo={bloco.tipo} titulo={bloco.titulo} texto={bloco.texto} />;
    default:
      return null;
  }
}

function Itens({ titulo, itens, numerados }) {
  const Lista = numerados ? "ol" : "ul";
  return (
    <div>
      {titulo && <p className={rotuloDeBloco}>{titulo}</p>}
      <Lista className="space-y-1.5">
        {itens.map((item, i) => (
          <li key={item} className="flex gap-2">
            {numerados ? (
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--pp-primary-soft)] text-[10px] font-semibold text-[#012E46]">{i + 1}</span>
            ) : (
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pp-primary)]" />
            )}
            <span className={textoCorrido}>{item}</span>
          </li>
        ))}
      </Lista>
    </div>
  );
}

function Tabela({ cabecalho, linhas }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--pp-border)]">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="bg-[var(--pp-bg)]">
            {cabecalho.map((coluna) => (
              <th key={coluna} className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{coluna}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr key={linha.join("|")} className="border-t border-[var(--pp-border)] align-top">
              {linha.map((celula, coluna) => (
                <td key={coluna} className={`px-3 py-2 text-[12px] leading-snug ${coluna === 0 ? "font-semibold text-[var(--pp-text)]" : "text-[var(--pp-text-body)]"}`}>
                  {celula}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Destaque({ tipo, titulo, texto }) {
  const { Icone, fundo, tinta } = CAIXAS[tipo];
  return (
    <div className={`flex gap-2 rounded-xl border px-3 py-2.5 ${fundo}`}>
      <Icone size={16} aria-hidden="true" className={`mt-0.5 shrink-0 ${tinta}`} />
      <div className="min-w-0">
        {titulo && <p className={`text-[12px] font-semibold ${tinta}`}>{titulo}</p>}
        <p className={textoCorrido}>{texto}</p>
      </div>
    </div>
  );
}

/** Tudo o que o operador lê no tópico, em minúsculas, para a busca. */
function textoDaSecao({ titulo, resumo, blocos }) {
  const partes = blocos.flatMap((b) => [b.titulo, b.texto, ...(b.itens || []), ...(b.linhas || []).flat()]);
  return [titulo, resumo, ...partes].filter(Boolean).join(" ").toLowerCase();
}
