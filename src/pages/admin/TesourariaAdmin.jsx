/**
 * Conferência da Tesouraria (migration 401), às cegas: a pessoa conta cada forma de pagamento, a contagem é
 * gravada, e só então aparecem o valor do sistema e o que o operador informou. Com o resultado na tela dá para
 * corrigir a forma de uma venda lançada errada no PDV, se a empresa permitir, e concluir.
 */
import { useState } from "react";
import { CAMPO_INPUT_CLS, CAMPO_LABEL_CLS, CampoMoeda, FilterChip, PageHeader, PrimeButton } from "../../components/Prime.jsx";
import { FiltroContado, Situacao } from "../../components/Lista.jsx";
import { AvisoErro, Carregando } from "../../components/graficos/Graficos.jsx";
import { QuebraDoCaixa } from "../../components/admin/QuebraDeCaixa.jsx";
import { confirmar } from "../../lib/confirmar.js";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { novaIdempotencyKey } from "../../lib/paymentService.js";
import {
  MOTIVO_MINIMO, buscarCaixasDaTesouraria, buscarCorrecoes, buscarResultado, comparar, concluirConferencia, gravarContagem, mensagemDaTesouraria, motivoValido,
  parcelasDasVendas, reabrirConferencia, textoDoImpedimento, trocasProvaveis,
} from "../../lib/tesouraria.js";
import CorrigirFormaModal from "./financeiro/CorrigirFormaModal.jsx";
import ListaDeCorrecoes from "./financeiro/ListaDeCorrecoes.jsx";
import { useConsulta } from "./relatorios/useConsulta.js";

const QUADRO = "overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white";
const TITULO = "border-b border-[var(--pp-border)] px-4 py-3 text-sm font-semibold text-[#012E46]";
const VENDAS_POR_VEZ = 10;
const diaEHora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const nomeDoCaixa = (c) => c.codigo || `Caixa ${c.id}`;
const comSinal = (v) => (v > 0 ? `+ ${formatCurrency(v)}` : v < 0 ? `− ${formatCurrency(-v)}` : formatCurrency(0));
const corDaDiferenca = (v) => (v < 0 ? "text-[var(--pp-danger)]" : v > 0 ? "text-[#B45309]" : "text-[var(--pp-success)]");
const Vazio = ({ children }) => <p className="px-4 py-5 text-sm text-[var(--pp-text-muted)]">{children}</p>;
const Erro = ({ children }) => (children ? <p role="alert" className="rounded-xl border border-[rgba(220,38,38,0.3)] bg-[rgba(220,38,38,0.08)] px-4 py-2.5 text-sm font-semibold text-[var(--pp-danger-text)]">{children}</p> : null);

function dadosDoCaixa(c) {
  return [c.pdv, c.operador && `operador ${c.operador}`, `fechou em ${diaEHora(c.fechadoEm)}`].filter(Boolean).join(" · ");
}

const LIMITE_MAXIMO = 200; // o do banco

