/**
 * Auditoria de recebimentos (migrations 404 e 409): depois da tesouraria, o financeiro valida cada recebimento.
 * Os sem alerta podem ir juntos, por caixa. Se a tesouraria não bateu, vão juntos com uma observação; os outros alertas são um a um. Quem decide é o banco.
 */
import { useEffect, useRef, useState } from "react";
import { Check, Download, RefreshCw, Search, TriangleAlert } from "lucide-react";
import FiltroPeriodo from "../../components/FiltroPeriodo.jsx";
import { CAMPO_INPUT_CLS, CAMPO_SELECT_CLS, PageHeader, PrimeButton } from "../../components/Prime.jsx";
import { AvisoErro, BarraDeAcoes, BotaoAcao, Carregando, Cartao, Paginador, Vazio } from "../../components/graficos/Graficos.jsx";
import {
  CABECALHO_CSV, POR_PAGINA, TEXTO_MINIMO, alertasDoRecebimento, buscarRecebimentos, desfazerValidacao, diaEHora, filtrosNaTela, fraseDaDiferenca, itensDoCaixa, linhaCsv, mensagemDaAuditoria, minuscula, resumoDosAlertas, textoDaDiferenca, textoDaSequencia,
  textoDasFormas, textoDoTipo, textoValido, validarRecebimentos,
} from "../../lib/auditoriaRecebimentos.js";
import { FiltroContado, Numeros } from "../../components/Lista.jsx";
import { confirmar } from "../../lib/confirmar.js";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { baixarCsv } from "../../lib/relatorios/exportacao.js";
import { dataHora, todasAsLinhas } from "../../lib/relatorios/historicos.js";
import DetalheDoRecebimento, { AvisoDaAuditoria } from "./financeiro/DetalheDoRecebimento.jsx";
import { useConsulta } from "./relatorios/useConsulta.js";

const COLUNAS = "xl:grid-cols-[7.5rem_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,1.5fr)_6.5rem_8.5rem]";
const TONS = { neutro: "bg-[#E8EDF0] text-[#012E46]", atencao: "bg-[#FFF4E5] text-[#012E46]", perigo: "bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)]" };
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function Situacao({ r, ocupado, onValidar }) {
  if (r.situacao === "validado") return <p className="text-[13px] font-semibold text-[var(--pp-success)]">Validado<span className="block text-xs font-normal text-[var(--pp-text-muted)]">{[r.validadoPor, dataHora(r.validadoEm)].filter(Boolean).join(", ")}</span></p>;
  if (r.situacao === "aguarda") return <p className="text-[13px] text-[var(--pp-text-muted)]">Aguarda tesouraria</p>;
  if (r.proprio) return <p className="text-[13px] text-[var(--pp-text-muted)]">Outra pessoa precisa validar</p>;
  return (
    <>
      <PrimeButton variante="ghost" className="min-h-11 w-full xl:w-auto" disabled={ocupado} aria-label={`Marcar ${r.referencia} como conferido`} onClick={() => onValidar(r)}>Conferido</PrimeButton>
      {r.mudou && <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Mudou depois de validado</p>}
    </>
  );
}

