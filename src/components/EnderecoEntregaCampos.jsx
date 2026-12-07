// Endereço de entrega no cardápio público (só quando a loja pede). O código IBGE vem do CEP e não aparece para o cliente.
// Visual "Premium": usa as classes do escopo .cx (src/styles/cardapio-premium.css).
import { useState } from "react";
import { buscarEnderecoPorCep } from "../lib/fiscal/cep";

export default function EnderecoEntregaCampos({ valor, onChange, salvar = false, onSalvar }) {
  const [cep, setCep] = useState({ buscando: false, erro: "" });

  // Trocar cidade ou UF à mão invalida o código IBGE que veio do CEP.
  const muda = (k, v) => onChange((a) => ({ ...a, [k]: v, ...(k === "xMun" || k === "UF" ? { cMun: "" } : {}) }));

  async function buscar() {
    setCep({ buscando: true, erro: "" });
    const r = await buscarEnderecoPorCep(valor.CEP);
    if (!r.ok) { setCep({ buscando: false, erro: r.erro }); return; }
    setCep({ buscando: false, erro: "" });
    onChange((a) => ({ ...a, ...Object.fromEntries(Object.entries(r.ender).filter(([, v]) => v)), cMun: r.ender.cMun || "" }));
  }

  const entrada = (k, titulo, extra = {}) => (
    <label className="cx-lbl">{titulo}
      <input className="cx-in" value={valor[k]} onChange={(e) => muda(k, e.target.value)} maxLength={60} {...extra} />
    </label>
  );

  return (
    <section className="cx-card cx-ck-bloco" data-testid="endereco-entrega">
      <h2 className="cx-display cx-h2">Endereço de entrega</h2>
      <div className="cx-ck-grade cx-ck-grade--cep">
        <label className="cx-lbl">CEP
          <input className="cx-in" value={valor.CEP} onChange={(e) => muda("CEP", e.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" autoComplete="postal-code" placeholder="00000000" />
        </label>
        <button type="button" className="cx-sec" onClick={buscar} disabled={cep.buscando}>{cep.buscando ? "Buscando…" : "Buscar CEP"}</button>
      </div>
      {cep.erro && <p role="status" className="cx-ck-erro">{cep.erro}</p>}
      {entrada("xLgr", "Rua", { autoComplete: "address-line1" })}
      <div className="cx-ck-grade cx-ck-grade--num">
        {entrada("nro", "Número")}
        {entrada("xCpl", "Complemento", { placeholder: "Apto, bloco…" })}
      </div>
      {entrada("xBairro", "Bairro")}
      <div className="cx-ck-grade cx-ck-grade--cidade">
        {entrada("xMun", "Cidade", { autoComplete: "address-level2" })}
        {entrada("UF", "UF", { maxLength: 2, autoComplete: "address-level1", onChange: (e) => muda("UF", e.target.value.toUpperCase()) })}
      </div>
      {onSalvar && (
        <label className="cx-ck-marcar">
          <input type="checkbox" checked={salvar} onChange={(e) => onSalvar(e.target.checked)} />
          <span className={`cx-ck ${salvar ? "cx-s" : ""}`} aria-hidden="true">{salvar && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}</span>
          Salvar este endereço neste aparelho
        </label>
      )}
      <p className="cx-ck-ajuda">O endereço é usado pelo estabelecimento para a entrega e para a nota fiscal.</p>
    </section>
  );
}
