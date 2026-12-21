import { useMemo, useState } from "react";
import { Printer, Search, X } from "lucide-react";
import { montarHtmlCupomTermico } from "./pdvCuponsTermicos";
import { filtrarCuponsRecentes } from "./pdvCuponsRecentes";

const moeda = (valor) => Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const horaDe = (quando) => new Date(quando).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const rotuloDa = (venda) => venda.dados?.mesa || (venda.dados?.comandas || []).join(", ") || venda.dados?.cliente || "Venda";

const MODELOS = [
  { id: "completo", rotulo: "Completo" },
  { id: "simplificado", rotulo: "Simplificado" },
];

/**
 * "Recuperar cupom" (função 34 · Alt+R): lista as últimas vendas fechadas neste aparelho, mostra o
 * cupom de 80mm na tela, exatamente como vai para a impressora, e reimprime a segunda via.
 * `montar(dados, modelo, quando)` devolve { titulo, html } (comprovanteDaVenda, feito pela tela);
 * `onImprimir(dados, modelo)` manda para a impressora e registra a auditoria.
 */
export default function PdvRecuperarCupom({ vendas = [], montar, onImprimir, onFechar }) {
  const [busca, setBusca] = useState("");
  const [codigoEscolhido, setCodigoEscolhido] = useState(null);
  const [modelo, setModelo] = useState("completo");

  const filtradas = useMemo(() => filtrarCuponsRecentes(vendas, busca), [vendas, busca]);
  const escolhida = filtradas.find((v) => v.codigo === codigoEscolhido) || filtradas[0] || null;

  // Retirada/entrega só tem um modelo; o seletor só vale para venda de salão/balcão.
  const cupom = escolhida ? montar(escolhida.dados, modelo, escolhida.quando) : null;

  const externo = !!escolhida?.dados?.externo;

  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onFechar}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Recuperar cupom"
        data-testid="modal-recuperar-cupom"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-[var(--pp-border)] bg-white shadow-2xl sm:rounded-2xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--pp-border)] px-4 py-2.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-[var(--pp-text)]">Recuperar cupom</h2>
            <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Últimas vendas fechadas neste aparelho (até 3 dias)</p>
          </div>
          <button type="button" onClick={onFechar} data-testid="recuperar-cupom-fechar" aria-label="Fechar"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)] active:bg-[var(--pp-bg)]">
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {vendas.length === 0 ? (
          <p data-testid="recuperar-cupom-vazio" className="px-4 py-10 text-center text-sm font-semibold text-[var(--pp-text-muted)]">
            Nenhuma venda fechada neste aparelho ainda. Depois do próximo pagamento o cupom fica disponível aqui.
          </p>
        ) : (
          <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:grid-rows-1">
            <div className="flex min-h-0 flex-col border-b border-[var(--pp-border)] sm:border-b-0 sm:border-r">
              <label className="relative block p-2.5">
                <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
                <input
                  autoFocus
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Mesa, comanda, cliente ou valor"
                  aria-label="Buscar venda"
                  data-testid="recuperar-cupom-busca"
                  className="h-10 w-full rounded-lg border border-[var(--pp-border)] bg-white pl-8 pr-2 text-[13px] text-[var(--pp-text)] outline-none focus:border-[#012E46]"
                />
              </label>
              <ul className="max-h-40 min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-2.5 pb-2.5 sm:max-h-none" data-testid="recuperar-cupom-lista">
                {filtradas.length === 0 && <li className="px-1 py-3 text-[12px] font-semibold text-[var(--pp-text-muted)]">Nada encontrado.</li>}
                {filtradas.map((venda) => {
                  const ativa = venda.codigo === escolhida?.codigo;
                  return (
                    <li key={venda.codigo}>
                      <button
                        type="button"
                        onClick={() => setCodigoEscolhido(venda.codigo)}
                        aria-pressed={ativa}
                        data-testid="recuperar-cupom-item"
                        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left ${ativa ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)] hover:bg-[var(--pp-bg)]"}`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold">{rotuloDa(venda)}</span>
                          <span className={`block text-[11px] font-semibold ${ativa ? "text-white/70" : "text-[var(--pp-text-muted)]"}`}>{horaDe(venda.quando)}</span>
                        </span>
                        <span className="shrink-0 text-[13px] font-semibold tabular-nums">{moeda(venda.dados?.total)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex min-h-0 flex-col">
              {!externo && (
                <div className="flex gap-1.5 border-b border-[var(--pp-border)] p-2.5" role="group" aria-label="Modelo do cupom">
                  {MODELOS.map((m) => (
                    <button key={m.id} type="button" onClick={() => setModelo(m.id)} aria-pressed={modelo === m.id}
                      data-testid={`recuperar-cupom-modelo-${m.id}`}
                      className={`min-h-9 rounded-lg border px-3 text-[12px] font-semibold ${modelo === m.id ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}>
                      {m.rotulo}
                    </button>
                  ))}
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[var(--pp-bg)] p-2.5">
                {cupom ? (
                  <FolhaDoCupom titulo={cupom.titulo} html={cupom.html} />
                ) : (
                  <p className="py-8 text-center text-[12px] font-semibold text-[var(--pp-text-muted)]">Escolha uma venda para ver o cupom.</p>
                )}
              </div>
              <div className="border-t border-[var(--pp-border)] p-2.5">
                <button
                  type="button"
                  disabled={!escolhida}
                  onClick={() => escolhida && onImprimir(escolhida.dados, modelo, escolhida.quando)}
                  data-testid="recuperar-cupom-imprimir"
                  className="btn-imprimir flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold disabled:opacity-50"
                >
                  <Printer size={16} aria-hidden="true" /> Reimprimir
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Folha de 80mm em tamanho real; cresce até a altura do cupom, como na prévia da pré-conta. */
function FolhaDoCupom({ titulo, html }) {
  const [altura, setAltura] = useState(0);
  return (
    <iframe
      key={html}
      title="Pré-visualização do cupom"
      data-testid="recuperar-cupom-iframe"
      srcDoc={montarHtmlCupomTermico(titulo, html)}
      onLoad={(e) => setAltura(e.currentTarget.contentDocument?.body?.scrollHeight || 0)}
      scrolling={altura ? "no" : "auto"}
      style={{ width: "80mm", height: altura || "50dvh" }}
      className="mx-auto block max-w-full border-0 bg-white shadow-md"
    />
  );
}
