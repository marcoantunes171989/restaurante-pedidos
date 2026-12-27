import CampoSimNao from "../../components/admin/CampoSimNao";
import { useCallback, useEffect, useState } from "react";
import { Banknote, CreditCard, Handshake, Pencil, Percent, QrCode, Search, Trash2, Wallet, Plus } from "lucide-react";
import { PageHeader, PrimeButton, PrimeModal, CampoTexto, CampoSelect, BotaoIcone } from "../../components/Prime";
import { IconPagamento } from "../../components/PrimeIcons";
import { buscarRecebimentos, formaTemRecebimento, recebimentoDaForma, resumoDoRecebimento } from "../../lib/recebimentoDaForma.js";
import RecebimentoDaFormaModal from "./financeiro/RecebimentoDaFormaModal.jsx";

// ════════════════════════════════════════════════════════════
//  Admin — Formas de Pagamento
//  Lista compacta (ícone do tipo, chave Ativa/Inativa, editar, excluir) e um modal
//  único para cadastrar/editar. Saiu do App.jsx; recebe as ações por prop.
// ════════════════════════════════════════════════════════════
const TIPOS_PAGAMENTO = [
  { id: "dinheiro",       label: "Dinheiro" },
  { id: "cartao_credito", label: "Cartão de Crédito" },
  { id: "cartao_debito",  label: "Cartão de Débito" },
  { id: "pix",            label: "PIX" },
  // Venda a prazo p/ empresa conveniada (migration 258): gera título a receber
  // automaticamente ao fechar a conta — ver app_fechar_conta e tela "Convênio".
  { id: "convenio",       label: "Convênio" },
  { id: "outro",          label: "Outro" },
  // Criada pela integração iFood: recebe só o que foi pago no iFood.
  { id: "ifood",          label: "iFood (integração)" },
];

const ICONE_TIPO = {
  dinheiro: Banknote,
  cartao_credito: CreditCard,
  cartao_debito: CreditCard,
  pix: QrCode,
  convenio: Handshake,
  outro: Wallet,
  ifood: Wallet,
};


function Chave({ ligada, onClick, rotulo }) {
  return (
    <button type="button" role="switch" aria-checked={ligada} aria-label={rotulo} onClick={onClick}
      className="flex shrink-0 items-center gap-2 rounded-full px-1 py-1 text-xs font-semibold text-[var(--pp-text-muted)] transition hover:text-[#012E46]">
      <span className={`relative h-5 w-9 rounded-full transition ${ligada ? "bg-[#2F9E52]" : "bg-[#CBD5DA]"}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${ligada ? "left-[18px]" : "left-0.5"}`} />
      </span>
      <span className="hidden w-12 text-left sm:inline">{ligada ? "Ativa" : "Inativa"}</span>
    </button>
  );
}

// Cadastro e edição no mesmo modal (`forma` = null → cadastro).
function FormaModal({ forma, onSalvar, onFechar }) {
  const [f, setF] = useState({ nome: forma?.nome || "", tipo: forma?.tipo || "outro", permiteTroco: !!forma?.permiteTroco });
  const editando = !!forma;
  const valido = f.nome.trim().length > 0;
  const dinheiro = f.tipo === "dinheiro";
  const alterado = !editando || f.nome.trim() !== forma.nome || f.tipo !== (forma.tipo || "outro") || f.permiteTroco !== !!forma.permiteTroco;
  return (
    <PrimeModal
      titulo={editando ? "Editar forma de pagamento" : "Nova forma de pagamento"}
      subtitulo={editando ? "Defina como esta opção aparece e é usada no caixa." : "Cadastre uma opção para os recebimentos do caixa."}
      onFechar={onFechar}
      maxWidth="max-w-md"
      footer={(
        <>
          <PrimeButton onClick={onFechar} variante="ghost">Cancelar</PrimeButton>
          <PrimeButton data-testid="forma-salvar" disabled={!valido || !alterado} onClick={() => onSalvar(f)} >
            {editando ? "Salvar alterações" : "Cadastrar forma"}
          </PrimeButton>
        </>
      )}
    >
      <div className="space-y-4">
        <CampoTexto rotulo="Nome *" autoFocus value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })}
          onKeyDown={(e) => { if (e.key === "Enter" && valido && alterado) onSalvar(f); }}
          placeholder="Ex.: Vale Refeição, Ticket..." />
        <CampoSelect rotulo="Tipo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
          {TIPOS_PAGAMENTO.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </CampoSelect>
        <CampoSimNao rotulo="Permite troco?" valor={dinheiro || !!f.permiteTroco} disabled={dinheiro} onChange={(v) => setF({ ...f, permiteTroco: v })}
          ajuda={dinheiro ? "Dinheiro sempre permite troco." : null} testid="pagamento-troco" />
      </div>
    </PrimeModal>
  );
}

