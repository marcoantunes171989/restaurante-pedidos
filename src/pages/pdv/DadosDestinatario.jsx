// Nome e endereço de quem recebe a nota: na NF-e (empresa) e na entrega da NFC-e.
import { useState } from "react";
import { buscarEnderecoPorCep } from "../../lib/fiscal/cep";
import { enderecoEmLinha } from "../../lib/enderecoEntrega";
import { faltasDoDestinatario, municipioIdentificado } from "../../lib/fiscal/destinatario";
import { CLASSE_CAMPO as campo, CLASSE_ROTULO as rotulo } from "./estiloNota";

const so = (v) => String(v ?? "").replace(/\D/g, "");

/** Dados já encontrados: o operador só confere. Um toque abre os campos. */
export function ResumoDestinatario({ valor, onAlterar }) {
  return (
    <div className="mt-2 rounded-xl border border-[var(--pp-border)] bg-white p-3" data-testid="resumo-destinatario">
      <p className="text-sm font-semibold text-[var(--pp-text)]">{valor.nome}</p>
      <p className="mt-0.5 text-xs text-[var(--pp-text-body)]">{enderecoEmLinha(valor)}</p>
      <p className="mt-0.5 text-xs text-[var(--pp-text-body)]">{valor.ie ? `Inscrição Estadual: ${valor.ie}` : "Sem Inscrição Estadual"}</p>
      <button type="button" onClick={onAlterar} className="mt-1 min-h-11 text-sm font-semibold text-[#012E46] underline">Alterar dados</button>
    </div>
  );
}

export default function DadosDestinatario({ valor, onChange, nfe }) {
  const [cep, setCep] = useState({ buscando: false, erro: "" });
  const [ibgeAberto, setIbgeAberto] = useState(false);
  const muda = (k) => (e) => onChange({ [k]: e.target.value });
  // Trocar a cidade à mão desfaz o código do município: o antigo iria para a nota e a SEFAZ rejeitaria.
  const mudaCidade = (k, f = (x) => x) => (e) => onChange({ [k]: f(e.target.value), cMun: "" });
  const pedeIbge = ibgeAberto || (!!valor.xMun && !!valor.UF && !municipioIdentificado(valor) && !cep.buscando);

  async function digitarCep(e) {
    const digitado = e.target.value;
    onChange({ CEP: digitado });
    if (so(digitado).length !== 8 || so(digitado) === so(valor.CEP)) { setCep({ buscando: false, erro: "" }); return; }
    setCep({ buscando: true, erro: "" });
    const r = await buscarEnderecoPorCep(digitado);
    setCep({ buscando: false, erro: r.ok ? "" : r.erro });
    // Vale só para o CEP ainda digitado: a resposta atrasada de um CEP anterior é descartada em `onChange`.
    if (r.ok) onChange((atual) => (so(atual.CEP) === so(digitado) ? Object.fromEntries(Object.entries(r.ender).filter(([, v]) => v)) : {}));
  }

  const faltas = nfe ? faltasDoDestinatario(valor) : [];
  return (
    <div className="mt-2 grid grid-cols-2 gap-2" data-testid="campos-destinatario">
      {nfe && valor.nome && faltas.length > 0 && <p role="status" className="col-span-2 text-xs font-semibold text-[#8A5200]">Falta preencher: {faltas.join(", ")}.</p>}
      <label className="col-span-2 block"><span className={rotulo}>{nfe ? "Razão social" : "Nome do cliente"}</span><input className={campo} value={valor.nome} onChange={muda("nome")} /></label>
      {nfe && <label className="col-span-2 block"><span className={rotulo}>Inscrição Estadual (se tiver)</span><input className={campo} inputMode="numeric" value={valor.ie} onChange={muda("ie")} /></label>}
      <label className="block"><span className={rotulo}>CEP</span><input className={campo} inputMode="numeric" maxLength={9} value={valor.CEP} onChange={digitarCep} /></label>
      <label className="block"><span className={rotulo}>Número</span><input className={campo} value={valor.nro} onChange={muda("nro")} /></label>
      {(cep.buscando || cep.erro) && <p role="status" className={`col-span-2 text-xs font-semibold ${cep.erro ? "text-[var(--pp-danger)]" : "text-[var(--pp-text-body)]"}`}>{cep.erro || "Buscando o endereço…"}</p>}
      <label className="col-span-2 block"><span className={rotulo}>Rua</span><input className={campo} value={valor.xLgr} onChange={muda("xLgr")} /></label>
      <label className="block"><span className={rotulo}>Bairro</span><input className={campo} value={valor.xBairro} onChange={muda("xBairro")} /></label>
      <label className="block"><span className={rotulo}>Complemento</span><input className={campo} value={valor.xCpl} onChange={muda("xCpl")} /></label>
      <label className="block"><span className={rotulo}>Município</span><input className={campo} value={valor.xMun} onChange={mudaCidade("xMun")} /></label>
      <label className="block"><span className={rotulo}>UF</span><input maxLength={2} className={campo} value={valor.UF} onChange={mudaCidade("UF", (x) => x.toUpperCase())} /></label>
      {pedeIbge && (
        <label className="col-span-2 block"><span className={rotulo}>Código do município no IBGE</span>
          <input className={campo} inputMode="numeric" maxLength={7} value={valor.cMun} onFocus={() => setIbgeAberto(true)} onChange={muda("cMun")} />
          <span className="mt-0.5 block text-xs text-[var(--pp-text-muted)]">Digite o CEP que o sistema preenche. Se não achar, informe os 7 números.</span>
        </label>
      )}
      <label className="col-span-2 block"><span className={rotulo}>Telefone (opcional)</span><input className={campo} inputMode="tel" value={valor.fone} onChange={muda("fone")} /></label>
    </div>
  );
}