function ListaDeCaixas({ supabase, lojaId, conferidos, onEscolher }) {
  const [limite, setLimite] = useState(60);
  const { dados, erro, atualizar } = useConsulta(() => buscarCaixasDaTesouraria(supabase, lojaId, conferidos, limite), `${lojaId}|${conferidos}|${limite}`);
  if (erro) return <AvisoErro mensagem={mensagemDaTesouraria(erro)} onTentar={atualizar} />;
  if (!dados) return <Carregando rotulo="Carregando os caixas…" />;
  if (dados.ausente) return <div className={QUADRO}><Vazio>Falta uma atualização do banco (401) para usar a conferência.</Vazio></div>;
  if (!dados.caixas.length) return <div className={QUADRO}><Vazio>{conferidos ? "Nenhum caixa conferido ainda." : "Nenhum caixa esperando conferência."}</Vazio></div>;
  return (
    <div className={QUADRO}>
    {!conferidos && <p className="border-b border-[var(--pp-border)] px-4 py-3 text-sm text-[var(--pp-text-muted)]">{dados.pendentes === 1 ? "1 caixa a conferir" : `${dados.pendentes} caixas a conferir`}</p>}
    <ul className="divide-y divide-[var(--pp-border)]">
      {dados.caixas.map((c) => (
        <li key={c.id} data-testid="tesouraria-caixa" className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0 flex-1 basis-52">
            <p className="font-semibold text-[var(--pp-text)]">{nomeDoCaixa(c)}</p>
            <p className="text-xs text-[var(--pp-text-muted)]">{dadosDoCaixa(c)}</p>
            {conferidos && <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Conferido em {diaEHora(c.conferidoEm)}{c.conferidoPor ? ` por ${c.conferidoPor}` : ""}</p>}
          </div>
          {conferidos && c.resultado && (
            <Situacao tom={c.resultado.bateu ? "ok" : "erro"}>{c.resultado.bateu ? "Bateu" : c.resultado.diferenca === 0 ? "Formas trocadas" : `Diferença ${comSinal(c.resultado.diferenca)}`}</Situacao>
          )}
          <PrimeButton variante={conferidos ? "ghost" : "blue"} className="min-h-11" onClick={() => onEscolher(c)}>{conferidos ? "Ver" : c.contagens ? "Continuar" : "Contar"}</PrimeButton>
        </li>
      ))}
    </ul>
    {dados.caixas.length === limite && limite < LIMITE_MAXIMO && <div className="border-t border-[var(--pp-border)] p-3 text-center"><PrimeButton variante="ghost" className="min-h-11" onClick={() => setLimite(LIMITE_MAXIMO)}>Mostrar mais antigos</PrimeButton></div>}
    </div>
  );
}

function Contagem({ caixa, supabase, onContado, onVoltar, recontagem }) {
  const [contado, setContado] = useState({});
  const [chave] = useState(novaIdempotencyKey);
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState(false);
  const formas = caixa.formas || ["Dinheiro"];
  const emBranco = formas.filter((f) => contado[f] == null);

  async function gravar(e) {
    e.preventDefault();
    if (gravando) return;
    const sim = await confirmar({
      titulo: "Gravar a contagem", confirmar: "Gravar e ver o resultado", desistir: "Revisar", perigo: false,
      mensagem: `Depois de gravada, a contagem não pode ser apagada; se errar, dá para contar de novo.${emBranco.length ? ` Em branco vale zero: ${emBranco.join(", ")}.` : ""}`,
    });
    if (sim === null) return;
    setGravando(true); setErro("");
    try { onContado(await gravarContagem(supabase, { caixaId: caixa.id, chave, contado: Object.fromEntries(formas.map((f) => [f, contado[f] ?? 0])) })); }
    catch (e2) { setErro(mensagemDaTesouraria(e2)); setGravando(false); }
  }

  return (
    <form onSubmit={gravar} className={QUADRO} data-testid="tesouraria-contagem">
      <h2 className={TITULO}>{recontagem ? "Contar de novo" : "Conte o que chegou à tesouraria"}</h2>
      <div className="space-y-4 p-4">
        <p className="text-sm text-[var(--pp-text-body)]">Conte o dinheiro e some os comprovantes de cada forma. O valor do sistema só aparece depois de gravar.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {formas.map((f, i) => <CampoMoeda key={f} rotulo={i === 0 /* a gaveta vem primeiro do banco */ ? `${f} (com o fundo de troco)` : f} value={contado[f] ?? null} autoFocus={i === 0} onChange={(v) => setContado((c) => ({ ...c, [f]: v }))} />)}
        </div>
        <Erro>{erro}</Erro>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <PrimeButton variante="ghost" className="min-h-11" onClick={onVoltar} disabled={gravando}>Voltar</PrimeButton>
          <PrimeButton type="submit" className="min-h-11" disabled={emBranco.length === formas.length} carregando={gravando}>Gravar contagem</PrimeButton>
        </div>
      </div>
    </form>
  );
}

