import CampoSimNao from "../../components/admin/CampoSimNao";
import { useCallback, useEffect, useState } from "react";
import { PageHeader, PrimeButton, PrimeModal, CampoTexto, CampoSelect, EmptyState } from "../../components/Prime";
import { AcaoDaLinha, AcoesDaLinha, BarraDaLista, CampoBusca, CLASSE_LINHA, CLASSE_LISTA, FiltroContado, Situacao } from "../../components/Lista.jsx";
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
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState("todas");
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
  const encontradas = termo ? formasPagamento.filter((f) => `${f.nome} ${labelTipo(f.tipo)}`.toLowerCase().includes(termo)) : formasPagamento;
  const daSituacao = (id) => encontradas.filter((f) => id === "todas" || (f.active !== false) === (id === "ativas"));
  const filtradas = daSituacao(situacao);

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
      <PageHeader titulo="Formas de pagamento" descricao="Como o caixa recebe: dinheiro, cartões, PIX e outras formas. Inativar tira a forma do caixa sem perder o cadastro."
        acao={<PrimeButton onClick={() => setAbrindoCadastro(true)}>Cadastrar forma</PrimeButton>} />

      {formasPagamento.length === 0 ? <EmptyState titulo="Nenhuma forma cadastrada." dica="Cadastre a primeira para o caixa poder receber." /> : (
        <>
          <BarraDaLista>
            <FiltroContado valor={situacao} onMudar={setSituacao} opcoes={[["todas", "Todas"], ["ativas", "Ativas"], ["inativas", "Inativas"]].map(([id, nome]) => [id, nome, daSituacao(id).length])} />
            <CampoBusca rotulo="Buscar forma de pagamento" placeholder="Nome ou tipo" valor={busca} onMudar={setBusca} />
          </BarraDaLista>
          {filtradas.length === 0 ? <EmptyState titulo="Nenhuma forma encontrada." dica="Mude a busca ou a situação." /> : (
            <ul className={CLASSE_LISTA}>
              {filtradas.map((f) => {
                const ativa = f.active !== false;
                const taxa = formaTemRecebimento(f) ? resumoDoRecebimento(recebimentoDaForma(recebimentos, f.nome)) : "";
                return (
                  <li key={f.id} data-testid="forma-linha" className={CLASSE_LINHA}>
                    <div className="min-w-0 flex-[1_1_13rem]">
                      <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{f.nome}</p>
                      <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{labelTipo(f.tipo)}{f.permiteTroco ? " · permite troco" : ""}</p>
                    </div>
                    {taxa && <p className="text-[13px] text-[var(--pp-text)] sm:w-56">{taxa}</p>}
                    <div className="sm:w-24"><Situacao tom={ativa ? "ok" : "neutro"}>{ativa ? "Ativa" : "Inativa"}</Situacao></div>
                    <AcoesDaLinha className="sm:w-80 sm:justify-end">
                      {recebimentos && formaTemRecebimento(f) && <AcaoDaLinha onClick={() => setMudandoTaxa(f)} aria-label={`Taxa e prazo de ${f.nome}`}>Taxa</AcaoDaLinha>}
                      <AcaoDaLinha onClick={() => setEditando(f)} aria-label={`Editar ${f.nome}`}>Editar</AcaoDaLinha>
                      <AcaoDaLinha onClick={() => toggleFormaPagamento(f.id)} aria-label={`${ativa ? "Desativar" : "Ativar"} ${f.nome}`} className="sm:min-w-[5.25rem]">{ativa ? "Inativar" : "Ativar"}</AcaoDaLinha>
                      <AcaoDaLinha perigo onClick={() => setFormaParaExcluir(f)} aria-label={`Excluir ${f.nome}`}>Excluir</AcaoDaLinha>
                    </AcoesDaLinha>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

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
