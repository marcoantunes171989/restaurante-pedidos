import { useState } from "react";
import { AcaoDaLinha, AcoesDaLinha, CLASSE_LINHA, CLASSE_LISTA, Situacao } from "../../components/Lista.jsx";
import { EmptyState, PageHeader, PrimeButton, CampoTexto, PrimeModal } from "../../components/Prime";
import { validarPdv, proximoNumeroPdv, NUMERO_PDV_MAX, podeInativarOuExcluirPdv, semControleDeCaixa, pdvPadraoDaLoja } from "../../lib/caixaControle.js";

// ════════════════════════════════════════════════════════════
//  Admin — Cadastro de PDV (migration 360; número do PDV na 366)
//  Cada ponto de venda da loja (ex.: Caixa 01, Balcão, Delivery). Com o controle financeiro LIGADO, o caixa
//  é aberto num PDV; com ele DESLIGADO, o PDV padrão é o usado em toda venda (e é obrigatório ter 1 ativo).
// ════════════════════════════════════════════════════════════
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
      <PageHeader titulo="PDVs"
        descricao="Pontos de venda da empresa. Cadastre ao menos um; o padrão é usado nas vendas quando a empresa não controla abertura e fechamento de caixa."
        acao={<PrimeButton onClick={() => abrirForm(null)}>Cadastrar PDV</PrimeButton>} />

      {obrigatorio && ativos.length === 0 && (
        <p role="alert" className="rounded-xl border border-[#F5C26B] bg-[#FFF8EB] px-4 py-3 text-[13px] text-[#8A5200]">
          Esta empresa não controla o financeiro do caixa: é obrigatório ter ao menos 1 PDV ativo para vender.
        </p>
      )}

      {pdvs.length === 0 ? <EmptyState titulo="Nenhum PDV cadastrado ainda" dica="Cadastre o primeiro ponto de venda da loja." /> : (
        <ul className={CLASSE_LISTA}>
          {ordenados.map((p) => (
            <li key={p.id} className={CLASSE_LINHA} data-testid={`pdv-${p.id}`}>
              <div className="min-w-0 flex-[1_1_13rem]">
                <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{p.nome}</p>
                <p className="text-[13px] text-[var(--pp-text-muted)]">Número {p.numero ?? "—"}, código {p.codigo}</p>
              </div>
              <div className="sm:w-32">
                <Situacao tom={p.ativo ? "ok" : "neutro"}>{p.ativo ? "Ativo" : "Inativo"}</Situacao>
                {padrao?.id === p.id && <p className="text-[13px] font-semibold text-[#012E46]">PDV padrão</p>}
              </div>
              <AcoesDaLinha className="sm:w-96 sm:justify-end">
                {p.ativo && padrao?.id !== p.id && <AcaoDaLinha onClick={() => api.definirPadrao(p.id)}>Tornar padrão</AcaoDaLinha>}
                <AcaoDaLinha onClick={() => abrirForm(p)} aria-label={`Editar ${p.nome}`}>Editar</AcaoDaLinha>
                <AcaoDaLinha onClick={() => alternar(p)} aria-label={`${p.ativo ? "Inativar" : "Ativar"} ${p.nome}`} className="sm:min-w-[5.25rem]">{p.ativo ? "Inativar" : "Ativar"}</AcaoDaLinha>
                <AcaoDaLinha perigo onClick={() => remover(p)} aria-label={`Excluir ${p.nome}`}>Excluir</AcaoDaLinha>
              </AcoesDaLinha>
            </li>
          ))}
        </ul>
      )}

      {editando && (
        <PrimeModal titulo={editando.id ? "Editar PDV" : "Novo PDV"} maxWidth="max-w-sm" onFechar={() => setEditando(null)}
          footer={(<>
            <PrimeButton variante="ghost" onClick={() => setEditando(null)}>Cancelar</PrimeButton>
            <PrimeButton onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</PrimeButton>
          </>)}>
          <div className="space-y-3">
            <CampoTexto rotulo="Número do PDV *" value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, "").slice(0, String(NUMERO_PDV_MAX).length))} inputMode="numeric" placeholder="Ex.: 1" autoFocus />
            {erros.numero && <p className="-mt-2 text-xs text-[var(--pp-danger)]">{erros.numero}</p>}
            <CampoTexto rotulo="Código *" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ex.: 01" />
            {erros.codigo && <p className="-mt-2 text-xs text-[var(--pp-danger)]">{erros.codigo}</p>}
            <CampoTexto rotulo="Nome *" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Caixa principal" />
            {erros.nome && <p className="-mt-2 text-xs text-[var(--pp-danger)]">{erros.nome}</p>}
          </div>
        </PrimeModal>
      )}
    </main>
  );
}