function Comparacao({ resumo, semContagem }) {
  const { linhas } = resumo;
  const total = { forma: "Total", ...resumo, informado: null };
  const celula = (rotulo, conteudo, cor = "text-[var(--pp-text-body)]") => <span className={`tabular-nums sm:text-right ${cor}`}><span className="block text-xs font-normal text-[var(--pp-text-muted)] sm:hidden">{rotulo}</span>{conteudo}</span>;
  const linha = (l, forte) => (
    <div key={l.forma} data-testid="tesouraria-linha" className={`grid grid-cols-2 gap-x-3 gap-y-1 border-t border-[var(--pp-border)] px-4 py-2.5 text-sm sm:grid-cols-[1.4fr_1fr_1fr_1fr_1fr] ${forte ? "bg-[#F4F7F8] font-semibold" : ""}`}>
      <span className="col-span-2 min-w-0 break-words font-semibold text-[var(--pp-text)] sm:col-span-1">{l.forma}</span>
      {celula("Contado", semContagem ? "—" : formatCurrency(l.contado), "font-semibold text-[var(--pp-text)]")}
      {celula("Sistema", formatCurrency(l.esperado))}
      {celula("Operador informou", l.informado == null ? "—" : formatCurrency(l.informado))}
      {celula("Diferença", semContagem ? "—" : comSinal(l.diferenca), semContagem ? undefined : `font-semibold ${corDaDiferenca(l.diferenca)}`)}
    </div>
  );
  return (
    <section className={QUADRO} aria-label="Resultado da contagem">
      <h2 className="px-4 py-3 text-sm font-semibold text-[#012E46]">Resultado</h2>
      <div className="hidden grid-cols-[1.4fr_1fr_1fr_1fr_1fr] gap-3 border-t border-[var(--pp-border)] bg-[#F9FAFB] px-4 py-2 text-xs font-semibold text-[var(--pp-text-muted)] sm:grid">
        <span>Forma</span><span className="text-right">Contado</span><span className="text-right">Sistema</span><span className="text-right">Operador informou</span><span className="text-right">Diferença</span>
      </div>
      {linhas.map((l) => linha(l))}
      {linha(total, true)}
    </section>
  );
}

