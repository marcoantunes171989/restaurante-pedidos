// Central de Ajuda do PDV: índice, busca e o manual em PDF (pela impressão do navegador).
// O texto vem de pdvDocumentacao.js, já com os dados da loja; aqui só se monta a tela e o impresso.

// Pacotes externos
import {
  useMemo,
  useRef,
  useState,
} from "react";
import { FileDown, Search } from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import ModalCentral from "../../components/ModalCentral.jsx";

// Módulos do PDV
import {
  PDV_DOC_ATUALIZADO_EM,
  PDV_DOC_VERSAO,
  secoesDocumentacao,
} from "./pdvDocumentacao";
import { imprimirManual } from "./pdvAjudaImpressao";
import { BlocoDeAjuda, textoCorrido } from "./PdvAjudaBlocos.jsx";

/** Estado da central: tópico aberto, texto da busca e a lista que sobra depois do filtro. */
function useNavegacaoDaAjuda(contexto) {
  const topicosDaAjuda = useMemo(() => secoesDocumentacao(contexto), [contexto]);
  const [idAberto, setIdAberto] = useState(topicosDaAjuda[0]?.id);
  const [textoBusca, setTextoBusca] = useState("");
  const topoRef = useRef(null);

  const palavra = textoBusca.trim().toLowerCase();
  const visiveis = palavra ? topicosDaAjuda.filter((secao) => textoDaSecao(secao).includes(palavra)) : topicosDaAjuda;
  // Quando a busca esconde o tópico aberto, vale o primeiro que restou.
  const atual = visiveis.find((secao) => secao.id === idAberto) || visiveis[0];

  const abrirTopico = (id) => {
    setIdAberto(id);
    topoRef.current?.scrollIntoView?.({ block: "start" });
  };
  return { secoes: topicosDaAjuda, busca: textoBusca, setBusca: setTextoBusca, topoRef, visiveis, atual, abrirTopico };
}

const CLASSE_ETIQUETA_VERSAO = "rounded-md bg-[var(--pp-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pp-text-muted)]";
const CLASSE_COLUNA_DO_TOPICO = "min-w-0 flex-1";

function PdvAjuda({ contexto = {}, onFechar }) {
  const { secoes, busca, setBusca, topoRef, visiveis, atual, abrirTopico } = useNavegacaoDaAjuda(contexto);
  const etiquetaDaVersao = <span title={`Atualizada em ${PDV_DOC_ATUALIZADO_EM}`} className={CLASSE_ETIQUETA_VERSAO}>v{PDV_DOC_VERSAO}</span>;

  const modal = (
    <ModalCentral
      ariaLabel="Central de ajuda do PDV"
      titulo="Central de ajuda do PDV"
      subtitulo="Documentação da tela em uso"
      badges={etiquetaDaVersao}
      acoes={<BarraDeAcoes busca={busca} aoBuscar={setBusca} aoGerarPdf={() => imprimirManual(secoes, contexto)} />}
      rodape={null}
      camada="z-[130]"
      onFechar={onFechar}
    >
      <div ref={topoRef} className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-5">
        <Indice secoes={visiveis} atualId={atual?.id} busca={busca} onEscolher={abrirTopico} />
        <div className={CLASSE_COLUNA_DO_TOPICO}>
          {atual ? <Topico secao={atual} /> : <p className={textoCorrido}>Use a busca para encontrar um tópico.</p>}
        </div>
      </div>
    </ModalCentral>
  );
  return modal;
}

const CLASSE_CAMPO_BUSCA = "h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-9 pr-3 text-[13px] text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]";
const CLASSE_BOTAO_PDF = "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--pp-border)] px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[var(--pp-primary)]";

/** Campo de busca e botão do PDF, fixos no alto da janela. */
function BarraDeAcoes({ busca, aoBuscar, aoGerarPdf }) {
  return (
    <>
      <label className="relative min-w-0 flex-1">
        <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
        <input value={busca} onChange={(evento) => aoBuscar(evento.target.value)}
          placeholder="Buscar na ajuda…" aria-label="Buscar na ajuda" className={CLASSE_CAMPO_BUSCA} />
      </label>
      <button type="button" onClick={aoGerarPdf} title="Gerar PDF da documentação" className={CLASSE_BOTAO_PDF}>
        <FileDown size={15} aria-hidden="true" /> PDF
      </button>
    </>
  );
}

/** Faixa que rola para o lado no celular; coluna fixa no computador. */
function Indice({ secoes, atualId, busca, onEscolher }) {
  const classeDoIndice = "shrink-0 overflow-x-auto lg:sticky lg:top-0 lg:max-h-[calc(92dvh-13rem)] lg:w-56 lg:overflow-y-auto";
  const navegacao = (
    <nav aria-label="Índice da documentação" className={classeDoIndice}>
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
  return navegacao;
}

function ItemDoIndice({ secao, posicao, aberta, aoEscolher }) {
  return (
    <li className="shrink-0">
      <button type="button" onClick={() => aoEscolher(secao.id)} aria-current={aberta ? "true" : undefined}
        className={`flex min-h-11 w-full items-center gap-2 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-left text-[12px] font-semibold transition lg:min-h-9 lg:whitespace-normal ${
          aberta ? "bg-[var(--pp-primary-soft)] text-[#012E46]" : "text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]"
        }`}>
        <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md text-[10px] ${aberta ? "bg-[var(--pp-primary)] text-white" : "bg-[var(--pp-border)]"}`}>{posicao + 1}</span>
        <span className="min-w-0 flex-1">{secao.titulo}</span>
      </button>
    </li>
  );
}

function Topico({ secao }) {
  return (
    <article>
      <h3 className="text-base font-semibold text-[#012E46]">{secao.titulo}</h3>
      {secao.resumo ? <p className="mt-0.5 text-[13px] text-[var(--pp-text-muted)]">{secao.resumo}</p> : null}
      <div className="mt-3 space-y-3">
        {secao.blocos.map((bloco, posicao) => <BlocoDeAjuda key={`${secao.id}-${posicao}`} bloco={bloco} />)}
      </div>
    </article>
  );
}

/** Tudo o que o operador lê no tópico, em minúsculas, para a busca. */
function textoDaSecao({ titulo, resumo, blocos }) {
  const partes = blocos.flatMap((b) => [b.titulo, b.texto, ...(b.itens || []), ...(b.linhas || []).flat()]);
  return [titulo, resumo, ...partes].filter(Boolean).join(" ").toLowerCase();
}

export default PdvAjuda;
