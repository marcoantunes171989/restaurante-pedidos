// Formulário do cadastro de empresa conveniada (tela "Financeiro › Empresas Convênio").
import { useEffect, useState } from "react";
import CampoDocumentoFiscal from "../../../components/CampoDocumentoFiscal";
import { PrimeButton, CampoMoeda, CAMPO_LABEL_CLS, CAMPO_INPUT_CLS, CAMPO_SELECT_CLS } from "../../../components/Prime";
import { consultarCnpj } from "../../../lib/cnpjLookup";
import { formatCurrency } from "../../../lib/formatCurrency";
import { CONDICOES_VENCIMENTO_CONVENIO, FORMAS_COBRANCA_CONVENIO, IDENTIFICACAO_PDV_CONVENIO, errosDoCadastro } from "../../../lib/convenioControle";

// `empresa` pode ser um rascunho sem `id` ("+ Nova empresa"): `onSalvar` decide
// entre inserir/atualizar olhando `dados.id`.
export default function EmpresaConvenioForm({ empresa, outras = [], resumo, onSalvar, onInativar, salvando }) {
  const [f, setF] = useState(empresa);
  const [cnpjEstado, setCnpjEstado] = useState({ buscando: false, erro: "", aviso: "" });
  const [enderecoAberto, setEnderecoAberto] = useState(!empresa?.endereco?.xLgr);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- volta ao estado inicial quando a entrada muda; mover para a renderização mudaria a ordem das telas
  useEffect(() => { setF(empresa); setEnderecoAberto(!empresa?.endereco?.xLgr); }, [empresa]);
  const set = (k, v) => setF((c) => ({ ...c, [k]: v }));
  const setEnd = (k, v) => setF((c) => ({ ...c, endereco: { ...(c.endereco || {}), [k]: v } }));
  const inp = CAMPO_INPUT_CLS;
  const lbl = CAMPO_LABEL_CLS;
  const secao = "mb-3 text-[12px] font-semibold uppercase tracking-widest text-[#012E46]";
  const pessoaFisica = Boolean(f.documentoTipo === "cpf");
  const erros = errosDoCadastro(f, outras);
  const valido = Object.keys(erros).length === 0;
  const [tentouSalvar, setTentouSalvar] = useState(false);
  const enderecoResumo = [f.endereco?.xLgr && `${f.endereco.xLgr}${f.endereco.nro ? `, ${f.endereco.nro}` : ""}`, f.endereco?.xBairro, f.endereco?.xMun && f.endereco?.UF ? `${f.endereco.xMun}/${f.endereco.UF}` : f.endereco?.xMun, f.endereco?.CEP]
    .filter(Boolean).join(" · ");
  const convenioDesde = f.criadoEm ? new Date(f.criadoEm).toLocaleDateString("pt-BR", { month: "2-digit", year: "numeric" }) : null;
  // Busca o cadastro completo (razão social, IE e endereço) na Receita Federal — mesmo
  // padrão já usado para o destinatário da NF-e no PDV (PdvNotaFiscalCampos.jsx).
  async function buscarCnpjDados() {
    setCnpjEstado({ buscando: true, erro: "", aviso: "" });
    const r = await consultarCnpj(f.cnpj);
    if (!r.ok) { setCnpjEstado({ buscando: false, erro: r.motivo, aviso: "" }); return; }
    const c = r.dados.campos;
    setCnpjEstado({
      buscando: false, erro: "",
      aviso: r.dados.situacao.descricao && !r.dados.situacao.ativa
        ? `Situação cadastral na Receita: ${r.dados.situacao.descricao}. A SEFAZ não autoriza nota para CNPJ que não está ativo.` : "",
    });
    setEnderecoAberto(true);
    setF((cur) => ({
      ...cur,
      razaoSocial: r.dados.nome || cur.razaoSocial,
      endereco: {
        ...(cur.endereco || {}),
        CEP: c.cep || cur.endereco?.CEP || "", xLgr: c.logradouro || cur.endereco?.xLgr || "",
        nro: c.numero || cur.endereco?.nro || "", xCpl: c.complemento || cur.endereco?.xCpl || "",
        xBairro: c.bairro || cur.endereco?.xBairro || "", xMun: c.municipio || cur.endereco?.xMun || "",
        UF: c.uf || cur.endereco?.UF || "", cMun: c.codigoMunicipioIbge || cur.endereco?.cMun || "",
        fone: c.telefoneFiscal || cur.endereco?.fone || "",
      },
    }));
  }
  return (
    <>
      {!f.id && (
        <div className="mb-4 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => set("documentoTipo", "cnpj")}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${!pessoaFisica ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]"}`}
          >
            CNPJ
          </button>
          <button
            type="button"
            onClick={() => set("documentoTipo", "cpf")}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${pessoaFisica ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]"}`}
          >
            CPF
          </button>
        </div>
      )}
      {convenioDesde && <p className="-mt-2 mb-4 text-[11px] text-[var(--pp-text-muted)]">Convênio desde {convenioDesde}</p>}

      <p className={secao}>Dados para a NF-e</p>
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        {pessoaFisica && (
          <CampoDocumentoFiscal label="CPF" obrigatorio value={f.cpf} onChange={(v) => set("cpf", v)} className={CAMPO_INPUT_CLS} labelClassName={CAMPO_LABEL_CLS} />
        )}
        {!pessoaFisica && (
          <div>
            <label className={lbl}>CNPJ *</label>
            <div
              className="flex gap-2"
            >
              <div
                className="flex-1"
              >
                <CampoDocumentoFiscal
                  value={f.cnpj}
                  onChange={(v) => set("cnpj", v)}
                  placeholder="00.000.000/0000-00"
                  className={`${CAMPO_INPUT_CLS} w-full`}
                />
              </div>
              <button
                type="button"
                onClick={buscarCnpjDados}
                disabled={cnpjEstado.buscando}
                className="h-11 shrink-0 self-start whitespace-nowrap rounded-2xl bg-[#012E46] px-3 text-sm font-semibold text-white disabled:opacity-60"
              >
                {cnpjEstado.buscando ? "Buscando…" : "Buscar"}
              </button>
            </div>
            {cnpjEstado.erro && <p className="mt-1 text-[11px] font-semibold text-red-600">{cnpjEstado.erro}</p>}
            {cnpjEstado.aviso && <p className="mt-1 text-[11px] font-semibold text-amber-600">{cnpjEstado.aviso}</p>}
          </div>
        )}
        <div><label htmlFor="empresa-convenio-form-nome" className={lbl}>{pessoaFisica ? "Nome completo *" : "Razão social *"}</label><input id="empresa-convenio-form-nome" value={f.razaoSocial} onChange={(e) => set("razaoSocial", e.target.value)} placeholder={pessoaFisica ? "Ex.: Marco Antonio Antunes Junior" : "Ex.: Transportadora Rota Sul Ltda"} className={inp} /></div>
        {!pessoaFisica && (
          <div>
            <label htmlFor="empresa-convenio-form-inscricao-estadual" className={lbl}>Inscrição estadual</label>
            <input id="empresa-convenio-form-inscricao-estadual" value={f.ie} onChange={(e) => set("ie", e.target.value)} className={inp} />
          </div>
        )}
        <div className={pessoaFisica ? "sm:col-span-2" : ""}>
          <label className={lbl}>Endereço completo</label>
          {enderecoAberto ? (
            <div className="grid gap-2 rounded-2xl border border-[var(--pp-border)] p-3 sm:grid-cols-2">
              <input aria-label="CEP" value={f.endereco?.CEP || ""} onChange={(e) => setEnd("CEP", e.target.value)} placeholder="CEP" className={inp} />
              <input aria-label="Rua" value={f.endereco?.xLgr || ""} onChange={(e) => setEnd("xLgr", e.target.value)} placeholder="Rua" className={inp} />
              <input aria-label="Número" value={f.endereco?.nro || ""} onChange={(e) => setEnd("nro", e.target.value)} placeholder="Número" className={inp} />
              <input aria-label="Complemento" value={f.endereco?.xCpl || ""} onChange={(e) => setEnd("xCpl", e.target.value)} placeholder="Complemento" className={inp} />
              <input aria-label="Bairro" value={f.endereco?.xBairro || ""} onChange={(e) => setEnd("xBairro", e.target.value)} placeholder="Bairro" className={inp} />
              <input aria-label="Município" value={f.endereco?.xMun || ""} onChange={(e) => setEnd("xMun", e.target.value)} placeholder="Município" className={inp} />
              <input aria-label="UF" value={f.endereco?.UF || ""} onChange={(e) => setEnd("UF", e.target.value.toUpperCase())} maxLength={2} placeholder="UF" className={inp} />
              <input aria-label="Código IBGE" value={f.endereco?.cMun || ""} onChange={(e) => setEnd("cMun", e.target.value)} maxLength={7} placeholder="Código IBGE" className={inp} />
              {enderecoResumo && <button type="button" onClick={() => setEnderecoAberto(false)} className="sm:col-span-2 text-left text-[11px] font-semibold text-[#012E46] hover:underline">Recolher</button>}
            </div>
          ) : (
            <button type="button" onClick={() => setEnderecoAberto(true)} className={`${inp} text-left text-[var(--pp-text-muted)] hover:border-[#012E46]/40`}>
              {enderecoResumo || "Rua, nº, bairro, cidade/UF, CEP"}
            </button>
          )}
        </div>
      </div>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div><label htmlFor="empresa-convenio-form-e-mail-para-nf-e-e-boleto" className={lbl}>E-mail para NF-e e boleto</label><input id="empresa-convenio-form-e-mail-para-nf-e-e-boleto" type="email" value={f.emailNfe} onChange={(e) => set("emailNfe", e.target.value)} placeholder="financeiro@empresa.com.br" className={inp} /></div>
        <div className="space-y-2">
          <div><label htmlFor="empresa-convenio-form-contato-financeiro" className={lbl}>Contato financeiro</label><input id="empresa-convenio-form-contato-financeiro" value={f.contatoNome} onChange={(e) => set("contatoNome", e.target.value)} placeholder="Nome" className={inp} /></div>
          <input aria-label="Telefone do contato financeiro" value={f.contatoTelefone} onChange={(e) => set("contatoTelefone", e.target.value)} placeholder="Telefone" className={inp} />
        </div>
        <div>
          <label htmlFor="empresa-convenio-form-natureza-cfop-padrao" className={lbl}>Natureza / CFOP padrão</label>
          <input id="empresa-convenio-form-natureza-cfop-padrao" value={f.naturezaCfopPadrao} onChange={(e) => set("naturezaCfopPadrao", e.target.value)} placeholder="Venda a consumidor · 5.102" className={inp} />
        </div>
      </div>

      <p className={secao}>Regras do convênio</p>
      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="empresa-convenio-form-dia-de-fechamento" className={lbl}>Dia de fechamento</label>
          <input id="empresa-convenio-form-dia-de-fechamento" type="number" min="1" max="28" value={f.diaFechamento} onChange={(e) => set("diaFechamento", Number(e.target.value) || 10)}
            disabled={f.condicaoVencimento === "prazo_dias"} className={`${inp} disabled:bg-[var(--pp-bg)] disabled:text-[var(--pp-text-muted)]`} />
        </div>
        <div>
          <label htmlFor="empresa-convenio-form-vencimento" className={lbl}>Vencimento</label>
          <div
            className="flex gap-2"
          >
            <select id="empresa-convenio-form-vencimento" value={f.condicaoVencimento} onChange={(e) => set("condicaoVencimento", e.target.value)} className={CAMPO_SELECT_CLS}>
              {CONDICOES_VENCIMENTO_CONVENIO.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            {f.condicaoVencimento === "prazo_dias" && (
              <input aria-label="Prazo em dias" type="number" min="1" value={f.prazoDias} onChange={(e) => set("prazoDias", Number(e.target.value) || 30)} className={`${inp} w-20 shrink-0 px-2 text-center`} />
            )}
          </div>
        </div>
        <CampoMoeda rotulo="Limite da empresa / mês" value={f.limiteCredito} onChange={(v) => set("limiteCredito", v)} placeholder="Sem limite" />
        <CampoMoeda rotulo="Limite padrão por cliente" value={f.limiteClientePadrao} onChange={(v) => set("limiteClientePadrao", v)} placeholder="Sem limite" />
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div><label htmlFor="empresa-convenio-form-cobranca" className={lbl}>Cobrança</label>
          <select id="empresa-convenio-form-cobranca" value={f.formaCobranca} onChange={(e) => set("formaCobranca", e.target.value)} className={CAMPO_SELECT_CLS}>
            {FORMAS_COBRANCA_CONVENIO.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div><label htmlFor="empresa-convenio-form-bloquear-se-vencido-ha" className={lbl}>Bloquear se vencido há</label>
          <div className="relative"><input id="empresa-convenio-form-bloquear-se-vencido-ha" type="number" min="0" value={f.bloquearAposDiasVencido} onChange={(e) => set("bloquearAposDiasVencido", Math.max(0, Number(e.target.value) || 0))} className={inp} /><span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[12px] text-[var(--pp-text-muted)]">dias</span></div>
        </div>
        <div>
          <label htmlFor="empresa-convenio-form-identificacao-no-pdv" className={lbl}>Identificação no PDV</label>
          <select id="empresa-convenio-form-identificacao-no-pdv" value={f.identificacaoPdv} onChange={(e) => set("identificacaoPdv", e.target.value)} className={CAMPO_SELECT_CLS}>
            {IDENTIFICACAO_PDV_CONVENIO.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          {f.identificacaoPdv === "cpf_pin" && <p className="mt-1 text-[11px] text-amber-700">Em implantação — o PDV ainda identifica por telefone.</p>}
        </div>
      </div>
      <div className="mb-5 space-y-2">
        <label className="flex items-center gap-2 text-[13px] text-[var(--pp-text)]"><input type="checkbox" checked={f.imprimirComprovante} onChange={(e) => set("imprimirComprovante", e.target.checked)} className="h-4 w-4 accent-[#012E46]" />Imprimir comprovante para o cliente assinar</label>
        <label className="flex items-center gap-2 text-[13px] text-[var(--pp-text)]"><input type="checkbox" checked={f.enviarExtratoMensal} onChange={(e) => set("enviarExtratoMensal", e.target.checked)} className="h-4 w-4 accent-[#012E46]" />Enviar extrato mensal por cliente (desconto em folha)</label>
        <label className="flex items-center gap-2 text-[13px] text-[var(--pp-text)]"><input type="checkbox" checked={f.aceitarTaxaServico} onChange={(e) => set("aceitarTaxaServico", e.target.checked)} className="h-4 w-4 accent-[#012E46]" />Aceitar taxa de serviço no convênio</label>
      </div>

      {resumo && (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-4">
            <div className="rounded-2xl bg-[var(--pp-bg)] p-3.5"><p className="text-[11px] text-[var(--pp-text-muted)]">Usado no ciclo</p><p className="text-[20px] font-semibold text-[#012E46]">{formatCurrency(resumo.usadoCiclo)}</p></div>
            <div className="rounded-2xl bg-[var(--pp-bg)] p-3.5"><p className="text-[11px] text-[var(--pp-text-muted)]">Disponível</p><p className="text-[20px] font-semibold text-[#012E46]">{resumo.disponivel == null ? "Sem limite" : formatCurrency(resumo.disponivel)}</p></div>
            <div className="rounded-2xl bg-[var(--pp-bg)] p-3.5"><p className="text-[11px] text-[var(--pp-text-muted)]">A receber (faturado)</p><p className="text-[20px] font-semibold text-amber-700">{formatCurrency(resumo.aReceber)}</p></div>
            <div className="rounded-2xl bg-[var(--pp-bg)] p-3.5"><p className="text-[11px] text-[var(--pp-text-muted)]">Vencido</p><p className={`text-[20px] font-semibold ${resumo.vencidoTotal > 0 ? "text-red-700" : "text-emerald-700"}`}>{formatCurrency(resumo.vencidoTotal)}</p></div>
          </div>
          <p className="-mt-3 mb-4 text-[11px] text-[var(--pp-text-muted)]">Valor = consumo do ciclo atual, ainda não faturado.</p>
        </>
      )}

      {(tentouSalvar || erros.cnpj?.startsWith("Já") || erros.cpf?.startsWith("Já")) && !valido && (
        <p role="alert" className="mb-3 text-[12px] font-semibold text-red-600">{Object.values(erros).join(" ")}</p>
      )}

      <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--pp-border)] pt-4">
        {f.id && <button onClick={() => onInativar(f)} className="rounded-xl border border-[var(--pp-border)] bg-white px-5 py-2.5 text-sm font-semibold text-[#012E46] transition hover:border-[#AFC2CC] hover:bg-[#F7F9FA]">{f.ativo === false ? "Reativar convênio" : "Inativar convênio"}</button>}
        <PrimeButton onClick={() => (valido ? onSalvar(f) : setTentouSalvar(true))} disabled={salvando}>{salvando ? "Salvando…" : "Salvar empresa"}</PrimeButton>
      </div>
    </>
  );
}
