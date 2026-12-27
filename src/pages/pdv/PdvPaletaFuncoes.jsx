// Dependências de terceiros
import { X as IconeFechar } from "lucide-react";

import { usePaletaFuncoes } from "./usePaletaFuncoes";

// Atalhos exibidos no rodapé da paleta, como [tecla, nome da função].
const ATALHOS_DO_RODAPE = [
  ["F1", "Ajuda"],
  ["F2", "Localizar"],
  ["F3", "Consultar preço"],
  ["F4", "Nova venda"],
  ["F5", "Desconto"],
  ["F6", "Acréscimo"],
];

// Classes repetidas na janela.
const CLASSE_TECLA = "rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 text-[10px]";
const CLASSE_TEXTO_APOIO = "text-xs text-[var(--pp-text-muted)]";
const CLASSE_TECLA_ATALHO = "rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 text-[10px] uppercase";
const CLASSE_RODAPE = "flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--pp-border)] px-4 py-2 text-xs text-[var(--pp-text-muted)]";
const CLASSE_GRADE_DO_GRUPO = "grid gap-x-2 sm:grid-cols-2";
const CLASSE_AVISO_VAZIO = "m-3 rounded-xl border border-dashed border-[var(--pp-border)] p-4 text-center text-sm text-[var(--pp-text-muted)]";
const CLASSE_LINHA_DO_CABECALHO = "flex flex-wrap items-center justify-between gap-x-3 gap-y-1";
const CLASSE_ENTRADA = "w-full bg-transparent py-3 text-lg font-semibold text-[var(--pp-text)] outline-none placeholder:font-medium placeholder:text-[var(--pp-text-muted)]";

/** Tecla desenhada como botão de teclado (<kbd>). */
function Tecla({ children, className = "" }) {
  return <kbd className={`${CLASSE_TECLA} ${className}`.trim()}>{children}</kbd>;
}

/** Bloco "Atalho rápido: <tecla> Trocar", que só existe quando a tela aceita trocar o atalho. */
function BlocoAtalhoRapido({ atalho, aoTrocar }) {
  return (
    <p className={CLASSE_TEXTO_APOIO}>
      Atalho rápido: <kbd className={CLASSE_TECLA_ATALHO}>{atalho || "—"}</kbd>{" "}
      <button
        type="button"
        data-testid="paleta-trocar-atalho"
        onClick={aoTrocar}
        className="font-semibold text-[#012E46] underline decoration-dotted underline-offset-2 hover:no-underline"
      >
        Trocar
      </button>
    </p>
  );
}

/** Rodapé com a legenda dos atalhos mais usados. */
function RodapeDeAtalhos() {
  return (
    <footer className={CLASSE_RODAPE}>
      {ATALHOS_DO_RODAPE.map(([tecla, nome]) => (
        <span key={tecla}><Tecla>{tecla}</Tecla> {nome}</span>
      ))}
    </footer>
  );
}

/** Seção de um grupo de funções com seus itens; `posicaoDe` diz o índice do item na lista filtrada. */
function GrupoDaPaleta({ grupo, indiceAtivo, posicaoDe, aoExecutar, aoPassarMouse }) {
  return (
    <section>
      <p className="px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--pp-text-muted)]">{grupo.grupo}</p>
      <div className={CLASSE_GRADE_DO_GRUPO}>
        {grupo.itens.map((funcao) => {
          const posicao = posicaoDe(funcao);
          const linha = (
            <ItemDaPaleta
              key={funcao.codigo}
              funcao={funcao}
              ativo={posicao === indiceAtivo}
              aoExecutar={() => aoExecutar(funcao)}
              aoPassarMouse={() => aoPassarMouse(posicao)}
            />
          );
          return linha;
        })}
      </div>
    </section>
  );
}

/** Uma função da lista: código, nome, descrição (ou motivo do bloqueio) e selo "novo". */
function ItemDaPaleta({ funcao, ativo, aoExecutar, aoPassarMouse }) {
  const mostraAtalho = funcao.atalho && funcao.disponivel;
  return (
    <button type="button" role="option" aria-selected={ativo} aria-disabled={!funcao.disponivel}
      data-codigo={funcao.codigo} onClick={aoExecutar} onMouseEnter={aoPassarMouse}
      className={`grid min-w-0 grid-cols-[auto_1fr_auto] items-center gap-3 rounded-xl p-2 text-left transition ${ativo ? "bg-[var(--pp-bg)]" : ""} ${funcao.disponivel ? "" : "opacity-50"}`}
    >
      <span className="grid h-7 w-9 place-items-center rounded-lg bg-[#012E46] text-[13px] font-semibold tabular-nums text-white">{funcao.codigo}</span>
      <span className="min-w-0">
        <span className="block pp-cabe text-sm font-semibold text-[var(--pp-text)]">{funcao.nome}</span>
        <span className="block pp-cabe text-xs text-[var(--pp-text-muted)]">{funcao.disponivel ? funcao.descricao : funcao.bloqueio}{mostraAtalho ? ` · tecla ${funcao.atalho}` : ""}</span>
      </span>
      {funcao.novo
        ? <span className="rounded-md bg-[#FEF1E3] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#8A5200]">novo</span>
        : <span />}
    </button>
  );
}

