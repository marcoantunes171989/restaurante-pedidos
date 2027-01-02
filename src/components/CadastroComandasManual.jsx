import { useMemo, useState } from "react";
import { BadgeCheck, Camera, ListPlus, Plus, Trash2, Check } from "lucide-react";
import LeitorComandaCamera from "./LeitorComandaCamera";
import { DIGITOS_PADRAO, FORMATO_COMANDA, MAX_DIGITOS_COMANDA, MAX_NUMERO_COMANDA, chaveComanda, codigosDaFaixa, extrairCodigoComanda, interpretarListaCodigos } from "../lib/comandaCadastro";

// ════════════════════════════════════════════════════════════════════════
//  Cadastrar comandas manualmente (Administrativo → Comandas). Para a loja que
//  já tem cartões de comanda próprios (impressos fora do sistema, com QR ou
//  código de barras): registra os códigos para o caixa/tablet aceitarem.
//
//   • Uma a uma: digita ou lê com a câmera (vários cartões em sequência);
//   • Faixa: do número X ao Y (ex.: 1 a 200 → HAM-000001 … HAM-000200);
//   • Lista: cola os códigos (um por linha, vírgula ou espaço).
//
//  Mostra antes o que é novo, o que já existe e o que não serve; grava só os
//  novos, pelo mesmo caminho do "Gerar comandas" (onGerar → tab_comandas).
// ════════════════════════════════════════════════════════════════════════

const MODOS = [
  { id: "uma", rotulo: "Uma a uma" },
  { id: "faixa", rotulo: "Faixa de números" },
  { id: "lista", rotulo: "Colar lista" },
];

