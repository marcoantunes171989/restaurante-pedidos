import { useEffect, useState } from "react";
import { CampoMoeda, PrimeButton } from "../Prime.jsx";
import { LinhaConfig } from "./LayoutConfig";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { buscarConfigDaQuebra, buscarQuebraDoCaixa, definirLimiteDaQuebra, htmlDaPromissoria, htmlDoTitulo, imprimirVia } from "../../lib/quebraDeCaixa.js";

const dia = (iso) => String(iso || "").slice(0, 10).split("-").reverse().join("/");
const ERRO_CLS = "text-[13px] font-semibold text-[#C81E4A]";

/** Parâmetro da empresa. Some quando o banco não tem a 416 ou a pessoa não é do financeiro. */
export function LimiteDeQuebra({ supabase, lojaId }) {
  const [salvo, setSalvo] = useState(undefined); // undefined = sem a linha na tela
  const [valor, setValor] = useState(null);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    buscarConfigDaQuebra(supabase, lojaId).then((c) => { if (ativo && c) { setSalvo(c.limite ?? null); setValor(c.limite ?? null); } }).catch(() => {});
    return () => { ativo = false; };
  }, [supabase, lojaId]);

  if (salvo === undefined) return null;

  async function gravar(limite) {
    if (gravando) return;
    setGravando(true); setErro("");
    try { const c = await definirLimiteDaQuebra(supabase, lojaId, limite); setSalvo(c.limite ?? null); setValor(c.limite ?? null); }
    catch { setErro("Não foi possível gravar o limite. Confira a internet e tente de novo."); }
    setGravando(false);
  }

  return (
    <LinhaConfig testid="regra-quebra" titulo="Limite de quebra de caixa" descricao="Falta acima deste valor vira título em nome do operador."
      detalhe={<>Na Conferência da Tesouraria, falta <strong>maior</strong> que o limite gera uma conta a receber pelo valor inteiro, com nota promissória para imprimir. Sem limite, nada é gerado.</>}>
      <p className="text-[13px] text-[var(--pp-text-muted)]">{salvo == null ? "Desligado." : `Ligado: falta acima de ${formatCurrency(salvo)} gera título.`}</p>
      <div className="flex flex-wrap items-end gap-2">
        <CampoMoeda modo="reais" rotulo="Limite (R$)" value={valor} onChange={setValor} />
        <PrimeButton className="min-h-11" disabled={valor == null || valor === salvo} carregando={gravando} onClick={() => gravar(valor)}>Gravar limite</PrimeButton>
        {salvo != null && <PrimeButton variante="ghost" className="min-h-11" disabled={gravando} onClick={() => gravar(null)}>Desligar</PrimeButton>}
      </div>
      {erro && <p role="alert" className={ERRO_CLS}>{erro}</p>}
    </LinhaConfig>
  );
}

/** No resultado da conferência: avisa antes de concluir e, depois, mostra o título com as vias. */
export function QuebraDoCaixa({ supabase, caixaId, conferido, diferenca }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [bloqueada, setBloqueada] = useState(false);

  useEffect(() => {
    let ativo = true;
    buscarQuebraDoCaixa(supabase, caixaId).then((d) => { if (ativo) { setDados(d || null); setErro(""); } })
      .catch(() => { if (ativo) setErro("Não foi possível consultar o título de quebra de caixa. Recarregue a página."); });
    return () => { ativo = false; };
  }, [supabase, caixaId, conferido]);

  if (erro) return <p role="alert" className={ERRO_CLS}>{erro}</p>;
  if (!dados) return null;
  // Depois de reaberta, o título cancelado da conclusão anterior já não vale.
  const t = !conferido && dados.titulo?.situacao === "cancelado" ? null : dados.titulo;
  const falta = -diferenca;

  if (!t) {
    if (conferido || dados.limite == null || !(falta > dados.limite)) return null;
    if (!dados.operador) return <p data-testid="quebra-aviso" className={ERRO_CLS}>Falta acima do limite, mas este caixa não tem operador identificado: nenhum título será gerado.</p>;
    return (
      <p data-testid="quebra-aviso" className="rounded-xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] px-4 py-3 text-sm text-[var(--pp-text)]">
        Falta de <b>{formatCurrency(falta)}</b>, acima do limite de {formatCurrency(dados.limite)}. Ao concluir, será gerado um título em nome de <b>{dados.operador}</b>.
      </p>
    );
  }

  if (t.situacao === "cancelado") return <p data-testid="quebra-cancelado" className="text-sm text-[var(--pp-text-muted)]">O título de quebra QC-{t.numero} deste caixa foi cancelado.</p>;
  const imprimir = (html) => setBloqueada(!imprimirVia(html));
  return (
    <section data-testid="quebra-titulo" aria-label="Título de quebra de caixa" className="overflow-hidden rounded-xl border border-[rgba(200,30,74,0.3)] bg-white">
      <h2 className="border-b border-[var(--pp-border)] px-4 py-3 text-sm font-semibold text-[#012E46]">Título de quebra de caixa · QC-{t.numero}</h2>
      <div className="space-y-3 p-4">
        <p className="text-sm text-[var(--pp-text-body)]">
          <b>{t.operador}</b> · <b className="tabular-nums">{formatCurrency(t.valor)}</b> · vence em {dia(t.vencimento)} · {t.situacao === "pago" ? "Recebido" : "A receber"}
        </p>
        <p className="text-xs text-[var(--pp-text-muted)]">Está em Financeiro › Contas a Receber, onde dá para mudar o vencimento e dar baixa.</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <PrimeButton className="min-h-11" onClick={() => imprimir(htmlDaPromissoria(t))}>Imprimir promissória</PrimeButton>
          <PrimeButton variante="ghost" className="min-h-11" onClick={() => imprimir(htmlDoTitulo(t))}>Imprimir título</PrimeButton>
        </div>
        {bloqueada && <p role="alert" className={ERRO_CLS}>O navegador bloqueou a janela de impressão. Libere pop-ups para este site.</p>}
      </div>
    </section>
  );
}
