import { useState } from "react";
import { Monitor } from "lucide-react";
import { PageHeader, PrimeButton, CampoTexto, PrimeModal } from "../../components/Prime";
import { validarPdv, proximoNumeroPdv, NUMERO_PDV_MAX, podeInativarOuExcluirPdv, semControleDeCaixa, pdvPadraoDaLoja } from "../../lib/caixaControle.js";

// ════════════════════════════════════════════════════════════
//  Admin — Cadastro de PDV (migration 360; número do PDV na 366)
//  Cada ponto de venda da loja (ex.: Caixa 01, Balcão, Delivery). Com o controle financeiro LIGADO, o caixa
//  é aberto num PDV; com ele DESLIGADO, o PDV padrão é o usado em toda venda (e é obrigatório ter 1 ativo).
// ════════════════════════════════════════════════════════════
const BTN = "rounded-lg border border-[var(--pp-border)] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#012E46] transition hover:bg-[#F7F9FA] disabled:cursor-not-allowed disabled:opacity-50";

export default function PdvsCaixaAdmin({ pdvs = [], politica = null, api, lojaId = null }) {
  const [editando, setEditando] = useState(null); // null | {} (novo) | pdv
  const [numero, setNumero] = useState("");
  const [codigo, setCodigo] = useState("");
  const [nome, setNome] = useState("");
  const [erros, setErros] = useState({});
  const [salvando, setSalvando] = useState(false);
  const obrigatorio = semControleDeCaixa(politica);
  const padrao = pdvPadraoDaLoja(pdvs, lojaId);
  const ativos = pdvs.filter((p) => p.ativo !== false);

  const ordenados = [...pdvs].sort((a, b) => (Number(a.numero) || 0) - (Number(b.numero) || 0));

  function abrirForm(p) { setEditando(p || {}); setNumero(String(p ? p.numero ?? "" : proximoNumeroPdv(pdvs, lojaId))); setCodigo(p?.codigo || ""); setNome(p?.nome || ""); setErros({}); }
  async function salvar() {
    const v = validarPdv({ numero, codigo, nome }, { pdvs, id: editando?.id });
    setErros(v.erros);
    if (!v.ok) return;
    setSalvando(true);
    const ok = editando?.id ? await api.editar(editando.id, { numero: Number(numero), codigo, nome }) : await api.criar({ numero: Number(numero), codigo, nome });
    setSalvando(false);
    if (ok) setEditando(null);
  }
  const alternar = (p) => {
    if (p.ativo) { const r = podeInativarOuExcluirPdv(p, { pdvs, politica }); if (!r.ok) return api.avisar?.(r.motivo); }
    return api.editar(p.id, { ativo: !p.ativo });
  };
  const remover = (p) => {
    const r = podeInativarOuExcluirPdv(p, { pdvs, politica });
    if (!r.ok) return api.avisar?.(r.motivo);
    return api.remover(p.id);
  };

  return (
    <main className="space-y-3">
      <PageHeader icone={<Monitor className="h-5 w-5" aria-hidden="true" />} titulo="Cadastro de PDV"
        descricao="Pontos de venda da empresa. Cadastre ao menos um; o padrão é usado nas vendas quando a empresa não controla abertura e fechamento de caixa."
        acao={<PrimeButton onClick={() => abrirForm(null)}>+ Cadastrar PDV</PrimeButton>} />

      {obrigatorio && ativos.length === 0 && (
        <p role="alert" className="rounded-xl border border-[#F5C26B] bg-[#FFF8EB] px-4 py-3 text-[13px] text-[#7A4B00]">
          Esta empresa não controla o financeiro do caixa: é obrigatório ter ao menos 1 PDV ativo para vender.
        </p>
      )}

      <section className="overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white">
        <div className="hidden grid-cols-[80px_120px_1fr_auto] gap-2 bg-[#F9FAFB] px-4 py-2 text-[11px] font-semibold uppercase tracking-widest text-[#667085] sm:grid"><span>Número</span><span>Código</span><span>Nome</span><span className="text-right">Ações</span></div>
        {pdvs.length === 0 && <p className="px-4 py-4 text-[13px] text-[#667085]">Nenhum PDV cadastrado ainda.</p>}
        {ordenados.map((p) => (
          <div key={p.id} className="grid grid-cols-1 items-center gap-x-2 gap-y-1 border-t border-[var(--pp-border)] px-4 py-2.5 text-[13px] first:border-t-0 sm:grid-cols-[80px_120px_1fr_auto]" data-testid={`pdv-${p.id}`}>
            <span className="font-semibold tabular-nums text-[#012E46]"><span className="font-normal text-[#667085] sm:hidden">PDV nº </span>{p.numero ?? "—"}</span>
            <span className="font-semibold tabular-nums text-[#012E46]">{p.codigo}</span>
            <span className="pp-cabe text-[#111111]">
              {p.nome}
              {padrao?.id === p.id && <span className="ml-2 rounded-full bg-[#012E46]/[0.08] px-2 py-0.5 text-[11px] font-semibold text-[#012E46]">Padrão</span>}
              {!p.ativo && <span className="ml-2 text-[11px] text-[#667085]">(inativo)</span>}
            </span>
            <span className="flex flex-wrap justify-end gap-1.5">
              {p.ativo && padrao?.id !== p.id && <button type="button" className={BTN} onClick={() => api.definirPadrao(p.id)}>Tornar padrão</button>}
              <button type="button" className={BTN} onClick={() => abrirForm(p)}>Editar</button>
              <button type="button" className={BTN} onClick={() => alternar(p)}>{p.ativo ? "Inativar" : "Ativar"}</button>
              <button type="button" className="rounded-lg border border-[#C81E4A]/30 bg-white px-2.5 py-1 text-[12px] font-semibold text-[#C81E4A] transition hover:bg-[#C81E4A]/[0.06]" onClick={() => remover(p)}>Excluir</button>
            </span>
          </div>
        ))}
      </section>

      {editando && (
        <PrimeModal titulo={editando.id ? "Editar PDV" : "Novo PDV"} maxWidth="max-w-sm" onFechar={() => setEditando(null)}
          footer={(<>
            <button type="button" onClick={() => setEditando(null)} className={BTN + " px-4 py-2.5 text-[13px]"}>Cancelar</button>
            <PrimeButton onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</PrimeButton>
          </>)}>
          <div className="space-y-3">
            <CampoTexto rotulo="Número do PDV *" value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, "").slice(0, String(NUMERO_PDV_MAX).length))} inputMode="numeric" placeholder="Ex.: 1" autoFocus />
            {erros.numero && <p className="-mt-2 text-[12px] text-[#C81E4A]">{erros.numero}</p>}
            <CampoTexto rotulo="Código *" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ex.: 01" />
            {erros.codigo && <p className="-mt-2 text-[12px] text-[#C81E4A]">{erros.codigo}</p>}
            <CampoTexto rotulo="Nome *" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Caixa principal" />
            {erros.nome && <p className="-mt-2 text-[12px] text-[#C81E4A]">{erros.nome}</p>}
          </div>
        </PrimeModal>
      )}
    </main>
  );
}
