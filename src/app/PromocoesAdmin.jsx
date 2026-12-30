import { useState } from "react";
import { X, Check, Plus, Trash2, TriangleAlert } from "lucide-react";
import ConfirmModal from "../components/ConfirmModal.jsx";
import SeletorDiasSemana from "../components/common/SeletorDiasSemana.jsx";
import { IconPromocao } from "../components/PrimeIcons";
import { AcaoDaLinha, AcoesDaLinha, BarraDaLista, CampoBusca, CLASSE_LINHA, CLASSE_LISTA, FiltroContado, Situacao } from "../components/Lista.jsx";
import {
  CAMPO_INPUT_CLS,
  CAMPO_LABEL_CLS,
  CAMPO_SELECT_CLS,
  EmptyState,
  PageHeader,
  PrimeButton,
  PrimeModal,
} from "../components/Prime";
import { dataLocal, horaCurta } from "../lib/periodos.js";
import { DIAS_CURTOS, TIPOS_PROMOCAO, promoResumoDesconto, promocaoVigente, relogioDaLoja, rotuloDoTipo } from "./promocaoRegras.js";

// ════════════════════════════════════════════════════════════
//  Admin — Promoções (migration 039)
// ════════════════════════════════════════════════════════════

// Produtos ligados à promoção: lista nova (produtoIds) ou o produtoId antigo.
function idsDeProdutos(promocao) {
  if (Array.isArray(promocao?.produtoIds) && promocao.produtoIds.length) return promocao.produtoIds;
  return promocao?.produtoId ? [promocao.produtoId] : [];
}

const CLASSE_ALERTA_VERMELHO = "rounded-xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] px-3 py-2 text-xs font-semibold text-[#C81E4A]";

// ── Lista ───────────────────────────────────────────────────

function LinhaDaPromocao({ promocao: p, vigente, nomesProdutos, nomeCategoria, aoAlternar, aoEditar, aoExcluir }) {
  const temDias = Array.isArray(p.diasSemana) && p.diasSemana.length > 0 && p.diasSemana.length < 7;
  const canais = [p.mostrarCardapio && "Cardápio", p.mostrarTablet && "Tablet"].filter(Boolean).join(" e ");
  const formatarData = (iso) => (iso ? dataLocal(iso).toLocaleDateString("pt-BR") : "—");
  const quando = [
    (p.dataInicio || p.dataFim) && `${formatarData(p.dataInicio)} a ${formatarData(p.dataFim)}`,
    (p.horaInicio || p.horaFim) && `${horaCurta(p.horaInicio) || "—"} às ${horaCurta(p.horaFim) || "—"}`,
    temDias && p.diasSemana.map((d) => DIAS_CURTOS[d]).join(", "),
  ].filter(Boolean).join(" · ");
  const onde = [nomesProdutos.join(", "), nomeCategoria && `Categoria ${nomeCategoria}`, canais || "Oculta no cardápio e no tablet"].filter(Boolean).join(" · ");
  const situacao = !p.ativo ? "Inativa" : vigente ? "Valendo agora" : "Fora do período";
  const resumo = promoResumoDesconto(p);
  const tipo = rotuloDoTipo(p.tipo);

  return (
    <li className={CLASSE_LINHA}>
      <div className="min-w-0 flex-[1_1_16rem]">
        <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{p.nome} <span className="font-normal text-[var(--pp-text-muted)]">· {resumo.startsWith(tipo) ? resumo : `${tipo}, ${resumo}`}</span></p>
        {quando && <p className="pp-cabe text-[13px] text-[var(--pp-text)]">{quando}</p>}
        <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{onde}</p>
        {p.descricao && <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{p.descricao}</p>}
      </div>
      <span className="w-36 shrink-0"><Situacao tom={p.ativo ? (vigente ? "ok" : "destaque") : "neutro"}>{situacao}</Situacao></span>
      <AcoesDaLinha>
        <AcaoDaLinha onClick={aoEditar} aria-label={`Editar promoção ${p.nome}`}>Editar</AcaoDaLinha>
        <AcaoDaLinha onClick={aoAlternar} aria-label={`${p.ativo ? "Pausar" : "Ativar"} promoção ${p.nome}`} className="sm:w-16">{p.ativo ? "Pausar" : "Ativar"}</AcaoDaLinha>
        <AcaoDaLinha perigo onClick={aoExcluir} aria-label={`Excluir promoção ${p.nome}`} title="Excluir"><Trash2 className="h-4 w-4" aria-hidden="true" /></AcaoDaLinha>
      </AcoesDaLinha>
    </li>
  );
}

