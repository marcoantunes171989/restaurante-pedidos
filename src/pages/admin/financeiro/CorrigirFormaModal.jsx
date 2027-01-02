/** Janela que corrige a forma de pagamento de uma parcela já finalizada (migration 401). */
import { useState } from "react";
import { CAMPO_INPUT_CLS, CAMPO_LABEL_CLS, CAMPO_SELECT_CLS, PrimeButton, PrimeModal } from "../../../components/Prime.jsx";
import { formatCurrency } from "../../../lib/formatCurrency.js";
import { MOTIVO_MINIMO, corrigirForma, mensagemDaTesouraria, motivoValido } from "../../../lib/tesouraria.js";

export default function CorrigirFormaModal({ parcela, formas, supabase, onCorrigida, onFechar }) {
  const opcoes = formas.filter((f) => f.active !== false && f.tipo !== "convenio" && !/pontos/i.test(f.nome) && f.nome.trim() !== parcela.forma);
  const [formaId, setFormaId] = useState(() => String(opcoes.find((f) => f.nome.trim() === parcela.sugestao)?.id ?? ""));
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState(false);
  const nova = opcoes.find((f) => String(f.id) === formaId);
  const pode = !!nova && motivoValido(motivo);

  async function gravar() {
    if (!pode || gravando) return;
    setGravando(true); setErro("");
    try {
      const correcao = await corrigirForma(supabase, { pagamentoId: parcela.venda.pagamentoId, posicao: parcela.posicao, formaAtual: parcela.forma, formaId: nova.id, motivo: motivo.trim() });
      onCorrigida(correcao);
    } catch (e) { setErro(mensagemDaTesouraria(e)); setGravando(false); }
  }

  return (
    <PrimeModal titulo="Corrigir forma de pagamento" subtitulo={[parcela.venda.referencia, parcela.venda.mesa, formatCurrency(parcela.valor)].filter(Boolean).join(" · ")} onFechar={onFechar} maxWidth="max-w-md"
      footer={<>
        {erro && <p role="alert" className="w-full rounded-xl border border-[rgba(220,38,38,0.3)] bg-[rgba(220,38,38,0.08)] px-3 py-2 text-sm font-semibold text-[var(--pp-danger-text)]">{erro}</p>}
        <PrimeButton variante="ghost" onClick={onFechar} disabled={gravando}>Cancelar</PrimeButton>
        <PrimeButton data-testid="corrigir-gravar" onClick={gravar} disabled={!pode} carregando={gravando}>Corrigir</PrimeButton>
      </>}>
      <form onSubmit={(e) => { e.preventDefault(); gravar(); }} className="grid gap-4">
        <p className="text-sm text-[var(--pp-text-body)]">Lançada no PDV como <b className="font-semibold text-[var(--pp-text)]">{parcela.forma}</b>.</p>
        <div>
          <label htmlFor="corrigir-forma" className={CAMPO_LABEL_CLS}>Forma certa *</label>
          <select id="corrigir-forma" autoFocus value={formaId} onChange={(e) => setFormaId(e.target.value)} className={CAMPO_SELECT_CLS}>
            <option value="">Escolha</option>
            {opcoes.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="corrigir-motivo" className={CAMPO_LABEL_CLS}>Motivo *</label>
          <input id="corrigir-motivo" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} placeholder={`Pelo menos ${MOTIVO_MINIMO} letras`} className={CAMPO_INPUT_CLS} />
        </div>
        <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--pp-text-muted)]">
          <li>O valor e o total da venda não mudam. O caixa, os relatórios e o Financeiro passam a usar a forma certa.</li>
          <li>A correção fica no histórico, com seu nome, e não pode ser apagada.</li>
          {parcela.venda.comNota && <li className="font-semibold text-[var(--pp-danger)]">Esta venda tem nota fiscal, que continua com a forma antiga: avise o contador.</li>}
        </ul>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </PrimeModal>
  );
}