export default function CadastroComandasManual({ prefixoLoja = "CMD", comandasRegistradas = [], onCadastrar }) {
  const prefixo = String(prefixoLoja || "CMD").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "CMD";
  const [modo, setModo] = useState("uma");
  const [pendentes, setPendentes] = useState([]); // modo "uma a uma"
  const [digitado, setDigitado] = useState("");
  const [erroUma, setErroUma] = useState("");
  const [de, setDe] = useState("1");
  const [ate, setAte] = useState("50");
  const [digitos, setDigitos] = useState(String(DIGITOS_PADRAO));
  const [lista, setLista] = useState("");
  const [cameraAberta, setCameraAberta] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [resultado, setResultado] = useState(null); // { ok, texto }

  // Compara por prefixo + número (sem zeros à esquerda): "HAM-0002" e "HAM-000002" são a mesma comanda.
  const existentes = useMemo(() => new Set((comandasRegistradas || []).map((c) => chaveComanda(c.codigo))), [comandasRegistradas]);

  const { candidatos, invalidos } = useMemo(() => {
    if (modo === "faixa") return { candidatos: codigosDaFaixa(prefixo, de, ate, digitos), invalidos: [] };
    if (modo === "lista") { const r = interpretarListaCodigos(lista, prefixo); return { candidatos: r.validos, invalidos: r.invalidos }; }
    return { candidatos: pendentes, invalidos: [] };
  }, [modo, prefixo, de, ate, digitos, lista, pendentes]);
  const novos = candidatos.filter((c) => !existentes.has(chaveComanda(c)));
  const repetidos = candidatos.filter((c) => existentes.has(chaveComanda(c)));
  const faixaGrande = modo === "faixa" && Number(ate) - Number(de) + 1 > 1000;

  function adicionarUma(texto) {
    const cod = extrairCodigoComanda(texto, prefixo);
    if (!FORMATO_COMANDA.test(cod) || chaveComanda(cod) === "" || !cod.startsWith(`${prefixo}-`)) {
      setErroUma(`"${texto}" não é uma comanda desta loja (use o número, de 1 a ${MAX_NUMERO_COMANDA}, ou ${prefixo}-000001).`);
      return;
    }
    setErroUma("");
    setPendentes((p) => (p.some((x) => chaveComanda(x) === chaveComanda(cod)) ? p : [...p, cod]));
    setDigitado("");
  }

  async function cadastrar() {
    if (!novos.length || salvando) return;
    setSalvando(true);
    setResultado(null);
    try {
      await onCadastrar?.(novos);
      setResultado({ ok: true, texto: `${novos.length} comanda(s) cadastrada(s)${repetidos.length ? ` · ${repetidos.length} já existia(m)` : ""}.` });
      setPendentes([]);
      setLista("");
    } catch {
      setResultado({ ok: false, texto: "Não foi possível cadastrar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  const campo = "min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-base font-semibold text-[var(--pp-text)] outline-none focus:border-[#012E46] sm:text-sm";
  const rotulo = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";

  return (
    <section className="rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5" data-testid="cadastro-comandas-manual">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-base font-semibold text-[var(--pp-text)]">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#012E46] text-white" aria-hidden="true"><ListPlus size={16} /></span>
            Cadastrar comandas manualmente
          </h3>
          <p className="mt-1 text-sm text-[var(--pp-text-muted)]">
            Para cartões de comanda que a loja já tem (com QR ou código de barras). Depois de cadastradas, o caixa e o tablet aceitam essas comandas.
          </p>
        </div>
        <span className="rounded-full bg-[var(--pp-bg)] px-3 py-1 text-xs font-semibold text-[var(--pp-text-body)]">Prefixo da loja: <b className="text-[#012E46]">{prefixo}-</b></span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-1 rounded-xl bg-[var(--pp-bg)] p-1 min-[360px]:grid-cols-3" role="tablist" aria-label="Como cadastrar">
        {MODOS.map((m) => (
          <button key={m.id} type="button" role="tab" aria-selected={modo === m.id} onClick={() => { setModo(m.id); setResultado(null); }}
            data-testid={`cadastro-modo-${m.id}`}
            className={`min-h-10 rounded-lg px-2 text-xs font-semibold sm:text-sm ${modo === m.id ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)]"}`}>
            {m.rotulo}
          </button>
        ))}
      </div>

      {modo === "uma" && (
        <div className="mt-4">
          <label className={rotulo} htmlFor="cadastro-uma">Código da comanda</label>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (digitado.trim()) adicionarUma(digitado); }}>
            <input id="cadastro-uma" value={digitado} onChange={(e) => setDigitado(e.target.value.toUpperCase().slice(0, 20))} placeholder={`Número (1 a ${MAX_NUMERO_COMANDA}) ou ${prefixo}-000001`}
              autoComplete="off" autoCapitalize="characters" enterKeyHint="done" data-testid="cadastro-uma-campo" className={`${campo} min-w-0 flex-1 uppercase tabular-nums`} />
            <button type="submit" disabled={!digitado.trim()} className="flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-[#012E46] px-3 text-sm font-semibold text-white disabled:opacity-45" data-testid="cadastro-uma-adicionar">
              <Plus size={16} aria-hidden="true" /> <span className="hidden sm:inline">Adicionar</span>
            </button>
            <button type="button" onClick={() => setCameraAberta(true)} aria-label="Ler cartões com a câmera" title="Ler cartões com a câmera"
              className="flex min-h-11 shrink-0 items-center gap-1 rounded-xl border-2 border-[#012E46] px-3 text-sm font-semibold text-[#012E46]" data-testid="cadastro-camera">
              <Camera size={16} aria-hidden="true" /> <span className="hidden sm:inline">Câmera</span>
            </button>
          </form>
          {erroUma && <p className="mt-1 text-xs font-semibold text-[var(--pp-danger)]" role="alert">{erroUma}</p>}
          <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Dica: com a câmera, aponte um cartão de cada vez — cada um lido entra na lista abaixo.</p>
        </div>
      )}

      {modo === "faixa" && (
        <div className="mt-4 grid grid-cols-3 gap-2">
          <label><span className={rotulo}>Do número</span><input value={de} onChange={(e) => setDe(e.target.value.replace(/\D/g, "").slice(0, MAX_DIGITOS_COMANDA))} inputMode="numeric" className={`${campo} tabular-nums`} data-testid="cadastro-faixa-de" /></label>
          <label><span className={rotulo}>Até o número</span><input value={ate} onChange={(e) => setAte(e.target.value.replace(/\D/g, "").slice(0, MAX_DIGITOS_COMANDA))} inputMode="numeric" className={`${campo} tabular-nums`} data-testid="cadastro-faixa-ate" /></label>
          <label><span className={rotulo}>Dígitos</span>
            <select value={digitos} onChange={(e) => setDigitos(e.target.value)} className={campo} data-testid="cadastro-faixa-digitos">
              {[4, 5, 6, 7, 8].map((d) => <option key={d} value={d} title={`${prefixo}-${"0".repeat(d - 1)}1`}>{d} dígitos</option>)}
            </select>
          </label>
          <p className="col-span-3 text-xs text-[var(--pp-text-muted)]">O número da comanda vai de 1 a {MAX_NUMERO_COMANDA} (até {MAX_DIGITOS_COMANDA} dígitos); os zeros à esquerda só enfeitam o código.</p>
          {faixaGrande && <p className="col-span-3 text-xs font-semibold text-[#012E46]">Até 1000 comandas por vez — a faixa foi limitada às 1000 primeiras.</p>}
        </div>
      )}

      {modo === "lista" && (
        <div className="mt-4">
          <label className={rotulo} htmlFor="cadastro-lista">Códigos (um por linha, vírgula ou espaço)</label>
          <textarea id="cadastro-lista" rows={5} value={lista} onChange={(e) => setLista(e.target.value)} placeholder={`${prefixo}-000101\n${prefixo}-000102\n103`}
            className="w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-base uppercase tabular-nums text-[var(--pp-text)] outline-none focus:border-[#012E46] sm:text-sm" data-testid="cadastro-lista-campo" />
          {invalidos.length > 0 && (
            <p className="mt-1 text-xs font-semibold text-[var(--pp-danger)]" role="alert" data-testid="cadastro-invalidos">
              Não servem ({invalidos.length}): {invalidos.slice(0, 8).join(", ")}{invalidos.length > 8 ? "…" : ""} — use {prefixo}-NÚMERO ou só o número.
            </p>
          )}
        </div>
      )}

      {/* Prévia */}
      <div className="mt-4 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3" aria-live="polite" data-testid="cadastro-previa">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-[#012E46] px-2 py-0.5 font-semibold text-white" data-testid="cadastro-qtd-novas">{novos.length} nova(s)</span>
          {repetidos.length > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 font-semibold text-[var(--pp-success)]"><BadgeCheck size={12} aria-hidden="true" /> {repetidos.length} já cadastrada(s)</span>}
          {modo === "faixa" && candidatos.length > 0 && <span className="text-[var(--pp-text-muted)]">{candidatos[0]} … {candidatos[candidatos.length - 1]}</span>}
        </div>
        {modo !== "faixa" && candidatos.length > 0 && (
          <div className="mt-2 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
            {candidatos.map((c) => (
              <span key={c} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${existentes.has(chaveComanda(c)) ? "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]" : "border-[#012E46]/30 bg-white text-[#012E46]"}`}>
                {c}{existentes.has(chaveComanda(c)) && <Check size={12} aria-hidden="true" />}
                {modo === "uma" && (
                  <button type="button" onClick={() => setPendentes((p) => p.filter((x) => x !== c))} aria-label={`Tirar ${c}`} className="text-[var(--pp-text-muted)] hover:text-[var(--pp-danger)]">
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
        {candidatos.length === 0 && <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Nada para cadastrar ainda.</p>}
      </div>

      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        {resultado ? (
          <p className={`text-sm font-semibold ${resultado.ok ? "text-[var(--pp-success)]" : "text-[var(--pp-danger)]"}`} role="status" data-testid="cadastro-resultado">{resultado.texto}</p>
        ) : <span />}
        <button type="button" onClick={cadastrar} disabled={!novos.length || salvando} data-testid="cadastro-salvar"
          className="min-h-11 rounded-xl bg-[#012E46] px-5 text-sm font-semibold text-white disabled:opacity-45">
          {salvando ? "Cadastrando…" : `Cadastrar ${novos.length || ""} comanda${novos.length === 1 ? "" : "s"}`.replace("  ", " ")}
        </button>
      </div>

      {cameraAberta && (
        <LeitorComandaCamera continuo prefixoLoja={prefixo} titulo="Ler cartões de comanda"
          onLido={(codigo) => adicionarUma(codigo)} onFechar={() => setCameraAberta(false)} />
      )}
    </section>
  );
}