function BotaoNovaPromocao({ aoClicar }) {
  return <PrimeButton onClick={aoClicar}><Plus className="h-4 w-4" aria-hidden="true" /> Nova promoção</PrimeButton>;
}

export function PromocoesAdmin({ fuso, promocoes = [], produtos = [], categoriasDb = [], addPromocao, editarPromocao, togglePromocao, removerPromocao }) {
  const [filtroStatus, setFiltroStatus] = useState("todas"); // todas | vigentes | ativas | inativas
  const [filtroTipo, setFiltroTipo] = useState("todos");
  const [busca, setBusca] = useState("");
  const [emEdicao, setEmEdicao] = useState(null); // promoção | "novo"
  const [paraExcluir, setParaExcluir] = useState(null);
  const [excluindo, setExcluindo] = useState(false);

  const termo = busca.trim().toLowerCase();
  const agora = new Date();
  const estaVigente = (p) => Boolean(p.ativo && promocaoVigente(p, agora, fuso));
  const PASSA_NO_STATUS = { todas: () => true, vigentes: estaVigente, ativas: (p) => p.ativo, inativas: (p) => !p.ativo };
  const passaNoStatus = PASSA_NO_STATUS[filtroStatus];
  const passaNoTipo = (p) => filtroTipo === "todos" || p.tipo === filtroTipo;
  const passaNaBusca = (p) => !termo || `${p.nome} ${p.descricao || ""} ${rotuloDoTipo(p.tipo)}`.toLowerCase().includes(termo);
  const visiveis = promocoes
    .filter((p) => passaNoStatus(p) && passaNoTipo(p) && passaNaBusca(p))
    .sort((a, b) => Number(b.ativo) - Number(a.ativo) || String(a.nome).localeCompare(String(b.nome), "pt-BR"));

  const semFiltro = filtroStatus === "todas" && filtroTipo === "todos" && !termo;

  const nomeDoProduto = (id) => produtos.find((x) => x.id === id)?.name || null;
  const nomeDaCategoria = (id) => categoriasDb.find((x) => x.id === id)?.nome || null;

  async function excluirConfirmada() {
    if (!paraExcluir || excluindo) return; // trava clique duplo
    setExcluindo(true);
    await removerPromocao(paraExcluir.id);
    setExcluindo(false);
    setParaExcluir(null);
  }

  async function salvar(dados) {
    const gravou = emEdicao === "novo" ? await addPromocao(dados) : await editarPromocao(emEdicao.id, dados);
    if (gravou) setEmEdicao(null);
  }

  return (
    <main className="space-y-5">
      <PageHeader
        titulo="Promoções"
        descricao="Planeje campanhas, destaque produtos e acompanhe onde cada oferta será exibida."
        acao={<BotaoNovaPromocao aoClicar={() => setEmEdicao("novo")} />}
      />

      {promocoes.length > 0 && (
        <BarraDaLista>
          <CampoBusca rotulo="Buscar promoção" placeholder="Buscar promoção" valor={busca} onMudar={setBusca} />
          <FiltroContado valor={filtroStatus} onMudar={setFiltroStatus}
            opcoes={[["todas", "Todas"], ["vigentes", "Valendo agora"], ["ativas", "Ativas"], ["inativas", "Inativas"]].map(([id, nome]) => [id, nome, promocoes.filter(PASSA_NO_STATUS[id]).length])} />
          <div className="w-full sm:w-44">
            <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} aria-label="Filtrar por tipo de promoção" className={CAMPO_SELECT_CLS}>
              <option value="todos">Todos os tipos</option>
              {TIPOS_PROMOCAO.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
        </BarraDaLista>
      )}

      {visiveis.length === 0 ? (
        <EmptyState
          icone={<IconPromocao />}
          titulo={`Nenhuma promoção ${semFiltro ? "cadastrada" : "encontrada neste filtro"}.`}
          dica={semFiltro ? "Crie sua primeira campanha para destacar ofertas no cardápio e no tablet." : "Ajuste a busca ou os filtros para ver outras promoções."}
          acao={semFiltro ? <BotaoNovaPromocao aoClicar={() => setEmEdicao("novo")} /> : null}
        />
      ) : (
        <ul className={CLASSE_LISTA} aria-label="Promoções">
          {visiveis.map((p) => (
            <LinhaDaPromocao
              key={p.id}
              promocao={p}
              vigente={estaVigente(p)}
              nomesProdutos={idsDeProdutos(p).map(nomeDoProduto).filter(Boolean)}
              nomeCategoria={nomeDaCategoria(p.categoriaId)}
              aoAlternar={() => togglePromocao(p.id)}
              aoEditar={() => setEmEdicao(p)}
              aoExcluir={() => setParaExcluir(p)}
            />
          ))}
        </ul>
      )}

      {emEdicao && (
        <PromocaoModal
          fuso={fuso}
          promocao={emEdicao === "novo" ? null : emEdicao}
          produtos={produtos}
          categoriasDb={categoriasDb}
          onFechar={() => setEmEdicao(null)}
          onSalvar={salvar}
        />
      )}
      {paraExcluir && (
        <ConfirmModal
          tema="claro"
          titulo="Excluir promoção?"
          mensagem={<>Você está prestes a excluir a promoção <b className="font-semibold text-[var(--pp-text)]">{paraExcluir.nome}</b>.<br />Esta ação não poderá ser desfeita.</>}
          confirmar="Excluir promoção"
          processando={excluindo}
          textoProcessando="Excluindo..."
          focoInicial
          escFecha
          onConfirmar={excluirConfirmada}
          onCancelar={() => !excluindo && setParaExcluir(null)}
        />
      )}
    </main>
  );
}