function CaixasDoPeriodo({ caixas, ocupado, onValidarJuntos, onValidarComObservacao, onVerResto, onTesouraria }) {
  const [todos, setTodos] = useState(false);
  if (!caixas.length) return null;
  const naTela = todos ? caixas : caixas.slice(0, 4);
  return (
    <section aria-label="Caixas do período" className="rounded-xl border border-[var(--pp-border)] bg-white">
      <ul className="divide-y divide-[var(--pp-border)]">
        {naTela.map((c) => (
          <li key={c.id} data-testid="auditoria-caixa" className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-[13px]">
            <div className="min-w-0 flex-[1_1_11rem]">
              <p className="font-semibold text-[var(--pp-text)]">{c.nome}</p>
              <p className="text-xs text-[var(--pp-text-muted)]">{c.aberto ? "Ainda aberto" : `Fechado em ${dataHora(c.fechadoEm)}${Number(c.diferenca) ? `, com diferença de ${formatCurrency(c.diferenca)} no fechamento` : ""}`}</p>
            </div>
            <div className="min-w-0 flex-[2_1_14rem]">
              {c.conferido
                ? <>
                  {c.tesouraria
                    ? <><p className="font-semibold text-[var(--pp-danger)]">Tesouraria não bateu. {textoDaDiferenca(c.tesouraria)}</p>{c.tesouraria.justificativa && <p className="break-words text-[var(--pp-text)]">Justificativa: {c.tesouraria.justificativa}</p>}</>
                    : <p className="font-semibold text-[var(--pp-success)]">Tesouraria conferida</p>}
                  <p className="text-xs text-[var(--pp-text-muted)]">{[c.conferidoPor && `Por ${c.conferidoPor}`, dataHora(c.conferidoEm)].filter(Boolean).join(", ")}</p>
                </>
                : <><p className="font-semibold text-[var(--pp-text)]">{c.aberto ? "Aguardando o fechamento" : "Aguardando a tesouraria"}</p><p className="text-xs text-[var(--pp-text-muted)]">A validação libera depois da conferência</p></>}
            </div>
            {c.conferido && c.juntos.length > 0 && <PrimeButton className="min-h-11 max-sm:w-full" disabled={ocupado} onClick={() => onValidarJuntos(c)}>{c.juntos.length === 1 ? "Validar o sem pendência" : `Validar os ${c.juntos.length} sem pendência`}</PrimeButton>}
            {c.conferido && c.comDiferenca?.length > 0 && <PrimeButton variante="ghost" className="min-h-11 max-sm:w-full" disabled={ocupado} onClick={() => onValidarComObservacao(c)}>{c.comDiferenca.length === 1 ? "Validar com observação" : `Validar os ${c.comDiferenca.length} com observação`}</PrimeButton>}
            {c.conferido && c.umAUm > 0 && <PrimeButton variante="ghost" className="min-h-11 max-sm:w-full" onClick={() => onVerResto(c)}>Ver {c.umAUm} para conferir um a um</PrimeButton>}
            {!c.conferido && !c.aberto && <PrimeButton variante="ghost" className="min-h-11 max-sm:w-full" onClick={onTesouraria}>Ir para a tesouraria</PrimeButton>}
          </li>
        ))}
      </ul>
      {caixas.length > naTela.length && <div className="border-t border-[var(--pp-border)] p-2 text-center"><PrimeButton variante="ghost" className="min-h-11" onClick={() => setTodos(true)}>Mostrar todos os {caixas.length} caixas</PrimeButton></div>}
    </section>
  );
}

function Linha({ r, ocupado, onValidar, onAbrir }) {
  const alertas = alertasDoRecebimento(r);
  return (
    <li data-testid={`recebimento-${r.referencia}`} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 text-[13px] ${COLUNAS}`}>
      <div className="min-w-0">
        <button type="button" onClick={() => onAbrir(r.referencia)} className="min-h-11 whitespace-nowrap text-left font-semibold text-[#012E46] underline underline-offset-[3px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F38525] xl:min-h-8">{r.referencia}</button>
        <p className="text-xs text-[var(--pp-text-muted)]">{dataHora(r.quando)}</p>
      </div>
      <p className={`text-right font-semibold tabular-nums text-[var(--pp-text)] xl:order-6 ${r.alertas.includes("estornado") ? "line-through opacity-70" : ""}`}>{formatCurrency(r.valor)}</p>
      <p className="col-span-2 min-w-0 break-words font-semibold text-[var(--pp-text)] xl:order-2 xl:col-span-1">{r.mesa || r.cliente || "Venda"}<span className="block text-xs font-normal text-[var(--pp-text-muted)]">{textoDoTipo(r)}</span></p>
      <p className={`col-span-2 min-w-0 break-words xl:order-3 xl:col-span-1 ${r.caixa ? "" : "font-semibold"}`}>{r.caixa || "Sem caixa"}<span className="block text-xs font-normal text-[var(--pp-text-muted)]">{r.operador || "—"}</span></p>
      <p className="col-span-2 min-w-0 break-words xl:order-4 xl:col-span-1">{textoDasFormas(r.formas)}</p>
      <div className={`col-span-2 min-w-0 space-y-1.5 xl:order-5 xl:col-span-1 ${alertas.length ? "" : "max-xl:hidden"}`}>
        {alertas.length ? alertas.map((a) => (
          <p key={a.chave}><span className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${TONS[a.tom]}`}>{a.texto}</span>{a.detalhe && <span className="block text-xs text-[var(--pp-text-muted)]">{a.detalhe}</span>}</p>
        )) : <span className="text-[var(--pp-text-muted)]">Nada a conferir</span>}
      </div>
      <div className="col-span-2 min-w-0 xl:order-7 xl:col-span-1"><Situacao r={r} ocupado={ocupado} onValidar={onValidar} /></div>
    </li>
  );
}

