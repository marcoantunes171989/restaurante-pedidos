// Data da compra parcelada (migration 407): o campo da conta nova e a correção ao editar uma parcela.
import { useState } from "react";
import { CAMPO_INPUT_CLS, CampoRotulado, CampoTexto, PrimeButton, PrimeModal } from "../../Prime.jsx";
import { MOTIVO_CANCELAMENTO_MINIMO, motivoDaRecusa, motivoDeCancelamentoValido } from "../../../lib/financeiro.js";
import { conferirDataDaCompra } from "../../../lib/fornecedores.js";
import { corrigirDataDaCompra } from "../../../lib/fornecedoresApi.js";

const NOTA = "mt-1 text-[12px]";
const APAGADO = "text-[var(--pp-text-muted)]";

export function CampoDataDaCompra({ valor, onMudar, hoje, primeiroVencimento = "" }) {
  const { erro, aviso } = conferirDataDaCompra(valor, hoje, primeiroVencimento);
  return (
    <CampoRotulado rotulo="Data da compra *" className="sm:col-span-2">
      <input type="date" max={hoje} value={valor || ""} data-testid="data-da-compra" onChange={(e) => onMudar(e.target.value)} className={CAMPO_INPUT_CLS} />
      <p className={`${NOTA} ${APAGADO}`}>O dia em que você comprou. A despesa conta no mês em que cada parcela for paga.</p>
      {erro && <p role="alert" className={`${NOTA} font-semibold text-[var(--pp-danger)]`}>{erro}</p>}
      {aviso && <p role="status" className={`${NOTA} font-semibold text-[#012E46]`}>{aviso}</p>}
    </CampoRotulado>
  );
}

export function DataDaCompraDaParcela({ lojaId, serieId, data, hoje, onSalva }) {
  const [aberta, setAberta] = useState(false);
  return (
    <div className="text-sm text-[var(--pp-text-body)] sm:col-span-2">
      {data ? `Comprado em ${data.split("-").reverse().join("/")}` : "Data da compra não informada"} ·{" "}
      <button type="button" onClick={() => setAberta(true)} className="pp-controle-livre min-h-11 font-semibold text-[#012E46] underline underline-offset-2">{data ? "Corrigir" : "Informar"}</button>
      {aberta && <JanelaDaData lojaId={lojaId} serieId={serieId} atual={data} hoje={hoje} onFechar={() => setAberta(false)} onSalva={(nova) => { setAberta(false); onSalva(nova); }} />}
    </div>
  );
}

function JanelaDaData({ lojaId, serieId, atual, hoje, onFechar, onSalva }) {
  const [data, setData] = useState(atual || "");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (atual && data === atual) return onFechar();
    const falta = conferirDataDaCompra(data, hoje).erro
      || (atual && !motivoDeCancelamentoValido(motivo) ? `Escreva o motivo para trocar a data da compra (pelo menos ${MOTIVO_CANCELAMENTO_MINIMO} letras).` : "");
    if (falta) return setErro(falta);
    setSalvando(true); setErro("");
    try { await corrigirDataDaCompra(lojaId, serieId, data, atual ? motivo.trim() : null); return onSalva(data); }
    catch (e) {
      // Sem data nesta tela, mas o banco pediu motivo: ela foi informada em outro lugar depois que a página abriu.
      const jaInformada = !atual && String(e?.message).includes("serie_motivo_da_data");
      setErro(jaInformada ? "Outra pessoa já informou a data desta compra. Recarregue a página." : motivoDaRecusa(e, "Não foi possível salvar a data da compra. Tente de novo."));
    }
    return setSalvando(false);
  }
  return (
    <PrimeModal titulo={atual ? "Corrigir data da compra" : "Informar data da compra"} maxWidth="max-w-md" onFechar={() => { if (!salvando) onFechar(); }}
      footer={<>
        {erro && <p role="alert" className="w-full rounded-xl border border-[rgba(220,38,38,0.3)] bg-[rgba(220,38,38,0.08)] px-3 py-2 text-[13px] font-semibold text-[var(--pp-danger-text)]">{erro}</p>}
        <PrimeButton variante="ghost" onClick={onFechar} disabled={salvando}>Voltar</PrimeButton>
        <PrimeButton onClick={salvar} carregando={salvando}>Salvar data</PrimeButton>
      </>}>
      <div className="space-y-3">
        <p className="text-sm leading-6 text-[var(--pp-text-body)]">Vale para a compra inteira. As parcelas não mudam, nem as já pagas.</p>
        <CampoTexto rotulo="Data da compra *" type="date" autoFocus max={hoje} value={data} onChange={(e) => { setData(e.target.value); setErro(""); }} />
        {atual && (
          <div>
            <CampoTexto rotulo="Motivo da alteração *" value={motivo} maxLength={300} placeholder={`Pelo menos ${MOTIVO_CANCELAMENTO_MINIMO} letras`} onChange={(e) => { setMotivo(e.target.value); setErro(""); }} />
            <p className={`${NOTA} ${APAGADO}`}>O motivo fica na Auditoria.</p>
          </div>
        )}
      </div>
    </PrimeModal>
  );
}