function VendasDoCaixa({ parcelas, podeCorrigir, permite, onCorrigir }) {
  const [forma, setForma] = useState("");
  const [limite, setLimite] = useState(VENDAS_POR_VEZ);
  const formas = [...new Set(parcelas.map((p) => p.forma))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const naTela = parcelas.filter((p) => !forma || p.forma === forma);
  return (
    <section className={QUADRO} aria-label="Vendas do caixa">
      <h2 className={TITULO}>Vendas do caixa</h2>
      {!permite && <p className="border-b border-[var(--pp-border)] px-4 py-3 text-sm text-[var(--pp-text-muted)]">Para corrigir uma venda lançada na forma errada, ligue “Permitir corrigir a forma de pagamento?” em Parâmetros do caixa.</p>}
      {formas.length > 1 && (
        <div className="flex flex-wrap gap-2 border-b border-[var(--pp-border)] px-4 py-3">
          {[["", "Todas"], ...formas.map((f) => [f, f])].map(([id, l]) => <FilterChip key={id} size="sm" selected={forma === id} label={l} onClick={() => { setForma(id); setLimite(VENDAS_POR_VEZ); }} />)}
        </div>
      )}
      {!naTela.length && <Vazio>Nenhuma venda ligada a este caixa.</Vazio>}
      <ul className="divide-y divide-[var(--pp-border)]">
        {naTela.slice(0, limite).map((p) => (
          <li key={p.chave} data-testid="tesouraria-venda" className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 text-sm ${p.sugestao ? "bg-[rgba(243,133,37,0.10)]" : ""}`}>
            <div className="min-w-0 flex-1 basis-44">
              <p className="break-words font-semibold text-[var(--pp-text)]">{p.forma} <span className="font-normal text-[var(--pp-text-muted)]">· {[p.venda.mesa, p.venda.referencia].filter(Boolean).join(" · ") || "Venda"}</span></p>
              <p className="text-xs text-[var(--pp-text-muted)]">{[diaEHora(p.venda.quando), p.venda.parcelas.length > 1 && `parte de ${formatCurrency(p.venda.total)}`, p.venda.comNota && "com nota fiscal", textoDoImpedimento(p.motivo)].filter(Boolean).join(" · ")}</p>
              {p.sugestao && <p className="text-xs font-semibold text-[#012E46]">Tem o valor que falta: pode ter sido {p.sugestao}.</p>}
            </div>
            <span className="font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
            {podeCorrigir && !p.motivo && <PrimeButton variante="ghost" className="min-h-11" aria-label={`Corrigir a forma: ${p.forma}, ${formatCurrency(p.valor)}, ${p.venda.mesa || "venda"}`} onClick={() => onCorrigir(p)}>Corrigir</PrimeButton>}
          </li>
        ))}
      </ul>
      {naTela.length > limite && <div className="border-t border-[var(--pp-border)] p-3 text-center"><PrimeButton variante="ghost" className="min-h-11" onClick={() => setLimite((n) => n + VENDAS_POR_VEZ)}>Mostrar mais ({naTela.length - limite})</PrimeButton></div>}
    </section>
  );
}

function Resultado({ resultado: r, onResultado: setR, supabase, formasPagamento, onRecontar, onMudou, onVoltar }) {
  const [corrigindo, setCorrigindo] = useState(null);
  const [fundo, setFundo] = useState(r.proximoFundo ?? null);
  const [justificativa, setJustificativa] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [gravando, setGravando] = useState(false);
  const conferido = r.situacao === "conferido";
  const semContagem = !r.contagens; // conferido antes da 401
  const resumo = comparar(r.formas);
  const trocas = conferido || semContagem ? [] : trocasProvaveis(resumo.linhas);
  const podeCorrigir = r.permiteCorrigir && !conferido;

  async function fazer(acao, depois) {
    setGravando(true); setErro(""); setAviso("");
    try { await depois(await acao()); } catch (e) { setErro(mensagemDaTesouraria(e)); }
    setGravando(false);
  }
  const concluir = () => fazer(() => concluirConferencia(supabase, { caixaId: r.caixaId, contagem: r.contagens, proximoFundo: fundo, justificativa: justificativa.trim() }), (novo) => { setR(novo); setAviso("Conferência concluída."); onMudou(); });
  async function reabrir() {
    const motivo = await confirmar({
      titulo: "Reabrir a conferência", confirmar: "Reabrir", desistir: "Voltar", perigo: false,
      mensagem: "O caixa volta para a lista a conferir. As contagens e as correções continuam no histórico.",
      campo: { rotulo: `Motivo (pelo menos ${MOTIVO_MINIMO} letras)`, obrigatorio: true, valido: motivoValido },
    });
    if (motivo === null) return;
    await fazer(() => reabrirConferencia(supabase, { caixaId: r.caixaId, motivo }), () => { onMudou(); onVoltar(); });
  }

  return (
    <div className="space-y-4">
      {aviso && <p role="status" className="rounded-xl border border-[var(--pp-success-border)] bg-[var(--pp-success-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--pp-success-text)]">{aviso}</p>}
      <Comparacao resumo={resumo} semContagem={semContagem} />
      {!semContagem && <QuebraDoCaixa supabase={supabase} caixaId={r.caixaId} conferido={conferido} diferenca={resumo.diferenca} />}
      {r.estornos > 0 && <p className="text-sm text-[var(--pp-text-muted)]">O valor do sistema já desconta {formatCurrency(r.estornos)} de estornos feitos neste caixa.</p>}
      {trocas.map((t) => (
        <p key={t.de} data-testid="tesouraria-troca" className="rounded-xl border border-[rgba(243,133,37,0.35)] bg-[rgba(243,133,37,0.10)] px-4 py-3 text-sm text-[var(--pp-text)]">
          Falta em <b>{t.de}</b> e sobra em <b>{t.para}</b>: pode haver {formatCurrency(t.valor)} em venda lançada na forma errada.
        </p>
      ))}
      <VendasDoCaixa parcelas={parcelasDasVendas(r.vendas, trocas)} podeCorrigir={podeCorrigir} permite={r.permiteCorrigir || conferido} onCorrigir={setCorrigindo} />
      {r.semLigacao > 0 && <p className="text-sm text-[var(--pp-text-muted)]">{r.semLigacao === 1 ? "1 venda antiga não aparece" : `${r.semLigacao} vendas antigas não aparecem`} na lista: foram gravadas sem ligação com o caixa e não podem ser corrigidas.</p>}
      {r.correcoes.length > 0 && <section className={QUADRO} aria-label="Correções deste caixa"><h2 className={TITULO}>Correções deste caixa</h2><ListaDeCorrecoes correcoes={r.correcoes} /></section>}
      {r.historicoDeContagens.length > 0 && (
        <section className={QUADRO} aria-label="Contagens">
          <h2 className={TITULO}>Contagens</h2>
          <ul className="divide-y divide-[var(--pp-border)]">
            {r.historicoDeContagens.map((c) => (
              <li key={c.numero} className="px-4 py-3 text-sm">
                <p className="font-semibold text-[var(--pp-text)]">{c.numero}ª contagem <span className="font-normal text-[var(--pp-text-muted)]">· {[diaEHora(c.quando), c.por].filter(Boolean).join(" · ")}</span></p>
                <p className="mt-0.5 break-words text-xs text-[var(--pp-text-muted)]">{Object.entries(c.contado).filter(([, v]) => v > 0).map(([f, v]) => `${f} ${formatCurrency(v)}`).join(" · ") || "Tudo zero"}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={QUADRO} aria-label="Concluir">
        <h2 className={TITULO}>{conferido ? "Conferência concluída" : "Concluir"}</h2>
        <div className="space-y-4 p-4">
          {conferido ? (
            <p className="text-sm text-[var(--pp-text-body)]">
              {[r.conferidoPor && `Por ${r.conferidoPor}`, r.conferidoEm && diaEHora(r.conferidoEm), r.proximoFundo != null && `próximo fundo de troco ${formatCurrency(r.proximoFundo)}`].filter(Boolean).join(" · ")}
              {r.justificativa && <span className="mt-1 block break-words"><b>Justificativa:</b> {r.justificativa}</span>}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <CampoMoeda rotulo="Fundo de troco do próximo turno" value={fundo} onChange={setFundo} />
              {!resumo.bateu && (
                <div>
                  <label htmlFor="tesouraria-justificativa" className={CAMPO_LABEL_CLS}>Justificativa da diferença *</label>
                  <input id="tesouraria-justificativa" value={justificativa} maxLength={300} onChange={(e) => setJustificativa(e.target.value)} placeholder={`Pelo menos ${MOTIVO_MINIMO} letras`} className={CAMPO_INPUT_CLS} />
                </div>
              )}
            </div>
          )}
          <Erro>{erro}</Erro>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <PrimeButton variante="ghost" className="min-h-11" onClick={onVoltar} disabled={gravando}>Voltar à lista</PrimeButton>
            {conferido
              ? <PrimeButton variante="ghost" className="min-h-11" onClick={reabrir} disabled={gravando}>Reabrir</PrimeButton>
              : <>
                <PrimeButton variante="ghost" className="min-h-11" onClick={onRecontar} disabled={gravando}>Contar de novo</PrimeButton>
                <PrimeButton className="min-h-11" onClick={concluir} disabled={!resumo.bateu && !motivoValido(justificativa)} carregando={gravando}>Concluir conferência</PrimeButton>
              </>}
          </div>
        </div>
      </section>
      {corrigindo && (
        <CorrigirFormaModal parcela={corrigindo} formas={formasPagamento} supabase={supabase} onFechar={() => setCorrigindo(null)}
          onCorrigida={(k) => {
            setCorrigindo(null);
            fazer(() => buscarResultado(supabase, r.caixaId), (novo) => { setR(novo); setAviso(`Forma corrigida: ${k.de} passou para ${k.para}.`); });
          }} />
      )}
    </div>
  );
}

function CaixaEscolhido({ caixa, supabase, formasPagamento, onMudou, onVoltar }) {
  const jaContado = caixa.contagens > 0 || !!caixa.conferidoEm;
  const { dados, erro, atualizar } = useConsulta(() => (jaContado ? buscarResultado(supabase, caixa.id) : null), String(caixa.id));
  const [contado, setContado] = useState(null);
  const [contando, setContando] = useState(!jaContado);
  const resultado = contado || dados;
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--pp-border)] bg-white px-4 py-3">
        <p className="font-semibold text-[#012E46]">{nomeDoCaixa(caixa)}</p>
        <p className="text-xs text-[var(--pp-text-muted)]">{dadosDoCaixa(caixa)}</p>
      </div>
      {contando ? <Contagem caixa={caixa} supabase={supabase} recontagem={!!resultado} onVoltar={() => (resultado ? setContando(false) : onVoltar())} onContado={(r) => { setContado(r); setContando(false); onMudou(); }} />
        : erro ? <AvisoErro mensagem={mensagemDaTesouraria(erro)} onTentar={atualizar} />
        : !resultado ? <Carregando rotulo="Carregando a conferência…" />
        : <Resultado key={resultado.contagens} resultado={resultado} onResultado={setContado} supabase={supabase} formasPagamento={formasPagamento} onRecontar={() => setContando(true)} onMudou={onMudou} onVoltar={onVoltar} />}
    </div>
  );
}

function HistoricoDeCorrecoes({ supabase, lojaId }) {
  const { dados, erro, atualizar } = useConsulta(() => buscarCorrecoes(supabase, lojaId), String(lojaId));
  const [anteriores, setAnteriores] = useState([]);
  const [acabou, setAcabou] = useState(false);
  const [falha, setFalha] = useState("");
  if (erro) return <AvisoErro mensagem={mensagemDaTesouraria(erro)} onTentar={atualizar} />;
  if (!dados) return <Carregando rotulo="Carregando as correções…" />;
  const todas = [...dados, ...anteriores];
  async function mais() {
    setFalha("");
    try { const novas = await buscarCorrecoes(supabase, lojaId, todas.at(-1).id); setAnteriores((a) => [...a, ...novas]); setAcabou(novas.length < 100); }
    catch (e) { setFalha(mensagemDaTesouraria(e)); }
  }
  return (
    <section className={QUADRO} aria-label="Correções de forma de pagamento">
      {todas.length ? <ListaDeCorrecoes correcoes={todas} /> : <Vazio>Nenhuma forma de pagamento foi corrigida.</Vazio>}
      {falha && <div className="p-3"><Erro>{falha}</Erro></div>}
      {dados.length === 100 && !acabou && <div className="border-t border-[var(--pp-border)] p-3 text-center"><PrimeButton variante="ghost" className="min-h-11" onClick={mais}>Mostrar anteriores</PrimeButton></div>}
    </section>
  );
}

export default function TesourariaAdmin({ supabase, lojaId, formasPagamento = [], onMudou }) {
  const [aba, setAba] = useState("pendentes");
  const [caixa, setCaixa] = useState(null);
  const formas = formasPagamento.filter((f) => f.lojaId == null || f.lojaId === lojaId);
  const trocarAba = (id) => { setAba(id); setCaixa(null); };
  return (
    <main className="space-y-4">
      <PageHeader titulo="Conferência da tesouraria" descricao="Conte primeiro; o valor do sistema aparece depois." />
      <FiltroContado rotulo="Seções da tesouraria" valor={aba} onMudar={trocarAba} opcoes={[["pendentes", "A conferir"], ["conferidos", "Conferidos"], ["correcoes", "Correções"]]} />
      {caixa ? <CaixaEscolhido key={caixa.id} caixa={caixa} supabase={supabase} formasPagamento={formas} onMudou={() => onMudou?.()} onVoltar={() => setCaixa(null)} />
        : aba === "correcoes" ? <HistoricoDeCorrecoes supabase={supabase} lojaId={lojaId} />
        : <ListaDeCaixas key={aba} supabase={supabase} lojaId={lojaId} conferidos={aba === "conferidos"} onEscolher={setCaixa} />}
    </main>
  );
}
