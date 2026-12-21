import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { formatCurrency } from "./pdvHelpers";
import ModalCentral from "../../components/ModalCentral.jsx";
import {
  adicionaisDoProduto, alternarOpcaoNoGrupo, gruposDoProduto, grupoObrigatorioFaltando,
  montarItemComOpcoes, opcoesDoGrupo,
} from "./pdvEscolhasItem";

/** Janela central do PDV sem rodapé próprio (os botões ficam no conteúdo). */
export function JanelaPdv({ titulo, subtitulo, onFechar, children }) {
  return (
    <ModalCentral ariaLabel={titulo} titulo={titulo} subtitulo={subtitulo} tamanho="md" camada="z-[120]" onFechar={onFechar} rodape={null}>
      <div>{children}</div>
    </ModalCentral>
  );
}

/**
 * Opções do item no PDV: grupos de opções (ex.: ponto da carne), adicionais,
 * ingredientes retirados e observação. Serve para lançar um produto novo e para
 * editar um item que já está na conta (`inicial` traz as escolhas atuais).
 */
export default function PdvOpcoesItem({
  produto,
  grupos = [],
  opcoes = [],
  inicial = null,
  titulo = "",
  subtitulo = "",
  aviso = "",
  rotuloConfirmar = "Adicionar",
  mostrarQuantidade = true,
  processando = false,
  onConfirmar,
  onFechar,
}) {
  const [quantidade, setQuantidade] = useState(inicial?.quantidade || 1);
  const [escolhas, setEscolhas] = useState(inicial?.escolhas || {});
  const [extras, setExtras] = useState(inicial?.extras || []);
  const [removidos, setRemovidos] = useState(inicial?.removidos || []);
  const [observacao, setObservacao] = useState(inicial?.observacao || "");

  const gruposProduto = gruposDoProduto(produto, grupos);
  const adicionais = adicionaisDoProduto(produto);
  const ingredientes = produto.ingredients || [];
  const faltando = grupoObrigatorioFaltando(produto, grupos, escolhas);

  const item = montarItemComOpcoes(produto, { grupos, opcoes }, { quantidade, escolhas, extras, removidos, observacao });
  const total = item.price * quantidade;

  const alternar = (lista, setLista, valor) => setLista(lista.includes(valor) ? lista.filter((x) => x !== valor) : [...lista, valor]);

  function marca(ligado, redondo = false) {
    return (
      <span
        aria-hidden="true"
        className={`grid h-5 w-5 shrink-0 place-items-center border text-[11px] font-semibold ${redondo ? "rounded-full" : "rounded-md"} ${ligado ? "border-[var(--pp-primary)] bg-[var(--pp-primary)] text-white" : "border-[var(--pp-border)] bg-white text-transparent"}`}
      >
        ✓
      </span>
    );
  }

  const linha = "flex min-h-11 w-full items-center gap-3 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-left text-sm font-semibold text-[var(--pp-text)] active:bg-[var(--pp-bg)]";

  return (
    <JanelaPdv titulo={titulo || produto.name} subtitulo={subtitulo || formatCurrency(Number(produto.precoPromocional ?? produto.price) || 0)} onFechar={onFechar}>
      {aviso && (
        <p className="mb-3 rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2 text-xs font-semibold text-[#012E46]">{aviso}</p>
      )}

      {gruposProduto.map((g) => {
        const sel = escolhas[g.id] || [];
        const max = g.maxSelect ?? 1;
        const unico = max <= 1;
        const lista = opcoesDoGrupo(g.id, opcoes);
        return (
          <section key={g.id} className="mb-4" role={unico ? "radiogroup" : "group"} aria-label={g.nome}>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--pp-text)]">{g.nome}</h3>
              <span className="text-[11px] font-semibold text-[var(--pp-text-muted)]">
                {g.obrigatorio ? (unico ? "Obrigatório · escolha 1" : `Obrigatório · até ${max}`) : (unico ? "Opcional" : `Opcional · até ${max}`)}
              </span>
            </div>
            <div className="space-y-1.5">
              {lista.map((o) => {
                const ligado = sel.includes(o.id);
                return (
                  <button key={o.id} type="button" role={unico ? "radio" : "checkbox"} aria-checked={ligado} className={`${linha} ${ligado ? "border-[var(--pp-primary)]" : ""}`}
                    onClick={() => setEscolhas((cur) => alternarOpcaoNoGrupo(cur, g, o.id))}>
                    {marca(ligado, unico)}
                    <span className="min-w-0 flex-1 truncate">{o.nome}</span>
                    {!!o.precoDelta && <span className="shrink-0 tabular-nums text-[var(--pp-text-muted)]">{o.precoDelta > 0 ? "+ " : ""}{formatCurrency(o.precoDelta)}</span>}
                  </button>
                );
              })}
              {lista.length === 0 && <p className="text-xs text-[var(--pp-text-muted)]">Sem opções cadastradas.</p>}
            </div>
          </section>
        );
      })}

      {adicionais.length > 0 && (
        <section className="mb-4" role="group" aria-label="Adicionais">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--pp-text)]">Adicionais</h3>
            <span className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Opcional</span>
          </div>
          <div className="space-y-1.5">
            {adicionais.map((a) => {
              const ligado = extras.includes(a.nome);
              const preco = Number(a.preco) || 0;
              return (
                <button key={a.nome} type="button" role="checkbox" aria-checked={ligado} className={`${linha} ${ligado ? "border-[var(--pp-primary)]" : ""}`}
                  onClick={() => alternar(extras, setExtras, a.nome)}>
                  {marca(ligado)}
                  <span className="min-w-0 flex-1 truncate">{a.nome}</span>
                  {preco > 0 && <span className="shrink-0 tabular-nums text-[var(--pp-text-muted)]">+ {formatCurrency(preco)}</span>}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {ingredientes.length > 0 && (
        <section className="mb-4" role="group" aria-label="Retirar ingredientes">
          <h3 className="mb-1.5 text-sm font-semibold text-[var(--pp-text)]">Retirar ingredientes</h3>
          <div className="space-y-1.5">
            {ingredientes.map((ing) => {
              const ligado = removidos.includes(ing);
              return (
                <button key={ing} type="button" role="checkbox" aria-checked={ligado} className={`${linha} ${ligado ? "border-[var(--pp-primary)]" : ""}`}
                  onClick={() => alternar(removidos, setRemovidos, ing)}>
                  {marca(ligado)}
                  <span className="min-w-0 flex-1 truncate">Sem {ing}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <label className="mb-4 block">
        <span className="mb-1 block text-xs font-semibold text-[var(--pp-text-muted)]">Observação</span>
        <textarea
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          rows={2}
          placeholder="Ex.: cortar ao meio"
          data-testid="opcoes-observacao"
          className="w-full rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2 text-base font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] sm:text-sm"
        />
      </label>

      {faltando && (
        <p role="status" className="mb-2 text-xs font-semibold text-[var(--pp-danger)]">Escolha uma opção em “{faltando.nome}” para continuar.</p>
      )}
      <div className="flex items-center gap-2">
        {mostrarQuantidade && (
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Diminuir quantidade" disabled={quantidade <= 1} onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
              className="grid h-11 w-11 place-items-center rounded-xl border border-[var(--pp-border)] bg-white disabled:opacity-40"><Minus size={16} aria-hidden="true" /></button>
            <span className="min-w-8 text-center text-sm font-semibold tabular-nums" aria-live="polite">{quantidade}</span>
            <button type="button" aria-label="Aumentar quantidade" onClick={() => setQuantidade((q) => q + 1)}
              className="grid h-11 w-11 place-items-center rounded-xl border border-[var(--pp-border)] bg-white"><Plus size={16} aria-hidden="true" /></button>
          </div>
        )}
        <button
          type="button"
          disabled={!!faltando || processando}
          onClick={() => onConfirmar?.(item)}
          data-testid="opcoes-confirmar"
          className="btn-laranja flex min-h-11 flex-1 items-center justify-between gap-3 rounded-2xl px-4 text-sm font-semibold text-[#012E46] disabled:opacity-50"
        >
          <span>{rotuloConfirmar}</span>
          <span className="tabular-nums">{formatCurrency(total)}</span>
        </button>
      </div>
    </JanelaPdv>
  );
}
