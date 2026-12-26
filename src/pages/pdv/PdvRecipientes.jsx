// Pacotes externos
import { useState } from "react";

// Bibliotecas compartilhadas
import {
  excluirRecipiente,
  exigeEscolhaDoPrato,
  listarRecipientes,
  recipienteAtivo,
  salvarRecipiente,
  selecionarRecipiente,
} from "../../lib/balanca/recipientes";

// ════════════════════════════════════════════════════════════════════════
//  Tipos de prato / recipiente: escolher na pesagem e cadastrar na
//  configuração da balança.
// ════════════════════════════════════════════════════════════════════════

const gramas = (kg) => `${Math.round((Number(kg) || 0) * 1000)} g`;
const foco = "outline-none focus-visible:ring-2 focus-visible:ring-[#012E46]/30";
const campo = `min-h-11 rounded-lg border border-[var(--pp-border)] bg-white px-3 text-base font-semibold text-[var(--pp-text)] focus:border-[#012E46] sm:text-sm ${foco}`;
const botao = `min-h-11 rounded-lg border border-[var(--pp-border)] bg-white px-3 text-xs font-semibold text-[#012E46] disabled:opacity-45 ${foco}`;

/** Botões de escolha do prato na pesagem. Sem nenhum tipo cadastrado, não aparece. */
export function SeletorRecipiente({ config, onMudar, desabilitado = false, pendente = false }) {
  const lista = listarRecipientes(config);
  if (!lista.length) return null;
  // Escolha pendente: nada fica marcado, nem o que o cliente anterior usou.
  const ativo = pendente ? null : recipienteAtivo(config);
  const semTara = !pendente && !(Number(config.taraKg) > 0);
  const chip = (marcado) => `min-h-11 rounded-full border px-3 text-xs font-semibold disabled:opacity-45 ${foco} ${marcado ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`;
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Tipo de prato (tara)" data-testid="seletor-recipiente" data-teclas-livres>
      {lista.map((r) => (
        <button key={r.id} type="button" disabled={desabilitado} aria-pressed={ativo?.id === r.id} data-testid={`recipiente-${r.id}`}
          onClick={() => onMudar(selecionarRecipiente(config, r.id))} className={chip(ativo?.id === r.id)}>
          {r.nome} · {gramas(r.taraKg)}
        </button>
      ))}
      <button type="button" disabled={desabilitado} aria-pressed={semTara} onClick={() => onMudar(selecionarRecipiente(config, null))} className={chip(semTara)}>Sem tara</button>
      {!ativo && !semTara && !pendente && <span className="text-xs font-semibold text-[var(--pp-text-muted)]">Tara avulsa · {gramas(config.taraKg)}</span>}
    </div>
  );
}

/** Tara do cliente atual em destaque (só quando há mais de um tipo de prato para escolher). */
export function TaraEmDestaque({ config, pendente = false }) {
  if (!exigeEscolhaDoPrato(config)) return null;
  const nome = recipienteAtivo(config)?.nome || (Number(config.taraKg) > 0 ? "Tara avulsa" : "Sem tara");
  return (
    <p className={`mb-1.5 rounded-lg border-2 px-3 py-1.5 text-base font-semibold tabular-nums ${pendente ? "border-[#F38525] bg-[#FFFBEB] text-[#012E46]" : "border-[#012E46] bg-[#EEF4F7] text-[#012E46]"}`}
      role="status" data-testid="tara-destaque">
      {pendente ? "Escolha o prato deste cliente" : `Tara: ${nome} · ${gramas(config.taraKg)}`}
    </p>
  );
}

const VAZIO = { id: null, nome: "", gramas: "" };