/** Campo de busca por código ou nome; em captura de atalho fica limpo e pede a tecla. */
function CampoDeBusca({ capturando, termo, campoRef, aoDigitar, aoTeclar }) {
  return (
    <div className={`flex items-center gap-2 rounded-xl border-2 px-3 ${capturando ? "border-[var(--pp-destaque)]" : "border-[#012E46]"}`}>
      <span aria-hidden="true" className="font-semibold text-[var(--pp-text-muted)]">#</span>
      <input ref={campoRef} value={capturando ? "" : termo} onKeyDown={aoTeclar}
        onChange={(evento) => aoDigitar(evento.target.value)}
        autoComplete="off" aria-label="Código ou nome da função"
        placeholder={capturando ? "Pressione a tecla desejada… (Esc cancela)" : "Digite o código (ex.: 11) ou o nome da função"}
        data-testid="paleta-entrada" className={CLASSE_ENTRADA} />
    </div>
  );
}

// Paleta de funções do PDV: lista todas as funções, cada qual com um código de 2 dígitos. O operador
// pode clicar, navegar com setas e Enter, ou digitar o código (ex.: 11) ou parte do nome; o código
// completo executa a função direto e Esc fecha.
// `atalho` e `onAtalhoChange` cuidam da tecla única que abre a paleta (além de *, F12 e Ctrl+K,
// que continuam valendo): "Trocar" ativa a captura e guarda a próxima tecla permitida.
function PdvPaletaFuncoes({ aberta, funcoes = [], atalho = null, onAtalhoChange, onExecutar, onFechar, onBloqueada }) {
  const paleta = usePaletaFuncoes({ aberta, funcoes, onAtalhoChange, onExecutar, onFechar, onBloqueada });
  const { visiveis, grupos, indiceAtivo, capturandoAtalho } = paleta;
  if (!aberta) return null;

  const classeDoFundo = "fixed inset-0 z-[130] flex items-start justify-center bg-[#012E46]/60 p-3 pt-[6vh] backdrop-blur-sm";
  const janela = (
    <div className={classeDoFundo} data-testid="paleta-funcoes" onMouseDown={paleta.fecharAoClicarNoFundo}>
      <div aria-labelledby="paleta-titulo" aria-modal="true" role="dialog" className="flex max-h-[84dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white shadow-2xl">
        <header className="space-y-2 border-b border-[var(--pp-border)] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="paleta-titulo" className="text-lg font-semibold tracking-tight text-[#012E46]">Funções do PDV</h2>
            <button type="button" onClick={paleta.fechar} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--pp-border)] px-3 text-xs font-semibold text-[#012E46] transition hover:bg-[var(--pp-bg)]">
              Fechar <Tecla>Esc</Tecla><IconeFechar size={13} aria-hidden="true" />
            </button>
          </div>
          <CampoDeBusca
            capturando={capturandoAtalho}
            termo={paleta.termo}
            campoRef={paleta.campoRef}
            aoDigitar={paleta.aoDigitar}
            aoTeclar={paleta.aoTeclar}
          />
          <div className={CLASSE_LINHA_DO_CABECALHO}>
            <p className={CLASSE_TEXTO_APOIO}>Setas escolhem, <b>Enter</b> executa. Digitando o código completo, a função abre sozinha.</p>
            {typeof onAtalhoChange === "function" && <BlocoAtalhoRapido aoTrocar={paleta.iniciarTrocaDeAtalho} atalho={atalho} />}
          </div>
        </header>

        <div aria-label="Funções" className="overflow-auto px-2 pb-3" data-testid="paleta-lista" role="listbox">
          {grupos.map((grupo) => (
            <GrupoDaPaleta
              grupo={grupo}
              key={grupo.grupo}
              indiceAtivo={indiceAtivo}
              posicaoDe={(funcao) => visiveis.indexOf(funcao)}
              aoExecutar={paleta.executar}
              aoPassarMouse={paleta.setIndiceAtivo}
            />
          ))}
          {visiveis.length === 0 && <p className={CLASSE_AVISO_VAZIO}>Nenhuma função com esse código ou nome.</p>}
        </div>

        <RodapeDeAtalhos />
      </div>
    </div>
  );
  return janela;
}

export default PdvPaletaFuncoes;