export default function PagamentoAdmin({ formasPagamento = [], addFormaPagamento, toggleFormaPagamento, removerFormaPagamento, editarFormaPagamento, supabase = null, lojaId = null, aoMudarTaxa = () => {} }) {
  const [formaParaExcluir, setFormaParaExcluir] = useState(null);
  const [abrindoCadastro, setAbrindoCadastro] = useState(false);
  const [editando, setEditando] = useState(null);
  const [busca, setBusca]       = useState("");
  const [recebimentos, setRecebimentos] = useState(null); // null = sem permissão ou banco sem a migration 398: o botão não aparece
  const [mudandoTaxa, setMudandoTaxa] = useState(null);
  const nomes = formasPagamento.map((f) => f.nome).join("|"); // renomear leva a taxa para o nome novo
  const lerRecebimentos = useCallback(() => buscarRecebimentos(supabase, lojaId).catch(() => null), [supabase, lojaId]);
  useEffect(() => {
    let vivo = true;
    lerRecebimentos().then((r) => { if (vivo) setRecebimentos(r); });
    return () => { vivo = false; };
  }, [lerRecebimentos, nomes]);
  const labelTipo = (id) => TIPOS_PAGAMENTO.find((t) => t.id === id)?.label || id;

  const termo = busca.trim().toLowerCase();
  const filtradas = termo ? formasPagamento.filter((f) => `${f.nome} ${labelTipo(f.tipo)}`.toLowerCase().includes(termo)) : formasPagamento;
  const ativas = formasPagamento.filter((f) => f.active !== false).length;

  async function salvarNova(forma) {
    const ok = await addFormaPagamento({ ...forma, permiteTroco: forma.tipo === "dinheiro" ? true : forma.permiteTroco });
    if (ok) setAbrindoCadastro(false);
  }
  async function salvarEdicao(dados) {
    const ok = await editarFormaPagamento(editando.id, { ...dados, permiteTroco: dados.tipo === "dinheiro" ? true : dados.permiteTroco });
    if (ok) setEditando(null);
  }

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconPagamento />}
        titulo="Formas de Pagamento"
        descricao="Defina como o caixa recebe os pagamentos: dinheiro, cartões, PIX e outras formas."
        indicadores={[
          { valor: formasPagamento.length, rotulo: formasPagamento.length === 1 ? "forma" : "formas" },
          { valor: ativas, rotulo: ativas === 1 ? "ativa" : "ativas", tom: "ok" },
          { valor: formasPagamento.length - ativas, rotulo: formasPagamento.length - ativas === 1 ? "inativa" : "inativas" },
        ]}
        acao={<PrimeButton onClick={() => setAbrindoCadastro(true)}><span className="text-lg leading-none">+</span> Cadastrar forma</PrimeButton>}
      />

      <section className="rounded-xl border border-[var(--pp-border)] bg-white p-4">
        {formasPagamento.length > 0 && (
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar forma de pagamento..." aria-label="Buscar forma de pagamento"
              className="w-full rounded-xl border border-[var(--pp-border)] bg-white py-2.5 pl-10 pr-4 text-sm text-[var(--pp-text)] outline-none transition focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)]" />
          </div>
        )}
        <ul className="space-y-2">
          {formasPagamento.length === 0 && (
            <li className="py-10 text-center">
              <p className="text-sm text-[var(--pp-text-muted)]">Nenhuma forma cadastrada.</p>
              <PrimeButton onClick={() => setAbrindoCadastro(true)} variante="ghost" className="mt-3"><Plus className="h-4 w-4" aria-hidden="true" /> Cadastrar forma</PrimeButton>
            </li>
          )}
          {formasPagamento.length > 0 && filtradas.length === 0 && <li className="py-6 text-center text-sm text-[var(--pp-text-muted)]">Nenhuma forma encontrada.</li>}
          {filtradas.map((f) => {
            const ativa = f.active !== false;
            const Icone = ICONE_TIPO[f.tipo] || Wallet;
            const taxa = formaTemRecebimento(f) ? resumoDoRecebimento(recebimentoDaForma(recebimentos, f.nome)) : "";
            return (
              <li key={f.id} data-testid="forma-linha"
                className={`flex flex-wrap items-center gap-3 rounded-xl border border-[var(--pp-border)] bg-white p-2.5 transition hover:border-[#012E46]/30 ${ativa ? "" : "bg-[#F7F9FA]"}`}>
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${ativa ? "bg-[#012E46]/[0.07] text-[#012E46]" : "bg-[#E8EDF0] text-[var(--pp-text-muted)]"}`}>
                  <Icone className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-[1_1_8rem]">
                  <p className={`pp-cabe text-sm font-semibold ${ativa ? "text-[var(--pp-text)]" : "text-[var(--pp-text-muted)]"}`}>{f.nome}</p>
                  <p className="pp-cabe text-xs text-[var(--pp-text-muted)]">{labelTipo(f.tipo)}{f.permiteTroco ? " · permite troco" : ""}</p>
                  {taxa && <p className="text-xs font-semibold text-[#012E46]">{taxa}</p>}
                </div>
                <Chave ligada={ativa} rotulo={`${ativa ? "Desativar" : "Ativar"} ${f.nome}`} onClick={() => toggleFormaPagamento(f.id)} />
                {recebimentos && formaTemRecebimento(f) && (
                  <BotaoIcone onClick={() => setMudandoTaxa(f)} aria-label={`Taxa e prazo de ${f.nome}`} title="Taxa e prazo">
                    <Percent className="h-4 w-4" aria-hidden="true" />
                  </BotaoIcone>
                )}
                <BotaoIcone onClick={() => setEditando(f)} aria-label={`Editar ${f.nome}`} title="Editar"
                   >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </BotaoIcone>
                <BotaoIcone onClick={() => setFormaParaExcluir(f)} aria-label={`Excluir ${f.nome}`} title="Excluir"
                  perigo >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </BotaoIcone>
              </li>
            );
          })}
        </ul>
      </section>

      {abrindoCadastro && <FormaModal forma={null} onSalvar={salvarNova} onFechar={() => setAbrindoCadastro(false)} />}
      {mudandoTaxa && <RecebimentoDaFormaModal forma={mudandoTaxa} atual={recebimentoDaForma(recebimentos, mudandoTaxa.nome)} supabase={supabase} lojaId={lojaId} onFechar={() => setMudandoTaxa(null)}
        onSalvo={() => { setMudandoTaxa(null); lerRecebimentos().then((r) => { if (r) setRecebimentos(r); }); aoMudarTaxa(); }} />}
      {editando && <FormaModal forma={editando} onSalvar={salvarEdicao} onFechar={() => setEditando(null)} />}
      {formaParaExcluir && (
        <PrimeModal
          titulo="Excluir forma de pagamento?"
          subtitulo="Esta ação não pode ser desfeita."
          onFechar={() => setFormaParaExcluir(null)}
          maxWidth="max-w-sm"
          footer={(
            <>
              <PrimeButton onClick={() => setFormaParaExcluir(null)} variante="ghost">Cancelar</PrimeButton>
              <PrimeButton data-testid="forma-excluir-confirmar" onClick={() => { removerFormaPagamento(formaParaExcluir.id); setFormaParaExcluir(null); }}
                variante="danger">Sim, excluir</PrimeButton>
            </>
          )}
        >
          <p className="text-sm text-[var(--pp-text-body)]">
            Deseja excluir <b className="font-semibold">{formaParaExcluir.nome}</b>? Dica: você pode apenas desativar a forma, sem perder o cadastro.
          </p>
        </PrimeModal>
      )}
    </main>
  );
}
