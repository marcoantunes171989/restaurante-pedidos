import { PrimeButton } from "../../components/Prime.jsx";
import { useState, useEffect } from "react";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { reservarNumeroNfce, registrarNfceSimulada, fetchNfceEmitidas } from "../../lib/supabase";
import { percentualCadastroFiscal, rotuloAmbienteNfce, normalizarDocumentoFiscal } from "../../lib/emitenteFiscalService";
import { montarRascunhoNfce, preValidarNfce, montarChaveAcessoNfce, aammDe, emitirNfceSimulada, formatarChaveNfce } from "../../lib/nfceService";
import { rotuloFonteFiscal } from "../../lib/fiscalService";
import { EmptyState } from "../../components/Prime";
import { AcaoDaLinha, CLASSE_LINHA, CLASSE_LISTA, Numeros, Situacao } from "../../components/Lista.jsx";
import { CarregandoTexto } from "../../components/Estados.jsx";
import DanfeNfceCupom from "../../components/admin/fiscal/DanfeNfceCupom.jsx";

const TITULO = "text-lg font-semibold text-[#012E46]";
const APOIO = "text-[13px] text-[var(--pp-text-muted)]";

// Pré-validação NFC-e (VENDA → RESOLVER FISCAL PRODUTO → PRÉ-VALIDAÇÃO).
// SIMULAÇÃO: não emite, não assina, não contata a SEFAZ. Usa o emitente + a
// resolução fiscal do produto para apontar a aptidão e uma chave de EXEMPLO.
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
        ? "Cadastre o emitente fiscal (Parâmetros › Dados da Empresa) antes de emitir."
        : (e?.message || "Falha ao emitir a NFC-e simulada."));
    } finally {
      setEmitindo(false);
    }
  }

  if (emitente === undefined) return <CarregandoTexto rotulo="Carregando emitente…" />;

  return (
    <div className="space-y-6">
      <div role="status">
        <Situacao tom={pv.apto ? "ok" : "destaque"}><b className="text-[15px] font-semibold text-[#012E46]">{pv.apto ? "Pronto para simular" : "Há pendências antes de simular"}</b></Situacao>
        <p className={`mt-1 ${APOIO}`}><b className="font-semibold text-[var(--pp-text)]">Simulação, sem validade fiscal.</b> Nada é assinado nem enviado à SEFAZ.</p>
      </div>

      <Numeros rotulo="Pré-validação da NFC-e" itens={[
        { rotulo: "Cadastro fiscal", valor: `${pct}%`, apoio: !emitente ? "emitente não cadastrado" : pv.pendenciasEmitente.length ? "emitente incompleto" : "emitente completo" },
        { rotulo: "Itens prontos", valor: `${itensOk} de ${rascunho.totais.qtdItens}` },
        { rotulo: "Ambiente", valor: rotuloAmbienteNfce(pv.ambiente), apoio: `série ${rascunho.serie}` },
      ]} />

      {(!emitente || pv.pendenciasEmitente.length > 0) && (
        <section className="space-y-2">
          <h2 className={TITULO}>Falta no cadastro da empresa</h2>
          <p className="text-sm text-[var(--pp-text)]">{pv.pendenciasEmitente.length ? `${pv.pendenciasEmitente.join(", ")}.` : "Cadastro fiscal do emitente."}</p>
          <p className={APOIO}>Preencha em Parâmetros › Dados da Empresa.</p>
        </section>
      )}

      <section className="space-y-3">
        <h2 className={TITULO}>Itens da amostra</h2>
        {rascunho.itens.length === 0 ? (
          <EmptyState titulo="Sem produtos" dica="Cadastre produtos e vincule uma regra fiscal em Parâmetros › Tributação." />
        ) : (
          <ul className={CLASSE_LISTA}>
            {rascunho.itens.map((it) => (
              <li key={it.seq} className={CLASSE_LINHA}>
                <div className="min-w-0 flex-[1_1_16rem] max-sm:basis-full">
                  <p className="break-words text-sm font-medium text-[var(--pp-text)]">{it.nome}</p>
                  <p className={APOIO}>{it.pendencias.length ? <span className="font-semibold text-[#8A5200]">Falta: {it.pendencias.join(", ")}</span> : rotuloFonteFiscal(it.fiscal.fonte)}</p>
                </div>
                <div className="sm:w-28"><Situacao tom={it.pendencias.length ? "destaque" : "ok"}>{it.pendencias.length ? "Pendente" : "Pronto"}</Situacao></div>
                <span className="ml-auto text-sm font-semibold tabular-nums text-[#012E46] sm:w-24 sm:text-right">{formatCurrency(it.valorTotal)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className={TITULO}>Chave de acesso de exemplo</h2>
        {chave.chave ? (
          <>
            <p className="break-all text-sm tabular-nums text-[var(--pp-text)]">{chave.chave}</p>
            <p className={APOIO}>Serve só para conferir o formato. A SEFAZ não autorizou esta chave.</p>
          </>
        ) : <p className="text-sm font-semibold text-[#8A5200]">{chave.erro}</p>}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-[1_1_16rem]">
            <h2 className={TITULO}>Emitir a simulação</h2>
            <p className={APOIO}>{pv.apto ? "Numera a nota, gera a chave e monta o cupom de exemplo." : "Resolva as pendências para liberar a simulação."}</p>
          </div>
          <PrimeButton onClick={emitir} disabled={!pv.apto} carregando={emitindo}>{emitindo ? "Emitindo…" : "Emitir simulação"}</PrimeButton>
        </div>
        {erroEmissao && <p role="alert" className="text-sm font-semibold text-[var(--pp-danger)]">{erroEmissao}</p>}
        {historico.length > 0 && (
          <ul className={CLASSE_LISTA} aria-label="Notas simuladas">
            {historico.map((n) => (
              <li key={n.id ?? n.chave} className={CLASSE_LINHA}>
                <div className="min-w-0 flex-[1_1_16rem] max-sm:basis-full">
                  <p className="text-sm font-medium text-[var(--pp-text)]">Nº {n.numero}, série {n.serie}</p>
                  <p className={`break-words tabular-nums ${APOIO}`}>{formatarChaveNfce(n.chave)}</p>
                </div>
                <Situacao tom={n.status === "autorizada" ? "ok" : "erro"}>{n.status === "autorizada" ? "Autorizada" : "Rejeitada"}</Situacao>
                <span className="ml-auto text-sm font-semibold tabular-nums text-[#012E46] sm:w-24 sm:text-right">{formatCurrency(n.valorTotal)}</span>
                <AcaoDaLinha onClick={() => setCupom(n)} aria-label={`Ver cupom da nota ${n.numero}`}>Ver cupom</AcaoDaLinha>
              </li>
            ))}
          </ul>
        )}
      </section>

      {cupom && <DanfeNfceCupom nota={cupom} emitente={emitente} lojaInfo={lojaInfo} onFechar={() => setCupom(null)} />}
    </div>
  );
}
