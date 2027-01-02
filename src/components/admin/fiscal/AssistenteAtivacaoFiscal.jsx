// E9 parte 1 — assistente "Ativar nota fiscal" (topo da aba Emissão).
import { useState } from "react";
import { PrimeButton } from "../../Prime.jsx";
import { CLASSE_LINHA, CLASSE_LISTA, Situacao } from "../../Lista.jsx";


/**
 * @param {object} p
 * @param {object} p.resultado   passosAtivacao(...)
 * @param {(alvo:string)=>void} p.onIr  leva ao lugar do passo
 * @param {()=>Promise<{ok:boolean, erro?:string}>} p.onLigar  liga a homologação
 */
export const PALAVRA_PRODUCAO = "PRODUÇÃO";
const confere = (t) => String(t || "").trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === "PRODUCAO";

export default function AssistenteAtivacaoFiscal({ resultado, onIr, onLigar, producao = null, onLigarProducao = null }) {
  const [confirmando, setConfirmando] = useState(false);
  const [ligando, setLigando] = useState(false);
  const [msg, setMsg] = useState(null);
  const [palavra, setPalavra] = useState("");
  const [confirmandoProd, setConfirmandoProd] = useState(false);
  const { passos, prontos, ligada, feitos, total } = resultado;
  const proximo = passos.find((p) => !p.ok);

  async function ligar() {
    setLigando(true);
    const r = await onLigar();
    setLigando(false);
    setConfirmando(false);
    setMsg(r?.ok ? { ok: true, texto: "Emissão ligada em homologação. As vendas do caixa passam a gerar nota de teste (sem valor fiscal)." } : { ok: false, texto: r?.erro || "Não foi possível ligar." });
  }

  async function ligarProducao() {
    setLigando(true);
    const r = await onLigarProducao();
    setLigando(false);
    setConfirmandoProd(false);
    setPalavra("");
    setMsg(r?.ok ? { ok: true, texto: "Produção ligada: as próximas notas terão valor fiscal." } : { ok: false, texto: r?.erro || "Não foi possível ligar a produção." });
  }

  return (
    <section className="space-y-3" aria-labelledby="ativar-nota-titulo" data-testid="assistente-ativacao-fiscal">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ativar-nota-titulo" className="text-lg font-semibold text-[#012E46]">{ligada ? "Nota fiscal ativada" : "Ativar nota fiscal"}</h2>
        <span className="text-[13px] text-[var(--pp-text-muted)]">{feitos} de {total} passos</span>
      </div>
      <ol className={CLASSE_LISTA}>
        {passos.map((p) => {
          const atual = proximo?.id === p.id;
          return (
            <li key={p.id}>
              <div className={CLASSE_LINHA}>
                <div className="min-w-0 flex-[1_1_12rem]">
                  <p className="text-sm font-medium text-[var(--pp-text)]">{p.titulo}<span className="sr-only">{p.ok ? " — pronto" : " — pendente"}</span></p>
                  {(!p.ok || p.id === "teste") && <p className="text-[13px] text-[var(--pp-text-muted)]">{p.detalhe}</p>}
                  {!p.ok && p.lista?.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5" data-testid="lista-pendentes">
                      {p.lista.map((x) => (
                        <button key={x.id} type="button" onClick={() => onIr(p.alvo, p)}
                          className="min-h-9 rounded-full border border-[var(--pp-border)] bg-white px-3 text-xs text-[var(--pp-text-body)] hover:border-[#012E46]">
                          {x.nome} · <span className="text-[#012E46]">{x.pendencias.join(", ")}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {!p.ok && p.id !== "ligar" && p.destino && <p className="text-[13px] text-[var(--pp-text-muted)]">Destino: {p.destino}</p>}
                </div>
                <Situacao tom={p.ok ? "ok" : atual ? "destaque" : "neutro"}>{p.ok ? "Pronto" : atual ? "Próximo" : "Pendente"}</Situacao>
                {!p.ok && p.id !== "ligar" && <PrimeButton compacto variante={atual ? "blue" : "ghost"} onClick={() => onIr(p.alvo, p)}>{p.acao || "Fazer agora"}</PrimeButton>}
              </div>
              {p.id === "ligar" && !ligada && (
                <div className="px-4 pb-4">
                  {!confirmando ? (
                    <PrimeButton disabled={!prontos} onClick={() => setConfirmando(true)}>Ligar emissão em homologação</PrimeButton>
                  ) : (
                    <div role="alertdialog" aria-label="Confirmar ligar emissão" className="rounded-xl border border-[#F8D9A8] bg-[#FEF3E2] p-3">
                      <p className="text-[13px] font-semibold text-[var(--pp-text)]">Ligar a emissão em homologação?</p>
                      <p className="mt-0.5 text-xs text-[var(--pp-text-body)]">Cada venda finalizada no caixa vai gerar uma nota de TESTE na SEFAZ (sem valor fiscal). Dá para voltar para simulação no cadastro da empresa.</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <PrimeButton carregando={ligando} onClick={ligar}>{ligando ? "Ligando…" : "Sim, ligar"}</PrimeButton>
                        <PrimeButton variante="ghost" disabled={ligando} onClick={() => setConfirmando(false)}>Voltar</PrimeButton>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {ligada && producao && onLigarProducao && (
        <div className="rounded-xl border border-[#012E46] bg-white px-4 py-3" data-testid="passo-producao">
          <p className="text-[13px] font-semibold text-[var(--pp-text)]">9. Ligar em produção (nota com valor fiscal)</p>
          {producao.emProducao ? (
            <p className="text-xs font-semibold text-[var(--pp-success)]">Ligada em produção.</p>
          ) : producao.liberada ? (
            <p className="text-xs text-[var(--pp-text-muted)]">Homologação validada: pode ligar.</p>
          ) : (
            <>
              <p className="text-xs text-[var(--pp-text-muted)]">Antes de ligar, falta:</p>
              <ul className="mt-0.5 list-disc pl-4 text-xs text-[var(--pp-text-body)]">{producao.faltas.map((f) => <li key={f}>{f}</li>)}</ul>
            </>
          )}
          {!producao.emProducao && (
            !confirmandoProd ? (
              <PrimeButton className="mt-2" disabled={!producao.liberada} onClick={() => setConfirmandoProd(true)}>Ligar em produção</PrimeButton>
            ) : (
              <div role="alertdialog" aria-label="Confirmar ligar produção" className="mt-2 rounded-xl border border-[var(--pp-danger-border)] bg-[var(--pp-danger-soft)] p-3">
                <p className="text-[13px] font-semibold text-[var(--pp-danger)]">Atenção: a partir daqui as notas têm VALOR FISCAL.</p>
                <p className="mt-0.5 text-xs text-[var(--pp-text-body)]">Cada venda vai gerar uma nota de verdade na SEFAZ, com impostos. Confirme com o contador antes. Para confirmar, digite {PALAVRA_PRODUCAO}.</p>
                <input aria-label="Digite PRODUÇÃO para confirmar" value={palavra} onChange={(e) => setPalavra(e.target.value)} className="mt-2 min-h-10 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px]" />
                <div className="mt-2 flex flex-wrap gap-2">
                  <PrimeButton disabled={!confere(palavra)} carregando={ligando} onClick={ligarProducao}>{ligando ? "Ligando…" : "Ligar produção"}</PrimeButton>
                  <PrimeButton variante="ghost" disabled={ligando} onClick={() => { setConfirmandoProd(false); setPalavra(""); }}>Voltar</PrimeButton>
                </div>
              </div>
            )
          )}
        </div>
      )}
      {msg && <p role="status" className={`mt-2 text-xs font-semibold ${msg.ok ? "text-[var(--pp-success)]" : "text-[var(--pp-danger)]"}`}>{msg.texto}</p>}
      {!ligada && <p className="mt-3 text-xs text-[var(--pp-text-muted)]">Produção (nota com valor fiscal) só é liberada depois dos testes em homologação.</p>}
    </section>
  );
}