/** Cadastro na configuração. `lerDaBalanca` devolve o peso parado em kg (ou null se não conseguiu ler). */
export function CadastroRecipientes({ config, onMudar, lerDaBalanca }) {
  const [form, setForm] = useState(VAZIO);
  const [erro, setErro] = useState("");
  const [excluindo, setExcluindo] = useState(null);
  const lista = listarRecipientes(config);
  const ativo = recipienteAtivo(config);

  function limpar() { setForm(VAZIO); setErro(""); }
  function gravar() {
    const r = salvarRecipiente(config, { id: form.id, nome: form.nome, gramas: form.gramas === "" ? NaN : Number(form.gramas) });
    if (!r.ok) { setErro(r.erro); return; }
    onMudar(r.mudancas);
    limpar();
  }
  const enter = (e) => { if (e.key === "Enter") { e.preventDefault(); gravar(); } };
  async function ler() {
    const kg = await lerDaBalanca?.();
    if (kg > 0) { setForm((f) => ({ ...f, gramas: String(Math.round(kg * 1000)) })); setErro(""); }
    else if (kg === 0) setErro("A balança está vazia: ponha o prato vazio nela.");
  }

  return (
    <div className="rounded-xl border border-[var(--pp-border)] p-3" data-testid="cadastro-recipientes">
      <p className="text-[13px] font-semibold text-[var(--pp-text)]">Tipos de prato e recipiente</p>
      <p className="text-xs text-[var(--pp-text-muted)]">Cadastre o peso de cada prato vazio e escolha na hora de pesar.</p>

      {lista.length > 0 && (
        <ul className="mt-2 divide-y divide-[var(--pp-border)]">
          {lista.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-1.5 py-1.5" data-testid="linha-recipiente">
              <span className="min-w-0 flex-[1_1_9rem] pp-cabe text-sm font-semibold text-[var(--pp-text)]">
                {r.nome} · {gramas(r.taraKg)}{ativo?.id === r.id && <span className="ml-1.5 text-xs text-[#1F7A3D]">em uso</span>}
              </span>
              {excluindo === r.id ? (
                <>
                  <button type="button" onClick={() => { onMudar(excluirRecipiente(config, r.id)); setExcluindo(null); if (form.id === r.id) limpar(); }}
                    className={`${botao} !text-[var(--pp-danger)]`} data-testid="confirmar-exclusao">Confirmar exclusão</button>
                  <button type="button" onClick={() => setExcluindo(null)} className={botao}>Manter</button>
                </>
              ) : (
                <>
                  <button type="button" disabled={ativo?.id === r.id} onClick={() => onMudar(selecionarRecipiente(config, r.id))} className={botao} aria-label={`Usar ${r.nome}`}>Usar</button>
                  <button type="button" onClick={() => { setForm({ id: r.id, nome: r.nome, gramas: String(Math.round(r.taraKg * 1000)) }); setErro(""); }} className={botao} aria-label={`Editar ${r.nome}`}>Editar</button>
                  <button type="button" onClick={() => setExcluindo(r.id)} className={botao} aria-label={`Excluir ${r.nome}`}>Excluir</button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 flex flex-wrap gap-1.5">
        <input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value.slice(0, 40) })} onKeyDown={enter}
          placeholder="Nome (ex.: Prato raso)" aria-label="Nome do prato" data-testid="recipiente-nome" className={`${campo} min-w-0 flex-[1_1_10rem]`} />
        <input value={form.gramas} onChange={(e) => setForm({ ...form, gramas: e.target.value.replace(/\D/g, "").slice(0, 4) })} onKeyDown={enter}
          placeholder="Gramas" inputMode="numeric" aria-label="Peso do prato vazio em gramas" data-testid="recipiente-gramas" className={`${campo} w-24 text-right tabular-nums`} />
        <button type="button" onClick={ler} className={botao} data-testid="recipiente-ler">Ler da balança</button>
        <button type="button" onClick={gravar} className={`min-h-11 rounded-lg bg-[#012E46] px-3 text-xs font-semibold text-white ${foco}`} data-testid="recipiente-salvar">
          {form.id ? "Salvar alteração" : "Adicionar"}
        </button>
        {(form.id || form.nome || form.gramas) && <button type="button" onClick={limpar} className={botao}>Cancelar</button>}
      </div>
      {erro && <p className="mt-1.5 text-xs font-semibold text-[var(--pp-danger)]" role="alert">{erro}</p>}
    </div>
  );
}
