import { useEffect, useRef, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { formatCurrency } from "../lib/formatCurrency.js";
import { filtrarBuscaTelas } from "../lib/adminCozinhaNav";
import { pedidoCombinaBuscaCompleta } from "../lib/buscaPedido";
import { identificacaoPedido } from "../lib/numeroPedido";
import { rotuloStatusPedido } from "../pages/pdv/pdvHelpers";
import { totalPedido } from "../lib/relatorios/analiseVendas.js";
import {
  CHIP_NEUTRO,
  ITEM_ATALHO_ATIVO,
  ITEM_ATALHO_BASE,
  TEXTO_ITEM_ATALHO_BASE,
  TEXTO_PADRAO,
  TEXTO_PETROLEO,
} from "../lib/estilosAdmin.js";

// Busca rápida (Ctrl+K): telas, ações e pedidos numa só lista navegável por teclado.

const LIMITE_PEDIDOS = 6;
const ACAO_SAIR = { id: "__sair", label: "Sair do sistema", grupo: "Ações", sair: true };

const icone = (tracado, espessura) => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={espessura} strokeLinecap="round" strokeLinejoin="round">
    {tracado}
  </svg>
);

const ICONE_SAIR = icone(
  <>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="m16 17 5-5-5-5" />
    <path d="M21 12H9" />
  </>,
  "2",
);
const ICONE_IR = icone(<polyline points="9 6 15 12 9 18" />, "2.2");

// Converte os pedidos que casam com a busca nos itens da lista (os mais recentes primeiro).
function itensDePedidos(pedidos, termo) {
  if (!termo || !pedidos.length) return [];
  return pedidos
    .filter((p) => pedidoCombinaBuscaCompleta(p, termo))
    .sort((a, b) => new Date(b.createdAtISO || 0) - new Date(a.createdAtISO || 0))
    .slice(0, LIMITE_PEDIDOS)
    .map((p) => {
      const situacao = rotuloStatusPedido(p.status).label;
      const pagamento = p.paymentStatus === "paid" ? "Pago" : "Em aberto";
      return {
        id: `__pedido:${p.id}`,
        pedido: p,
        label: identificacaoPedido(p, { dia: true }),
        grupo: `Pedido · ${situacao} · ${pagamento} · ${formatCurrency(totalPedido(p))}`,
      };
    });
}

function LinhaResultado({ item, ativa, aoPassar, aoEscolher }) {
  const classeLinha = ativa ? "border-[#012E46]/20 bg-[#E8F0F3]" : "border-transparent hover:bg-[#F4F7F8]";
  return (
    <button
      data-on={ativa ? "1" : "0"}
      onMouseEnter={aoPassar}
      onClick={aoEscolher}
      className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46] ${classeLinha}`}
    >
      <span className={`${ITEM_ATALHO_BASE} ${ativa ? ITEM_ATALHO_ATIVO : CHIP_NEUTRO}`}>
        {item.sair ? ICONE_SAIR : ICONE_IR}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`${TEXTO_ITEM_ATALHO_BASE} ${ativa ? TEXTO_PETROLEO : TEXTO_PADRAO}`}>{item.label}</span>
        {item.grupo && <span className="block text-[11px] text-[var(--pp-text-muted)]">{item.grupo}</span>}
      </span>
      {item.blocked && <LockKeyhole className="h-3.5 w-3.5 shrink-0 text-[var(--pp-text-muted)]" aria-label="Disponível em outro plano" />}
      {ativa && !item.blocked && <span className="shrink-0 text-[11px] font-semibold text-[#012E46]">Abrir ↵</span>}
      {ativa && item.blocked && <span className="shrink-0 text-[11px] font-semibold text-[var(--pp-text-muted)]">Indisponível</span>}
    </button>
  );
}

export function CommandPalette({ open, onClose, sections = [], onNavigate, onSair, pedidos = [], onAbrirPedido }) {
  const [texto, setTexto] = useState("");
  const [indice, setIndice] = useState(0);
  const campoRef = useRef(null);
  const listaRef = useRef(null);

  const termo = texto.trim();
  const telasEAcoes = [...sections, ...(onSair ? [ACAO_SAIR] : [])];
  const itens = [...filtrarBuscaTelas(telasEAcoes, termo), ...itensDePedidos(pedidos, termo)];

  useEffect(() => {
    if (!open) return undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cada abertura começa com a busca vazia
    setTexto("");
    setIndice(0);
    const espera = setTimeout(() => campoRef.current?.focus(), 20);
    return () => clearTimeout(espera);
  }, [open]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- a cada texto novo a seleção volta ao primeiro item
  useEffect(() => { setIndice(0); }, [texto]);
  useEffect(() => {
    listaRef.current?.querySelector('[data-on="1"]')?.scrollIntoView({ block: "nearest" });
  }, [indice, texto]);

  if (!open) return null;

  function acionar(item) {
    if (!item) return;
    if (item.pedido) { onAbrirPedido?.(item.pedido); return; }
    if (item.sair) { onClose(); onSair?.(); return; }
    onNavigate?.(item.id);
  }

  function aoTeclar(e) {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setIndice((i) => Math.min(itens.length - 1, i + 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setIndice((i) => Math.max(0, i - 1));
        break;
      case "Enter":
        e.preventDefault();
        acionar(itens[indice]);
        break;
      case "Escape":
        e.preventDefault();
        onClose();
        break;
      default:
    }
  }

  return (
    <div
      className="fixed inset-0 z-[120] flex items-start justify-center bg-[#012E46]/60 px-3 pt-[10vh] sm:px-4 sm:pt-[14vh]"
      onClick={onClose}
      onKeyDown={aoTeclar}
      style={{ fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif" }}
    >
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Busca rápida de telas" className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#012E46]/15 bg-white">
        <div className="flex items-center gap-3 border-b border-[#012E46]/10 px-4 py-3 transition-colors focus-within:border-[#012E46]">
          <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-[var(--pp-text-muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
          <input
            ref={campoRef}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={aoTeclar}
            placeholder="Digite uma tela, ação ou Pedido Nº, cliente, telefone…"
            aria-label="Buscar telas, ações e pedidos"
            className="w-full bg-transparent text-sm text-[#012E46] outline-none placeholder:text-slate-400"
          />
          <span className="shrink-0 rounded-md border border-[var(--pp-border)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pp-text-muted)]">ESC</span>
        </div>
        <div ref={listaRef} className="max-h-[58dvh] space-y-1 overflow-y-auto p-2">
          {itens.length === 0 ? (
            <p className="px-3 py-10 text-center text-sm text-[var(--pp-text-muted)]">Nada encontrado para “{texto}”.</p>
          ) : itens.map((item, pos) => (
            <LinhaResultado
              key={item.id + pos}
              item={item}
              ativa={pos === indice}
              aoPassar={() => setIndice(pos)}
              aoEscolher={() => acionar(item)}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[#012E46]/10 bg-[#F7F9FA] px-4 py-2 text-[10px] text-slate-500">
          <span className="font-semibold text-[#012E46]">Navegação rápida e pedidos</span>
          <span>↑↓ selecionar · Enter abrir · Esc fechar</span>
        </div>
      </div>
    </div>
  );
}
