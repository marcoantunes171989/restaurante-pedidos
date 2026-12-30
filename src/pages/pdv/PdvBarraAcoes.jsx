import { LayoutGrid, Lock, LockOpen, Plus, Scale, Tag, Wallet } from "lucide-react";

/**
 * Barra de ações rápidas do caixa: o que o operador mais usa fora da conta, sempre no mesmo
 * lugar, com nome e atalho. Cada botão chama a MESMA ação da tecla e da paleta de funções.
 * Ação sem handler não aparece (loja sem balança, sem controle de caixa).
 * Celular: grade de 3 colunas. A partir de 768px: uma linha só.
 */
export default function PdvBarraAcoes({ onNovaVenda, onPesagemComanda, onConsultarPreco, onSangria, onFecharCaixa, caixaAberto = false, nomeDoCaixa = "", onMais }) {
  const acoes = [
    { id: "nova-venda", rotulo: "Nova venda", titulo: "Nova venda balcão", tecla: "F4", Icone: Plus, aoClicar: onNovaVenda },
    { id: "pesagem", rotulo: "Pesagem por comanda", tecla: "Ctrl+K 09", Icone: Scale, aoClicar: onPesagemComanda },
    { id: "preco", rotulo: "Consultar preço", tecla: "F3", Icone: Tag, aoClicar: onConsultarPreco },
    { id: "sangria", rotulo: "Sangria / Suprimento", tecla: "F11", Icone: Wallet, aoClicar: onSangria },
    { id: "fechar-caixa", rotulo: caixaAberto ? `Fechar ${nomeDoCaixa || "caixa"}` : "Abrir caixa", tecla: "F12", Icone: caixaAberto ? Lock : LockOpen, aoClicar: onFecharCaixa },
    { id: "mais", rotulo: "Mais", tecla: "*", Icone: LayoutGrid, aoClicar: onMais },
  ].filter((acao) => typeof acao.aoClicar === "function");

  return (
    <div role="toolbar" aria-label="Ações rápidas do caixa" data-testid="barra-acoes"
      className="grid shrink-0 grid-cols-3 gap-1.5 border-b border-[var(--pp-border)] bg-[var(--pp-surface)] px-2 py-1.5 md:flex md:px-3">
      {acoes.map(({ id, rotulo, titulo = rotulo, tecla, Icone, aoClicar }) => (
        <button key={id} type="button" onClick={aoClicar} data-testid={`acao-${id}`} title={`${titulo} (${tecla})`}
          className="flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-[var(--pp-border)] bg-white px-1.5 py-1 text-center text-[12px] font-semibold leading-tight text-[#012E46] transition hover:border-[#012E46] active:scale-[0.98] md:flex-1 lg:flex-row lg:gap-2">
          <Icone size={16} aria-hidden="true" className="hidden shrink-0 sm:block" />
          <span className="max-w-full">{rotulo}</span>
          <kbd className="hidden rounded bg-[var(--pp-bg)] px-1 text-[12px] font-semibold text-[var(--pp-text-muted)] xl:inline">{tecla}</kbd>
        </button>
      ))}
    </div>
  );
}
