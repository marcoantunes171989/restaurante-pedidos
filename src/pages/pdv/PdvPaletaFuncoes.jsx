// Pacotes externos
import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";

import { agruparFuncoes, filtrarFuncoes, funcaoPorCodigo, teclaReservada } from "./pdvFuncoes";

// Espera antes de executar sozinha a função cujo código foi digitado completo,
// para não atropelar quem ainda está digitando outro número.
const ATRASO_ABERTURA_AUTOMATICA_MS = 220;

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

/** Tecla desenhada como botão de teclado (<kbd>). */
function Tecla({ children, className = "" }) {
  return <kbd className={`${CLASSE_TECLA} ${className}`.trim()}>{children}</kbd>;
}

/** Bloco "Atalho rápido: <tecla> Trocar", que só existe quando a tela aceita trocar o atalho. */
function BlocoAtalhoRapido({ atalho, aoTrocar }) {
  return (
    <p className={CLASSE_TEXTO_APOIO}>
      Atalho rápido: <kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 text-[10px] uppercase">{atalho || "—"}</kbd>{" "}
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
    <footer className="flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--pp-border)] px-4 py-2 text-xs text-[var(--pp-text-muted)]">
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
      <div className="grid gap-x-2 sm:grid-cols-2">
        {grupo.itens.map((funcao) => {
          const posicao = posicaoDe(funcao);
          return (
            <ItemDaPaleta
              key={funcao.codigo}
              funcao={funcao}
              ativo={posicao === indiceAtivo}
              aoExecutar={() => aoExecutar(funcao)}
              aoPassarMouse={() => aoPassarMouse(posicao)}
            />
          );
        })}
      </div>
    </section>
  );
}

/** Uma função da lista: código, nome, descrição (ou motivo do bloqueio) e selo "novo". */
function ItemDaPaleta({ funcao, ativo, aoExecutar, aoPassarMouse }) {
  const mostraAtalho = funcao.atalho && funcao.disponivel;
  return (
    <button
      type="button"
      role="option"
      aria-selected={ativo}
      aria-disabled={!funcao.disponivel}
      data-codigo={funcao.codigo}
      onClick={aoExecutar}
      onMouseEnter={aoPassarMouse}
      className={`grid min-w-0 grid-cols-[auto_1fr_auto] items-center gap-3 rounded-xl p-2 text-left transition ${ativo ? "bg-[var(--pp-bg)]" : ""} ${funcao.disponivel ? "" : "opacity-50"}`}
    >
      <span className="grid h-7 w-9 place-items-center rounded-lg bg-[#012E46] text-[13px] font-semibold tabular-nums text-white">{funcao.codigo}</span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-[var(--pp-text)]">{funcao.nome}</span>
        <span className="block truncate text-xs text-[var(--pp-text-muted)]">{funcao.disponivel ? funcao.descricao : funcao.bloqueio}{mostraAtalho ? ` · tecla ${funcao.atalho}` : ""}</span>
      </span>
      {funcao.novo
        ? <span className="rounded-md bg-[#FEF1E3] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#8A5200]">novo</span>
        : <span />}
    </button>
  );
}

/**
 * Paleta de funções do PDV, com todas as funções e o código de 2 dígitos de cada uma. O operador
 * clica, navega com setas e Enter, ou digita o código (ex.: 11) ou parte do nome; o código
 * completo executa a função sozinho e Esc fecha.
 * `atalho` e `onAtalhoChange` tratam da tecla única que abre a paleta (somada a *, F12 e Ctrl+K,
 * que sempre valem): "Trocar" liga a captura e grava a próxima tecla permitida.
 */