// ── Janela de cadastro ──────────────────────────────────────

function formularioInicial(promocao) {
  return {
    nome: promocao?.nome || "",
    descricao: promocao?.descricao || "",
    tipo: promocao?.tipo || "percentual",
    descontoPercent: promocao?.descontoPercent ?? "",
    descontoValor: promocao?.descontoValor ?? "",
    produtoIds: idsDeProdutos(promocao),
    categoriaId: promocao?.categoriaId || "",
    dataInicio: promocao?.dataInicio || "",
    dataFim: promocao?.dataFim || "",
    horaInicio: promocao?.horaInicio || "",
    horaFim: promocao?.horaFim || "",
    diasSemana: Array.isArray(promocao?.diasSemana) ? promocao.diasSemana : [],
    mostrarCardapio: promocao?.mostrarCardapio !== false,
    mostrarTablet: promocao?.mostrarTablet !== false,
    ativo: promocao?.ativo !== false,
  };
}

// Regras de validação do formulário. Ao EDITAR, o início original é mantido
// mesmo que já tenha passado (não bloqueia promoções em andamento).
function validarFormulario(f, promocao, hoje, horaAgora) {
  const dataInvalida = f.dataInicio && f.dataFim && f.dataFim < f.dataInicio;
  const horaInvalida = f.horaInicio && f.horaFim && f.horaFim < f.horaInicio;
  const inicioRetroativo = f.dataInicio && f.dataInicio < hoje && f.dataInicio !== (promocao?.dataInicio || "");
  const horaRetroativa = !inicioRetroativo && f.dataInicio === hoje && f.horaInicio && f.horaInicio < horaAgora && f.horaInicio !== (promocao?.horaInicio || "");

  const bruto = f.tipo === "percentual" ? f.descontoPercent : f.descontoValor;
  const valor = Number(String(bruto).replace(",", "."));
  let beneficioInvalido = false;
  if (f.tipo === "percentual") beneficioInvalido = !(valor > 0 && valor <= 100);
  else if (f.tipo === "valor" || f.tipo === "combo") beneficioInvalido = !(valor > 0);

  const valido = f.nome.trim() && !beneficioInvalido && !dataInvalida && !horaInvalida && !inicioRetroativo && !horaRetroativa;
  return { dataInvalida, horaInvalida, inicioRetroativo, horaRetroativa, beneficioInvalido, valido };
}

