/** Janela de taxa e prazo de uma forma de pagamento (migration 398). */
import { useState } from "react";
import { CampoTexto, PrimeButton, PrimeModal } from "../../../components/Prime.jsx";
import { formatCurrency } from "../../../lib/formatCurrency.js";
import { hojeISO } from "../../../lib/periodos.js";
import { prazoDigitado, salvarRecebimento, taxaDigitada } from "../../../lib/recebimentoDaForma.js";

export default function RecebimentoDaFormaModal({ forma, atual, supabase, lojaId, onSalvo, onFechar }) {
  const [taxa, setTaxa] = useState(atual?.taxa ? String(atual.taxa).replace(".", ",") : "");
  const [prazo, setPrazo] = useState(atual?.prazo ? String(atual.prazo) : "");
  const [desde, setDesde] = useState(hojeISO());
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const t = taxaDigitada(taxa), p = prazoDigitado(prazo), hoje = hojeISO();
  const diaValido = /^\d{4}-\d{2}-\d{2}$/.test(desde) && desde <= hoje;

  async function salvar() {
    setSalvando(true); setErro("");
    const recusa = await salvarRecebimento(supabase, { lojaId, formaId: forma.id, taxa: t, prazo: p, desde }).catch(() => "Não foi possível salvar. Confira a internet e tente de novo.");
    setSalvando(false);
    if (recusa) setErro(recusa); else onSalvo();
  }

  return (
    <PrimeModal titulo={`Taxa e prazo: ${forma.nome}`} subtitulo="Para o Financeiro mostrar o dinheiro no dia em que cai, já sem a taxa." onFechar={onFechar} maxWidth="max-w-md"
      footer={<>
        {erro && <p role="alert" className="w-full rounded-xl border border-[rgba(220,38,38,0.3)] bg-[rgba(220,38,38,0.08)] px-3 py-2 text-sm font-semibold text-[var(--pp-danger-text)]">{erro}</p>}
        <PrimeButton variante="ghost" onClick={onFechar}>Cancelar</PrimeButton>
        <PrimeButton data-testid="recebimento-salvar" onClick={salvar} disabled={t == null || p == null || !diaValido} carregando={salvando}>Salvar</PrimeButton>
      </>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto rotulo="Taxa (%)" inputMode="decimal" autoFocus value={taxa} onChange={(e) => setTaxa(e.target.value)} placeholder="Ex.: 3,19" />
        <CampoTexto rotulo="Cai em quantos dias" inputMode="numeric" value={prazo} onChange={(e) => setPrazo(e.target.value)} placeholder="Ex.: 30" />
        <CampoTexto rotulo="Vale para vendas a partir de" type="date" max={hoje} value={desde} onChange={(e) => setDesde(e.target.value)} className="sm:col-span-2" />
      </div>
      {t == null && <p className="mt-2 text-xs font-semibold text-[var(--pp-danger)]">A taxa vai de 0 a 99,99, com até duas casas.</p>}
      {p == null && <p className="mt-2 text-xs font-semibold text-[var(--pp-danger)]">O prazo vai de 0 a 365 dias.</p>}
      {t != null && p != null && (t > 0 || p > 0) && (
        <p className="mt-4 text-sm text-[var(--pp-text-body)]">Numa venda de {formatCurrency(100)}, entram <b className="font-semibold">{formatCurrency(100 - t)}</b> {p > 0 ? `${p} ${p === 1 ? "dia" : "dias"} depois` : "no mesmo dia"}.</p>
      )}
      <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-[var(--pp-text-muted)]">
        <li>Vendas de antes dessa data ficam como estão.</li>
        <li>Se o dia cair no fim de semana, vai para segunda. Feriados não são considerados.</li>
        <li>Para parar de descontar, deixe a taxa e o prazo em branco.</li>
      </ul>
    </PrimeModal>
  );
}