export default function PdvPaletaFuncoes({ aberta, funcoes = [], atalho = null, onAtalhoChange, onExecutar, onFechar, onBloqueada }) {
  const [termo, setTermo] = useState("");
  const [indiceAtivo, setIndiceAtivo] = useState(0);
  const [capturandoAtalho, setCapturandoAtalho] = useState(false);
  const campoRef = useRef(null);
  const temporizadorRef = useRef(null);

  // Ao abrir: sai do modo de captura e leva o foco para o campo de busca.
  useEffect(() => {
    if (!aberta) return undefined;
    setCapturandoAtalho(false);
    const focar = setTimeout(() => campoRef.current?.focus(), 0);
    return () => clearTimeout(focar);
  }, [aberta]);
  useEffect(() => () => clearTimeout(temporizadorRef.current), []);

  const visiveis = useMemo(() => filtrarFuncoes(funcoes, termo), [funcoes, termo]);
  const grupos = useMemo(() => agruparFuncoes(visiveis), [visiveis]);
  if (!aberta) return null;

  const zerarBusca = () => {
    setTermo("");
    setIndiceAtivo(0);
  };
  const fechar = () => {
    clearTimeout(temporizadorRef.current);
    zerarBusca();
    onFechar?.();
  };
  const executar = (funcao) => {
    if (!funcao) return;
    clearTimeout(temporizadorRef.current);
    if (!funcao.disponivel) {
      onBloqueada?.(`${funcao.nome}: ${funcao.bloqueio}`);
      return;
    }
    zerarBusca();
    onExecutar?.(funcao);
  };
  const aoDigitar = (valor) => {
    setTermo(valor);
    setIndiceAtivo(0);
    clearTimeout(temporizadorRef.current);
    const achada = funcaoPorCodigo(funcoes, valor);
    if (!achada) return;
    temporizadorRef.current = setTimeout(() => executar(achada), ATRASO_ABERTURA_AUTOMATICA_MS);
  };
  const aoTeclar = (evento) => {
    // Em captura, a PRÓXIMA tecla (exceto Esc, que cancela) vira o atalho salvo e não chega
    // à busca nem à navegação da lista enquanto o modo estiver ligado.
    if (capturandoAtalho) {
      evento.preventDefault();
      if (evento.key === "Escape") {
        setCapturandoAtalho(false);
        return;
      }
      if (evento.key.length !== 1 || teclaReservada(evento.key)) {
        onBloqueada?.(`"${evento.key}" não pode ser o atalho — escolha outra tecla.`);
        return;
      }
      setCapturandoAtalho(false);
      onAtalhoChange?.(evento.key);
      return;
    }
    if (evento.key === "Escape") {
      evento.preventDefault();
      fechar();
    } else if (evento.key === "ArrowDown") {
      evento.preventDefault();
      setIndiceAtivo((atual) => Math.min(visiveis.length - 1, atual + 1));
    } else if (evento.key === "ArrowUp") {
      evento.preventDefault();
      setIndiceAtivo((atual) => Math.max(0, atual - 1));
    } else if (evento.key === "Enter") {
      evento.preventDefault();
      executar(visiveis[indiceAtivo] || funcaoPorCodigo(funcoes, termo));
    }
  };
  const iniciarTrocaDeAtalho = () => {
    setCapturandoAtalho(true);
    campoRef.current?.focus();
  };
  const fecharAoClicarNoFundo = (evento) => {
    if (evento.target === evento.currentTarget) fechar();
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-start justify-center bg-black/55 p-3 pt-[6vh] backdrop-blur-sm"
      onMouseDown={fecharAoClicarNoFundo}
      data-testid="paleta-funcoes"
    >
      <div role="dialog" aria-modal="true" aria-labelledby="paleta-titulo" className="flex max-h-[84dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white shadow-2xl">
        <header className="space-y-2 border-b border-[var(--pp-border)] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="paleta-titulo" className="text-base font-semibold text-[var(--pp-text)]">Funções do PDV</h2>
            <button type="button" onClick={fechar} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]">
              Fechar <Tecla>Esc</Tecla><X size={13} aria-hidden="true" />
            </button>
          </div>
          <div className={`flex items-center gap-2 rounded-xl border-2 px-3 ${capturandoAtalho ? "border-[#F38525]" : "border-[#012E46]"}`}>
            <span aria-hidden="true" className="font-semibold text-[var(--pp-text-muted)]">#</span>
            <input
              ref={campoRef}
              value={capturandoAtalho ? "" : termo}
              onChange={(evento) => aoDigitar(evento.target.value)}
              onKeyDown={aoTeclar}
              autoComplete="off"
              aria-label="Código ou nome da função"
              placeholder={capturandoAtalho ? "Pressione a tecla desejada… (Esc cancela)" : "Digite o código (ex.: 11) ou o nome da função"}
              data-testid="paleta-entrada"
              className="w-full bg-transparent py-3 text-lg font-semibold text-[var(--pp-text)] outline-none placeholder:font-medium placeholder:text-[var(--pp-text-muted)]"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p className={CLASSE_TEXTO_APOIO}>Setas escolhem, <b>Enter</b> executa. Digitando o código completo, a função abre sozinha.</p>
            {typeof onAtalhoChange === "function" && <BlocoAtalhoRapido aoTrocar={iniciarTrocaDeAtalho} atalho={atalho} />}
          </div>
        </header>

        <div className="overflow-auto px-2 pb-3" role="listbox" aria-label="Funções" data-testid="paleta-lista">
          {grupos.map((grupo) => (
            <GrupoDaPaleta
              key={grupo.grupo}
              grupo={grupo}
              indiceAtivo={indiceAtivo}
              posicaoDe={(funcao) => visiveis.indexOf(funcao)}
              aoExecutar={executar}
              aoPassarMouse={setIndiceAtivo}
            />
          ))}
          {visiveis.length === 0 && <p className="m-3 rounded-xl border border-dashed border-[var(--pp-border)] p-4 text-center text-sm text-[var(--pp-text-muted)]">Nenhuma função com esse código ou nome.</p>}
        </div>

        <RodapeDeAtalhos />
      </div>
    </div>
  );
}