function mensagemBeneficio(tipo) {
  if (tipo === "percentual") return "Informe um desconto entre 1% e 100%.";
  if (tipo === "combo") return "Informe um preço de combo maior que zero.";
  return "Informe um desconto maior que zero.";
}

function classeBordaErro(erro) {
  return erro ? "!border-[#C81E4A]" : "";
}

function CampoDesconto({ rotulo, modo, valor, placeholder, aoMudar, filtro }) {
  return (
    <>
      <span className={CAMPO_LABEL_CLS}>{rotulo}</span>
      <input aria-label={rotulo} inputMode={modo} value={valor} onChange={(e) => aoMudar(e.target.value.replace(filtro, ""))} placeholder={placeholder} className={CAMPO_INPUT_CLS} />
    </>
  );
}

export function PromocaoModal({ fuso, promocao, produtos = [], categoriasDb = [], onSalvar, onFechar }) {
  const [f, setF] = useState(() => formularioInicial(promocao));
  const [produtoNovo, setProdutoNovo] = useState(""); // select temporário p/ adicionar produto

  const { data: hoje, horaMinuto: horaAgora } = relogioDaLoja(new Date(), fuso);
  const { dataInvalida, horaInvalida, inicioRetroativo, horaRetroativa, beneficioInvalido, valido } = validarFormulario(f, promocao, hoje, horaAgora);
  const alterar = (parcial) => setF((atual) => ({ ...atual, ...parcial }));

  function alternarDia(dia) {
    setF((atual) => ({
      ...atual,
      diasSemana: atual.diasSemana.includes(dia)
        ? atual.diasSemana.filter((d) => d !== dia)
        : [...atual.diasSemana, dia].sort(),
    }));
  }
  function incluirProduto(id) {
    const numero = Number(id);
    if (!numero || f.produtoIds.includes(numero)) return;
    setF((atual) => ({ ...atual, produtoIds: [...atual.produtoIds, numero] }));
  }
  const retirarProduto = (id) => setF((atual) => ({ ...atual, produtoIds: atual.produtoIds.filter((x) => x !== id) }));
  const nomeProdutoOuId = (id) => produtos.find((p) => p.id === id)?.name || `#${id}`;
  const produtosLivres = produtos.filter((p) => !f.produtoIds.includes(p.id));
  const tipoComValor = f.tipo === "percentual" || f.tipo === "valor";

  return (
    <PrimeModal titulo={promocao ? "Editar promoção" : "Nova promoção"} subtitulo="Configure benefício, público e período" onFechar={onFechar} maxWidth="max-w-3xl"
      footer={<>
        <PrimeButton variante="ghost" onClick={onFechar}>Cancelar</PrimeButton>
        <PrimeButton onClick={() => valido && onSalvar(f)} disabled={!valido}>{promocao ? "Salvar alterações" : "Criar promoção"}</PrimeButton>
      </>}>
        <div className="space-y-5">
          <div className="rounded-xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] px-4 py-3 text-xs leading-5 text-[var(--pp-text-body)]">
            <b className="font-semibold text-[#012E46]">Dica:</b> use um nome curto, descreva o benefício e defina produtos ou categoria. Sem vínculo, a promoção pode ser aplicada de forma geral.
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="promocoes-nome-da-promocao" className={CAMPO_LABEL_CLS}>Nome da promoção *</label>
              <input id="promocoes-nome-da-promocao" autoFocus value={f.nome} onChange={(e) => alterar({ nome: e.target.value })} placeholder="Ex.: Terça do Hambúrguer" className={CAMPO_INPUT_CLS} />
            </div>
            <div>
              <label htmlFor="promocoes-descricao" className={CAMPO_LABEL_CLS}>Descrição</label>
              <input id="promocoes-descricao" value={f.descricao} onChange={(e) => alterar({ descricao: e.target.value })} placeholder="Detalhes da oferta" className={CAMPO_INPUT_CLS} />
            </div>
          </div>
          <div>
            <span className={CAMPO_LABEL_CLS}>Tipo de promoção</span>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {TIPOS_PROMOCAO.map((t) => {
                const escolhido = f.tipo === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={escolhido}
                    onClick={() => alterar({ tipo: t.id })}
                    className={`rounded-xl border px-2 py-2.5 text-center transition ${escolhido ? "border-[#012E46] bg-[#012E46]/10" : "border-[var(--pp-border)] bg-white hover:bg-[rgba(1,46,70,0.04)]"}`}
                  >
                    <t.Icone className="mx-auto h-[18px] w-[18px] text-[#012E46]" aria-hidden="true" />
                    <p className={`mt-1 text-xs font-semibold ${escolhido ? "text-[#012E46]" : "text-[var(--pp-text-muted)]"}`}>{t.label}</p>
                  </button>
                );
              })}
            </div>
          </div>
          {tipoComValor && (
            <div className="grid grid-cols-2 gap-3">
              {f.tipo === "percentual"
                ? <div><CampoDesconto rotulo="Desconto (%)" modo="numeric" valor={f.descontoPercent} placeholder="10" filtro={/[^\d.]/g} aoMudar={(v) => alterar({ descontoPercent: v })} /></div>
                : <div><CampoDesconto rotulo="Desconto (R$)" modo="decimal" valor={f.descontoValor} placeholder="5,00" filtro={/[^\d.,]/g} aoMudar={(v) => alterar({ descontoValor: v })} /></div>}
            </div>
          )}
          {beneficioInvalido && (tipoComValor || f.tipo === "combo") && (
            <p className="rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-3 py-2 text-xs font-semibold text-[#012E46]">
              {mensagemBeneficio(f.tipo)}
            </p>
          )}
          {f.tipo === "combo" && (
            <div>
              <CampoDesconto rotulo="Preço do combo (R$) *" modo="decimal" valor={f.descontoValor} placeholder="49,90" filtro={/[^\d.,]/g} aoMudar={(v) => alterar({ descontoValor: v })} />
              <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Preço fechado do combo. Selecione abaixo os <b className="font-semibold text-[#012E46]">produtos que compõem o combo</b> — o cliente adiciona todos de uma vez por este valor.</p>
            </div>
          )}
          <div>
            <label htmlFor="promocoes-produtos-da-oferta-opcional" className={CAMPO_LABEL_CLS}>Produtos da oferta (opcional)</label>
            <div className="flex gap-2">
              <select id="promocoes-produtos-da-oferta-opcional" value={produtoNovo} onChange={(e) => { incluirProduto(e.target.value); setProdutoNovo(""); }} className={CAMPO_SELECT_CLS}>
                <option value="">{produtosLivres.length ? "+ Adicionar produto…" : "Todos os produtos já adicionados"}</option>
                {produtosLivres.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            {f.produtoIds.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {f.produtoIds.map((id) => (
                  <span key={id} className="inline-flex items-center gap-1.5 rounded-full border border-[#012E46]/30 bg-[#012E46]/10 px-3 py-1 text-xs font-semibold text-[#012E46]">{nomeProdutoOuId(id)}
                    <button type="button" onClick={() => retirarProduto(id)} aria-label={`Remover ${nomeProdutoOuId(id)}`} className="relative -mr-1 flex h-6 w-6 items-center justify-center rounded-full text-[#C81E4A] before:absolute before:-inset-2 before:content-[\'\'] hover:bg-[rgba(200,30,74,0.12)]"><X className="h-3.5 w-3.5" aria-hidden="true" /></button></span>
                ))}
                <button type="button" onClick={() => alterar({ produtoIds: [] })} className="rounded-full px-2 py-1 text-xs font-semibold text-[var(--pp-text-muted)] underline hover:text-[var(--pp-text)]">limpar</button>
              </div>
            ) : <p className="mt-1.5 text-xs text-[var(--pp-text-muted)]">Selecione um ou mais produtos. Deixe vazio para a oferta valer no geral.</p>}
          </div>
          <div>
            <label htmlFor="promocoes-categoria-vinculada-opcional" className={CAMPO_LABEL_CLS}>Categoria vinculada (opcional)</label>
            <select id="promocoes-categoria-vinculada-opcional" value={f.categoriaId} onChange={(e) => alterar({ categoriaId: e.target.value ? Number(e.target.value) : "" })} className={CAMPO_SELECT_CLS}>
              <option value="">— Nenhuma —</option>
              {categoriasDb.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="promocoes-inicio" className={CAMPO_LABEL_CLS}>Início</label><input id="promocoes-inicio" type="date" min={promocao ? undefined : hoje} value={f.dataInicio || ""} onChange={(e) => alterar({ dataInicio: e.target.value })} className={`${CAMPO_INPUT_CLS} ${classeBordaErro(inicioRetroativo)}`} /></div>
            <div><label htmlFor="promocoes-fim" className={CAMPO_LABEL_CLS}>Fim</label><input id="promocoes-fim" type="date" min={f.dataInicio || hoje} value={f.dataFim || ""} onChange={(e) => alterar({ dataFim: e.target.value })} className={`${CAMPO_INPUT_CLS} ${classeBordaErro(dataInvalida)}`} /></div>
            <div><label htmlFor="promocoes-hora-inicio" className={CAMPO_LABEL_CLS}>Hora início</label><input id="promocoes-hora-inicio" type="time" value={f.horaInicio || ""} onChange={(e) => alterar({ horaInicio: e.target.value })} className={`${CAMPO_INPUT_CLS} ${classeBordaErro(horaRetroativa)}`} /></div>
            <div><label htmlFor="promocoes-hora-fim" className={CAMPO_LABEL_CLS}>Hora fim</label><input id="promocoes-hora-fim" type="time" value={f.horaFim || ""} onChange={(e) => alterar({ horaFim: e.target.value })} className={`${CAMPO_INPUT_CLS} ${classeBordaErro(horaInvalida)}`} /></div>
          </div>
          {inicioRetroativo && <p className={CLASSE_ALERTA_VERMELHO}><TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />A data de <b>Início</b> não pode ser retroativa. Use a data de hoje ({new Date(hoje + "T00:00").toLocaleDateString("pt-BR")}) ou futura.</p>}
          {horaRetroativa && <p className={CLASSE_ALERTA_VERMELHO}><TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />Como o início é hoje, a <b>Hora início</b> não pode ser anterior ao horário atual ({horaAgora}).</p>}
          {dataInvalida && <p className={CLASSE_ALERTA_VERMELHO}><TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />A data <b>Fim</b> é anterior à data <b>Início</b>. Assim a promoção nunca fica vigente — ajuste para salvar.</p>}
          {horaInvalida && <p className={CLASSE_ALERTA_VERMELHO}><TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />A <b>Hora fim</b> é anterior à <b>Hora início</b>. Para promoção que vira a madrugada, deixe a hora fim em branco.</p>}
          <div>
            <span className={CAMPO_LABEL_CLS}>Dias da semana válidos</span>
            <SeletorDiasSemana selecionados={f.diasSemana} onToggle={alternarDia} />
          </div>
          <div className="flex flex-wrap gap-2">
            {[["mostrarCardapio", "Exibir no cardápio externo"], ["mostrarTablet", "Exibir no tablet"]].map(([campo, texto]) => (
              <button
                key={campo}
                type="button"
                aria-pressed={!!f[campo]}
                onClick={() => alterar({ [campo]: !f[campo] })}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${f[campo] ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]"}`}
              >
                {f[campo] && <Check className="h-3.5 w-3.5" aria-hidden="true" />}{texto}
              </button>
            ))}
          </div>
        </div>
    </PrimeModal>
  );
}
