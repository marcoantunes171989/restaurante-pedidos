import { useState, useEffect } from "react";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { reservarNumeroNfce, registrarNfceSimulada, fetchNfceEmitidas } from "../../lib/supabase";
import { percentualCadastroFiscal, rotuloAmbienteNfce, normalizarDocumentoFiscal } from "../../lib/emitenteFiscalService";
import { montarRascunhoNfce, preValidarNfce, montarChaveAcessoNfce, aammDe, emitirNfceSimulada, formatarChaveNfce } from "../../lib/nfceService";
import { rotuloFonteFiscal } from "../../lib/fiscalService";
import { EmptyState } from "../../components/Prime";
import DanfeNfceCupom from "../../components/admin/fiscal/DanfeNfceCupom.jsx";

// KPI da pré-validação (módulo — evita criar componente durante o render).
function NfceKpi({ rotulo, valor, tom }) {
  return (
    <div className="bg-white px-3 py-2.5">
      <p className="text-[11px] font-medium text-[#6B7280]">{rotulo}</p>
      <p className="text-[15px] font-semibold" style={{ color: tom || "#111111" }}>{valor}</p>
    </div>
  );
}

// Pré-validação NFC-e (VENDA → RESOLVER FISCAL PRODUTO → PRÉ-VALIDAÇÃO).
// SIMULAÇÃO: não emite, não assina, não contata a SEFAZ. Usa o emitente + a
// resolução fiscal do produto para apontar a aptidão e uma chave de EXEMPLO.
// Paleta oficial light (petróleo/laranja sobre branco).
export default function LojaNfcePreValidacao({ lojaInfo, produtos = [], importadas = [], ctxFiscalBase = {}, emitenteApi = null }) {
  const [emitente, setEmitente] = useState(undefined); // undefined=carregando, null=sem cadastro
  const [historico, setHistorico] = useState([]);
  const [emitindo, setEmitindo] = useState(false);
  const [erroEmissao, setErroEmissao] = useState("");
  const [cupom, setCupom] = useState(null); // nota selecionada para o cupom DANFE
  useEffect(() => {
    let vivo = true;
    (async () => { let d = null; try { d = await emitenteApi.fetch(lojaInfo?.id); } catch { /* migration 107 pendente */ } if (vivo) setEmitente(d); })();
    return () => { vivo = false; };
  }, [emitenteApi, lojaInfo?.id]);
  useEffect(() => {
    let vivo = true;
    (async () => { let h = []; try { h = await fetchNfceEmitidas(lojaInfo?.id); } catch { /* migration 117 pendente */ } if (vivo) setHistorico(h); })();
    return () => { vivo = false; };
  }, [lojaInfo?.id]);

  const documento = normalizarDocumentoFiscal(lojaInfo?.documento || "");
  const ctxFiscal = { ...ctxFiscalBase, lojaFiscalRegras: importadas };
  // Venda simulada: produtos vinculados a uma config fiscal (ou os primeiros).
  const vinculados = produtos.filter((p) => p.lojaFiscalRegraId);
  const amostra = (vinculados.length ? vinculados : produtos).slice(0, 15);
  const venda = { itens: amostra.map((p) => ({ produto: p, quantidade: 1 })), numero: 1 };
  const rascunho = montarRascunhoNfce({ emitente, documento, venda, ctxFiscal });
  const pv = preValidarNfce(rascunho);
  const pct = percentualCadastroFiscal(emitente, documento);
  const itensOk = rascunho.itens.filter((it) => it.pendencias.length === 0).length;
  const chave = (emitente && emitente.uf)
    ? montarChaveAcessoNfce({ uf: emitente.uf, aamm: aammDe(), cnpj: documento, serie: emitente.nfceSerie || 1, numero: 1, cNF: "00000001" })
    : { chave: null, erro: "Complete o emitente (UF e CNPJ) para simular a chave." };

  // Emissão SIMULADA: numeração atômica no banco → documento/chave/protocolo/QR
  // (puro) → registro no histórico. Nunca contata a SEFAZ nem tem valor fiscal.
  async function emitir() {
    if (emitindo) return;
    setErroEmissao("");
    setEmitindo(true);
    try {
      const { numero, serie, ambiente } = await reservarNumeroNfce(lojaInfo?.id);
      const emi = { ...emitente, nfceSerie: serie, nfceAmbiente: ambiente };
      const res = emitirNfceSimulada({ emitente: emi, documento, venda, numero, ctxFiscal });
      if (!res.ok) throw new Error(res.erro || "Não foi possível emitir a simulação.");
      const nota = {
        ambiente: res.ambiente, serie: res.serie, numero: res.numero, chave: res.chave,
        protocolo: res.autorizacao?.nProt, status: res.autorizacao?.status,
        valorTotal: res.totais?.vNF ?? 0, qtdItens: res.totais?.qtdItens ?? 0,
        qrUrl: res.qrUrl, documento: res.documento, emitidaEm: new Date().toISOString(),
      };
      try {
        await registrarNfceSimulada(lojaInfo?.id, nota);
        const h = await fetchNfceEmitidas(lojaInfo?.id);
        setHistorico(h);
      } catch (e) {
        // Migration 117 pendente: mostra o cupom mesmo sem persistir (aviso).
        if (e?.code === "MIGRACAO_PENDENTE" || e?.code === "42883") {
          setErroEmissao("Emissão gerada em memória — instale a migration 117 para guardar o histórico.");
        } else { throw e; }
      }
      setCupom(nota);
    } catch (e) {
      setErroEmissao(e?.code === "SEM_EMITENTE"
        ? "Cadastre o emitente fiscal (Configurações › Dados da Empresa) antes de emitir."
        : (e?.message || "Falha ao emitir a NFC-e simulada."));
    } finally {
      setEmitindo(false);
    }
  }

  if (emitente === undefined) return <div className="rounded-2xl border border-[#D1D5DB] bg-white p-8 text-center text-sm text-[#6B7280]" style={{ fontFamily: "Inter, sans-serif" }}>Carregando emitente…</div>;

  const barraPct = pct >= 100 ? "#2F9E52" : pct >= 60 ? "#F38525" : "#C81E4A";

  return (
    <div className="space-y-3">
      {/* Aviso de simulação — nunca deve parecer autorização fiscal */}
      <div className="rounded-2xl border border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.08)] px-4 py-2.5">
        <p className="text-[13px] font-semibold text-[var(--pp-laranja)]">SIMULAÇÃO — SEM VALIDADE FISCAL</p>
        <p className="text-[12px] text-[#6B7280]">Conferência estrutural interna. Não emite, não assina e não contata a SEFAZ.</p>
      </div>

      {/* Cabeçalho + situação */}
      <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="text-base font-semibold tracking-tight text-[#012E46]">Pré-validação NFC-e</h3>
            <p className="text-[12px] text-[#6B7280]">Venda simulada → resolução fiscal do produto → aptidão para emissão futura.</p></div>
          <span className={`rounded-full border px-3 py-1 text-[12px] font-semibold ${pv.apto ? "border-[rgba(47,158,82,0.35)] bg-[rgba(47,158,82,0.1)] text-[#2F9E52]" : "border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.1)] text-[#F38525]"}`}>{pv.apto ? "✔ Apto (simulação)" : "⚠ Pendências"}</span>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-[var(--pp-border)] sm:grid-cols-4 sm:divide-x sm:divide-[var(--pp-border)]">
          <NfceKpi rotulo="Ambiente" valor={rotuloAmbienteNfce(pv.ambiente)} tom="#012E46" />
          <NfceKpi rotulo="Série NFC-e" valor={rascunho.serie} />
          <NfceKpi rotulo="Cadastro fiscal" valor={`${pct}%`} tom={barraPct} />
          <NfceKpi rotulo="Pendências emitente" valor={pv.pendenciasEmitente.length} tom={pv.pendenciasEmitente.length ? "#C81E4A" : "#2F9E52"} />
        </div>

        {/* Barra de completude */}
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between text-[11px] text-[#6B7280]"><span>Emitente {emitente ? (pv.pendenciasEmitente.length ? "incompleto" : "completo") : "não cadastrado"}</span><span>{itensOk}/{rascunho.totais.qtdItens} itens OK</span></div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB]"><div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: barraPct }} /></div>
        </div>

        {!emitente && <p className="mt-3 rounded-xl border border-[rgba(243,133,37,0.35)] bg-[rgba(243,133,37,0.07)] px-3 py-2 text-[12px] font-semibold text-[var(--pp-laranja)]">Cadastro fiscal do emitente pendente — abra <b>Configurações › Dados da Empresa</b>.</p>}
        {pv.pendenciasEmitente.length > 0 && (
          <div className="mt-3">
            <p className="text-[12px] font-semibold text-[#111111]">Pendências do emitente</p>
            <div className="mt-1 flex flex-wrap gap-1.5">{pv.pendenciasEmitente.map((p) => <span key={p} className="rounded-full border border-[rgba(200,30,74,0.25)] bg-[rgba(200,30,74,0.06)] px-2 py-0.5 text-[11px] font-semibold text-[#C81E4A]">{p}</span>)}</div>
          </div>
        )}
      </div>

      {/* Itens da venda simulada */}
      <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
        <h4 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-[#012E46]">Itens (amostra) — resolução fiscal</h4>
        {rascunho.itens.length === 0 ? (
          <EmptyState titulo="Sem produtos" dica="Cadastre produtos e vincule uma configuração fiscal (aba Produtos)." />
        ) : (
          <div className="space-y-2">
            {rascunho.itens.map((it) => (
              <div key={it.seq} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-[13px] text-[#6B7280]">
                <span className="min-w-[140px] flex-1 truncate font-semibold text-[#111111]">{it.nome}</span>
                <span>{formatCurrency(it.valorTotal)}</span>
                <span className="rounded-full border border-[#D1D5DB] bg-white px-2 py-0.5 text-[11px] text-[#012E46]">{rotuloFonteFiscal(it.fiscal.fonte)}</span>
                {it.pendencias.length === 0
                  ? <span className="rounded-full bg-[rgba(47,158,82,0.12)] px-2 py-0.5 text-[11px] font-semibold text-[#2F9E52]">OK</span>
                  : <span className="rounded-full bg-[rgba(200,30,74,0.08)] px-2 py-0.5 text-[11px] font-semibold text-[#C81E4A]">{it.pendencias.join(" · ")}</span>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Chave de acesso (exemplo, simulada) */}
      <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
        <h4 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-[#012E46]">Chave de acesso (simulada)</h4>
        {chave.chave ? (
          <>
            <p className="break-all rounded-xl border border-[#D1D5DB] bg-[#F9FAFB] px-3 py-2 font-mono text-[13px] text-[#012E46]">{chave.chave}</p>
            <p className="mt-1.5 text-[11px] font-semibold text-[var(--pp-laranja)]">Chave gerada apenas para validação estrutural interna. Não autorizada pela SEFAZ.</p>
            <p className="mt-0.5 text-[11px] text-[#6B7280]">44 dígitos · modelo 65 · número/cNF simulados (a numeração real vem na fase de emissão).</p>
          </>
        ) : (
          <p className="rounded-xl border border-[rgba(243,133,37,0.35)] bg-[rgba(243,133,37,0.07)] px-3 py-2 text-[12px] font-semibold text-[var(--pp-laranja)]">{chave.erro}</p>
        )}
      </div>

      {/* Emissão simulada — numera, autoriza (fake) e gera o cupom */}
      <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-[13px] font-semibold uppercase tracking-wide text-[#012E46]">Emitir NFC-e (simulação)</h4>
            <p className="text-[12px] text-[#6B7280]">Numera a nota, gera a chave definitiva, simula a autorização e monta o cupom. Sem SEFAZ, sem valor fiscal.</p>
          </div>
          <button
            type="button" onClick={emitir} disabled={!pv.apto || emitindo}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50"
            style={{ background: "#012E46", color: "#FFFFFF" }}
            title={pv.apto ? "Emitir NFC-e simulada" : "Resolva as pendências antes de emitir"}>
            {emitindo ? "Emitindo…" : "Emitir simulação"}
          </button>
        </div>
        {!pv.apto && <p className="rounded-xl border border-[rgba(243,133,37,0.35)] bg-[rgba(243,133,37,0.07)] px-3 py-2 text-[12px] font-semibold text-[var(--pp-laranja)]">Resolva as pendências acima para habilitar a emissão simulada.</p>}
        {erroEmissao && <p className="mt-2 rounded-xl border border-[rgba(200,30,74,0.25)] bg-[rgba(200,30,74,0.06)] px-3 py-2 text-[12px] font-semibold text-[#C81E4A]">{erroEmissao}</p>}

        {historico.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-[12px] font-semibold text-[#111111]">Notas emitidas (simulação) · {historico.length}</p>
            <div className="space-y-2">
              {historico.map((n) => (
                <button key={n.id ?? n.chave} type="button" onClick={() => setCupom(n)}
                  className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-left text-[13px] text-[#6B7280] transition hover:border-[#012E46]">
                  <span className="rounded-full bg-[rgba(1,46,70,0.08)] px-2 py-0.5 text-[11px] font-semibold text-[#012E46]">Nº {n.numero}/{n.serie}</span>
                  <span className="min-w-[120px] flex-1 truncate font-mono text-[11px] text-[#111111]">{formatarChaveNfce(n.chave)}</span>
                  <span>{formatCurrency(n.valorTotal)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${n.status === "autorizada" ? "bg-[rgba(47,158,82,0.12)] text-[#2F9E52]" : "bg-[rgba(200,30,74,0.08)] text-[#C81E4A]"}`}>{n.status === "autorizada" ? "✔ Autorizada" : "Rejeitada"}</span>
                  <span className="text-[11px] text-[#012E46]">Ver cupom →</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {cupom && <DanfeNfceCupom nota={cupom} emitente={emitente} lojaInfo={lojaInfo} onFechar={() => setCupom(null)} />}
    </div>
  );
}