export default function AuditoriaRecebimentosAdmin({ supabase, lojaId, onTesouraria }) {
  const [periodo, setPeriodo] = useState("ontem");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const [digitado, setDigitado] = useState("");
  const [busca, setBusca] = useState("");
  const [caixa, setCaixa] = useState("");
  const [filtro, setFiltro] = useState("");
  const [pagina, setPagina] = useState(1);
  const [aberto, setAberto] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const lista = useRef(null);
  // O "deu certo" some sozinho; o erro fica até a próxima ação.
  useEffect(() => {
    if (aviso?.tipo !== "ok") return undefined;
    const espera = setTimeout(() => setAviso(null), 8000);
    return () => clearTimeout(espera);
  }, [aviso]);

  // A busca espera a pessoa parar de digitar.
  useEffect(() => {
    const espera = setTimeout(() => { setBusca(digitado); setPagina(1); }, 400);
    return () => clearTimeout(espera);
  }, [digitado]);
  // Trocar o período pode tirar da lista o caixa escolhido.
  const mudarPeriodo = (muda) => (v) => { muda(v); setPagina(1); setCaixa(""); };
  const escolher = (muda) => (v) => { muda(v); setPagina(1); };

  const consulta = { lojaId, periodo, ini, fim, busca, caixa, filtro };
  const { dados, erro, carregando, atualizar } = useConsulta(() => buscarRecebimentos(supabase, { ...consulta, pagina }), JSON.stringify([consulta, pagina]));

  async function fazer(acao, texto) {
    setOcupado(true); setAviso(null);
    try { const r = await acao(); setAviso({ tipo: "ok", texto: texto(r) }); return true; }
    catch (e) { setAviso({ tipo: "erro", texto: mensagemDaAuditoria(e) }); return false; }
    finally { setOcupado(false); atualizar(); }
  }

  async function validar(r) {
    const alertas = alertasDoRecebimento(r);
    const observacao = await confirmar({
      titulo: `Validar ${r.referencia}`, confirmar: "Marcar como conferido", desistir: "Cancelar", perigo: false,
      mensagem: `${[r.mesa, textoDasFormas(r.formas), formatCurrency(r.valor)].filter(Boolean).join(" · ")}.${alertas.length ? ` Atenção: ${resumoDosAlertas(r)}.${r.tesourariaResultado ? ` No caixa: ${minuscula(fraseDaDiferenca(r.tesourariaResultado))}` : ""}` : ""} Fica gravado o seu nome, com data e hora.`,
      campo: { rotulo: alertas.length ? `Observação (pelo menos ${TEXTO_MINIMO} letras)` : "Observação (opcional)", obrigatorio: alertas.length > 0, valido: alertas.length ? textoValido : undefined },
    });
    return observacao === null ? false : fazer(() => validarRecebimentos(supabase, lojaId, [r], observacao), () => `${r.referencia} validado.`);
  }

  const textoDoLote = (r) => `${plural(r.validados, "recebimento validado", "recebimentos validados")}.${r.pulados ? ` ${plural(r.pulados, "não entrou: mudou ou já estava validado", "não entraram: mudaram ou já estavam validados")}. Confira a lista.` : ""}`;
  async function validarJuntos(c) {
    const n = c.juntos.length;
    const sim = await confirmar({
      titulo: `Validar ${plural(n, "recebimento", "recebimentos")}`, confirmar: "Marcar como conferidos", desistir: "Cancelar", perigo: false,
      mensagem: `São os recebimentos de ${c.nome} sem nenhuma pendência no período escolhido. Os que têm algo a conferir continuam na lista. Fica gravado o seu nome, com data e hora.`,
    });
    if (sim !== null) await fazer(() => validarRecebimentos(supabase, lojaId, itensDoCaixa(c, c.juntos)), textoDoLote);
  }

  // A diferença é do caixa, não de uma venda: uma observação vale para todos os que só têm esse alerta.
  async function validarComObservacao(c) {
    const observacao = await confirmar({
      titulo: `Validar ${plural(c.comDiferenca.length, "recebimento", "recebimentos")}`, confirmar: "Marcar como conferidos", desistir: "Cancelar", perigo: false,
      mensagem: `A tesouraria de ${c.nome} não bateu. ${fraseDaDiferenca(c.tesouraria)}${c.umAUm > 0 ? ` ${c.umAUm === 1 ? "Outro 1 fica" : `Outros ${c.umAUm} ficam`} para conferir um a um.` : ""} A sua observação fica gravada em cada recebimento, com o seu nome, data e hora.`,
      campo: { rotulo: `Observação (pelo menos ${TEXTO_MINIMO} letras)`, obrigatorio: true, valido: textoValido },
    });
    if (observacao !== null) await fazer(() => validarRecebimentos(supabase, lojaId, itensDoCaixa(c, c.comDiferenca), observacao), textoDoLote);
  }

  async function desfazer(r) {
    const motivo = await confirmar({
      titulo: `Desfazer a validação de ${r.referencia}`, confirmar: "Desfazer", desistir: "Voltar",
      mensagem: "O recebimento volta para a lista a validar. A validação anterior continua no histórico.",
      campo: { rotulo: `Motivo (pelo menos ${TEXTO_MINIMO} letras)`, obrigatorio: true, valido: textoValido },
    });
    return motivo === null ? false : fazer(() => desfazerValidacao(supabase, lojaId, r.referencia, motivo), () => `Validação de ${r.referencia} desfeita.`);
  }

  function verResto(c) {
    setCaixa(String(c.id)); setFiltro("um_a_um"); setPagina(1); setDigitado(""); setBusca("");
    lista.current?.scrollIntoView?.({ block: "start" });
  }

  async function exportar() {
    setExportando(true); setAviso(null);
    try {
      const linhas = await todasAsLinhas((p) => buscarRecebimentos(supabase, { ...consulta, ...p }));
      baixarCsv(`auditoria-de-recebimentos-${periodo}.csv`, CABECALHO_CSV, linhas.map(linhaCsv));
    } catch (e) { setAviso({ tipo: "erro", texto: mensagemDaAuditoria(e) }); }
    setExportando(false);
  }

  const sequencia = textoDaSequencia(dados?.sequencia);
  const r = dados?.resumo;
  const semDados = erro ? <AvisoErro mensagem={mensagemDaAuditoria(erro)} onTentar={atualizar} />
    : !dados ? <Carregando rotulo="Carregando os recebimentos…" />
      : dados.ausente ? <Vazio titulo="Auditoria ainda não disponível." dica="Ela aparece depois da atualização do banco de dados (404)." /> : null;

  return (
    <main className="space-y-3">
      <PageHeader titulo="Auditoria de recebimentos" descricao="Validação do financeiro, depois da conferência da tesouraria. Cada recebimento tem uma referência própria, que não muda."
        acao={<FiltroPeriodo valor={periodo} onMudar={mudarPeriodo(setPeriodo)} ini={ini} fim={fim} onIni={mudarPeriodo(setIni)} onFim={mudarPeriodo(setFim)} />} />
      {semDados || (
        <div className="space-y-3" aria-busy={carregando}>
          <Numeros rotulo="Recebimentos do período" itens={[
            { rotulo: "Recebido, já sem os estornos", valor: formatCurrency(r.recebido), apoio: `${formatCurrency(r.estornado)} estornados` },
            { rotulo: "A validar", valor: formatCurrency(r.validar.valor), apoio: plural(r.validar.qtd, "recebimento", "recebimentos") },
            { rotulo: "Aguardam a tesouraria", valor: formatCurrency(r.aguarda.valor), apoio: plural(r.aguarda.qtd, "recebimento", "recebimentos") },
            { rotulo: "Validados", valor: formatCurrency(r.validado.valor), apoio: plural(r.validado.qtd, "recebimento", "recebimentos") },
          ]} />
          <CaixasDoPeriodo caixas={dados.caixas} ocupado={ocupado} onValidarJuntos={validarJuntos} onValidarComObservacao={validarComObservacao} onVerResto={verResto} onTesouraria={onTesouraria} />
          <div ref={lista}>
          <Cartao titulo="Recebimentos" descricao="Pagamento parcial e fechamento da conta aparecem separados, cada um com o que entrou naquele momento."
            acao={sequencia && (
              <p data-testid="auditoria-sequencia" role={sequencia.completa ? undefined : "alert"} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-semibold ${sequencia.completa ? "bg-[#ECFDF3] text-[var(--pp-success)]" : "bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)]"}`}>
                {sequencia.completa ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />}{sequencia.texto}
              </p>
            )}>
            <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_17rem_auto]">
              <label className="relative block min-w-0">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#98A2B3]" />
                <input aria-label="Buscar recebimento" value={digitado} onChange={(e) => setDigitado(e.target.value)} placeholder="Buscar recebimento" title="Busca por referência, cliente, mesa ou operador" className={`${CAMPO_INPUT_CLS} min-h-11 !pl-9 max-[359px]:!pl-8 max-[359px]:!pr-1`} />
              </label>
              <select aria-label="Caixa" value={caixa} onChange={(e) => escolher(setCaixa)(e.target.value)} className={`${CAMPO_SELECT_CLS} min-h-11 truncate max-[359px]:!px-2`}>
                <option value="">Todos os caixas</option>
                {dados.caixas.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.fechadoEm ? `, ${diaEHora(c.fechadoEm)}` : ", aberto"}</option>)}
                {dados.temSemCaixa && <option value="0">Sem caixa</option>}
              </select>
              <div className="min-w-0 sm:col-span-2 xl:col-span-1">
                <BarraDeAcoes>
                  <BotaoAcao icone={Download} onClick={exportar} disabled={exportando || !dados.total}>{exportando ? "Gerando…" : "Exportar"}</BotaoAcao>
                  <BotaoAcao icone={RefreshCw} onClick={atualizar} disabled={carregando}>Atualizar</BotaoAcao>
                </BarraDeAcoes>
              </div>
            </div>
            <div className="mb-3"><FiltroContado valor={filtro} onMudar={escolher(setFiltro)} opcoes={filtrosNaTela(dados.filtros, filtro).map((f) => [f.id, f.rotulo, dados.filtros[f.conta]])} /></div>
            {dados.linhas.length === 0 ? <Vazio titulo="Nenhum recebimento neste filtro." dica="Altere o período, a busca ou a situação." /> : (
              <div className="overflow-hidden rounded-xl border border-[var(--pp-border)]">
                <div aria-hidden="true" className={`hidden gap-x-3 bg-[#F4F7F8] px-4 py-2 text-xs font-semibold text-[var(--pp-text-muted)] xl:grid ${COLUNAS}`}>
                  <span>Referência</span><span>Conta</span><span>Caixa e operador</span><span>Forma</span><span>O que conferir</span><span className="text-right">Valor</span><span>Auditoria</span>
                </div>
                <ul className="divide-y divide-[var(--pp-border)] xl:border-t xl:border-[var(--pp-border)]">
                  {dados.linhas.map((l) => <Linha key={l.referencia} r={l} ocupado={ocupado} onValidar={validar} onAbrir={(ref) => { setAviso(null); setAberto(ref); }} />)}
                </ul>
              </div>
            )}
            <Paginador pagina={pagina} total={Number(dados.total) || 0} porPagina={POR_PAGINA} onMudar={setPagina} rotulo="recebimento(s)" />
          </Cartao>
          </div>
        </div>
      )}
      {!aberto && <div className="sticky bottom-3 z-20"><AvisoDaAuditoria aviso={aviso} /></div>}
      {aberto && <DetalheDoRecebimento supabase={supabase} lojaId={lojaId} referencia={aberto} ocupado={ocupado} aviso={aviso} onFechar={() => { setAberto(null); setAviso(null); }} onValidar={validar} onDesfazer={desfazer} />}
    </main>
  );
}
