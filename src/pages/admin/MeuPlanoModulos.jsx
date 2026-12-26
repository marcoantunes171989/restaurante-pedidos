// ════════════════════════════════════════════════════════════
//  Meu Plano — módulos da empresa: o que está ativo, em demonstração
//  e o que pode ser adquirido à parte. O administrador geral ajusta o
//  módulo inteiro ou tela por tela; cada mudança fica no histórico.
// ════════════════════════════════════════════════════════════
import { useEffect, useState } from "react";
import { Check, Clock, Lock, Settings2 } from "lucide-react";
import ModalCentral from "../../components/ModalCentral";
import { CAMPO_INPUT_CLS, CAMPO_LABEL_CLS } from "../../components/Prime";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { dataLocal } from "../../lib/periodos.js";
import { planoIncluiTela, telaLiberadaNaEmpresa } from "../../lib/plans.js";
import { DIAS_DEMO, MODULOS_CATALOGO, ajusteDe, nomeDoAlvo, situacaoModulo } from "../../lib/modulos.js";
import { CarregandoTexto } from "../../components/Estados.jsx";

const CARTAO = "rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5";
const TITULO = "text-base font-semibold tracking-tight text-[#012E46]";
const APOIO = "text-[13px] leading-5 text-[var(--pp-text-muted)]";
const ROTULO = "text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]";
const BTN = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50";
const BTN_CHEIO = `${BTN} border-[#012E46] bg-[#012E46] text-white hover:bg-[#0B4561]`;
const BTN_LINHA = `${BTN} border-[var(--pp-border)] bg-white text-[#012E46] hover:border-[#012E46]`;
const BTN_PERIGO = `${BTN} border-[rgba(200,30,74,0.35)] bg-white text-[#C81E4A] hover:bg-[rgba(200,30,74,0.06)]`;

const TOM = {
  ok: "bg-[rgba(94,140,49,0.12)] text-[#3F6420]",
  destaque: "bg-[rgba(243,133,37,0.12)] text-[#F38525]",
  erro: "bg-[rgba(200,30,74,0.1)] text-[#C81E4A]",
  neutro: "bg-[#F2F4F5] text-[var(--pp-text-muted)]",
};

// "1.049,90" ou "49.90" → número; vazio → null; texto inválido → NaN.
function lerValor(texto) {
  const t = String(texto).replace(/\s|R\$/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

const dataBR = (v) => (v ? dataLocal(v).toLocaleDateString("pt-BR") : "—");
const Selo = ({ tom = "neutro", children }) => <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${TOM[tom]}`}>{children}</span>;

// Como a tela está para a empresa, em poucas palavras.
function estadoDaTela(t) {
  if (t.ajuste?.modo === "demo") return { tom: "destaque", texto: `Demo até ${dataBR(t.ajuste.demoFim)}` };
  if (t.ajuste?.modo === "removido") return { tom: "erro", texto: "Removida" };
  if (t.liberada && t.ajuste?.modo === "contratado") return { tom: "ok", texto: "Adicional" };
  if (t.liberada && t.ajuste?.modo === "incluido" && !t.noPlano) return { tom: "ok", texto: "Incluída" };
  if (t.proprio?.modo === "demo" && !t.liberada) return { tom: "erro", texto: "Demo encerrada" };
  return null;
}

function seloDoModulo(s) {
  if (s.demoAtiva) return { tom: "destaque", texto: `Demonstração até ${dataBR(s.demoAtiva)}` };
  if (s.liberadas === 0) return s.ajuste?.modo === "removido" ? { tom: "erro", texto: "Removido" } : s.demoEncerrada ? { tom: "erro", texto: "Demonstração encerrada" } : { tom: "neutro", texto: "Não contratado" };
  if (s.ajuste?.modo === "contratado") return { tom: "ok", texto: "Adicional contratado" };
  return s.liberadas === s.total ? { tom: "ok", texto: "Completo" } : { tom: "neutro", texto: `${s.liberadas} de ${s.total} telas` };
}

function CartaoModulo({ s, gerenciar, adquirir }) {
  const selo = seloDoModulo(s);
  const falta = s.liberadas < s.total || s.demoAtiva;
  return (
    <article className="flex min-w-0 flex-col rounded-xl border border-[var(--pp-border)] bg-white p-4" data-testid={`modulo-${s.modulo.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#012E46]">{s.modulo.nome}</h3>
        <Selo tom={selo.tom}>{selo.texto}</Selo>
      </div>
      <p className="mt-0.5 text-xs leading-5 text-[var(--pp-text-muted)]">{s.modulo.descricao}</p>
      <ul className="mt-3 flex-1 space-y-1.5 border-t border-[var(--pp-border)] pt-3">
        {s.telas.map((t) => {
          // O que vale para o módulo inteiro já está no selo do cartão: aqui só o que é da tela.
          const estado = t.proprio ? estadoDaTela(t) : null;
          return (
            <li key={t.id} data-liberada={t.liberada ? "sim" : "nao"} className={`flex items-center gap-2 text-[13px] ${t.liberada ? "text-[var(--pp-text)]" : "text-[var(--pp-text-muted)]"}`}>
              {t.liberada ? <Check size={14} className="shrink-0 text-[#3F6420]" aria-label="liberada" /> : <Lock size={13} className="shrink-0" aria-label="bloqueada" />}
              <span className="min-w-0 flex-1 pp-cabe">{t.nome}</span>
              {estado && <Selo tom={estado.tom}>{estado.texto}</Selo>}
            </li>
          );
        })}
      </ul>
      {s.demoEncerrada && (
        <p className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-[#C81E4A]">
          <Clock size={13} className="mt-0.5 shrink-0" aria-hidden="true" />Demonstração encerrada em {dataBR(s.demoEncerrada)}. Os registros estão guardados.
        </p>
      )}
      {(gerenciar || (adquirir && falta)) && (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          {gerenciar && <button type="button" className={`${BTN_LINHA} w-full sm:w-auto`} onClick={gerenciar}><Settings2 size={14} aria-hidden="true" />Gerenciar</button>}
          {adquirir && falta && <button type="button" className={`${BTN_CHEIO} w-full sm:w-auto`} onClick={adquirir}>Quero adquirir</button>}
        </div>
      )}
    </article>
  );
}

function Grupo({ testid, titulo, apoio, itens, render }) {
  if (!itens.length) return null;
  return (
    <div className="mt-4" data-testid={testid}>
      <p className={ROTULO}>{titulo} <span className="tabular-nums">({itens.length})</span></p>
      {apoio && <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">{apoio}</p>}
      <div className="mt-2 grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">{itens.map(render)}</div>
    </div>
  );
}

function JanelaModulo({ s, empresa, onAcao, onFechar }) {
  const [obs, setObs] = useState("");
  const [valor, setValor] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  async function agir(alvoTipo, alvo, acao) {
    // Remover tira o acesso do cliente: pede um segundo toque.
    const chave = `${alvoTipo}:${alvo}`;
    if (acao === "remover" && confirmar !== chave) { setConfirmar(chave); return; }
    setConfirmar("");
    const numero = acao === "contratar" ? lerValor(valor) : null;
    if (Number.isNaN(numero)) { setErro("Informe o valor mensal só com números, por exemplo 49,90."); return; }
    setErro("");
    setSalvando(true);
    const ok = await onAcao({ alvoTipo, alvo, acao, observacoes: obs.trim(), valorMensal: numero });
    setSalvando(false);
    if (ok) { setObs(""); setValor(""); }
  }

  const m = s.modulo;
  const tudo = s.liberadas === s.total;
  const foraDoPlano = s.telas.some((t) => !t.noPlano);
  const comAjusteProprio = s.telas.filter((t) => t.proprio).length;
  const remover = (tipo, alvo) => (confirmar === `${tipo}:${alvo}` ? "Confirmar remoção" : "Remover");

  return (
    <ModalCentral ariaLabel={`Gerenciar ${m.nome}`} titulo={m.nome} subtitulo={empresa} badges={<Selo tom={seloDoModulo(s).tom}>{seloDoModulo(s).texto}</Selo>} onFechar={onFechar}>
      <section>
        <p className={ROTULO}>Módulo inteiro</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-[1fr_180px]">
          <label className="block">
            <span className={CAMPO_LABEL_CLS}>Observação (fica no histórico)</span>
            <input name="observacao" value={obs} onChange={(e) => setObs(e.target.value)} className={CAMPO_INPUT_CLS} placeholder="Ex.: combinado com o cliente" />
          </label>
          <label className="block">
            <span className={CAMPO_LABEL_CLS}>Valor mensal do adicional</span>
            <input name="valor-adicional" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className={CAMPO_INPUT_CLS} placeholder="Opcional" />
          </label>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
          <button type="button" disabled={salvando} className={BTN_CHEIO} onClick={() => agir("modulo", m.id, "contratar")}>Ativar como adicional</button>
          {!tudo && <button type="button" disabled={salvando} className={BTN_LINHA} onClick={() => agir("modulo", m.id, "incluir")}>Incluir sem cobrança</button>}
          {!tudo && foraDoPlano && <button type="button" disabled={salvando} className={BTN_LINHA} onClick={() => agir("modulo", m.id, "demo")}>Demonstração de {DIAS_DEMO} dias</button>}
          {(s.liberadas > 0 || s.demoAtiva) && <button type="button" disabled={salvando} className={BTN_PERIGO} onClick={() => agir("modulo", m.id, "remover")}>{remover("modulo", m.id)}</button>}
          {s.ajuste && <button type="button" disabled={salvando} className={BTN_LINHA} onClick={() => agir("modulo", m.id, "restaurar")}>Voltar ao padrão do plano</button>}
        </div>
        {erro && <p role="alert" className="mt-2 text-xs font-semibold text-[#C81E4A]">{erro}</p>}
        {comAjusteProprio > 0 && <p className="mt-2 text-xs text-[var(--pp-text-muted)]">{comAjusteProprio} tela(s) com ajuste próprio: ele vale acima do módulo. Use “Padrão” na tela para seguir o módulo.</p>}
      </section>
      <section>
        <p className={ROTULO}>Tela por tela</p>
        <ul className="mt-2 divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
          {s.telas.map((t) => {
            const estado = estadoDaTela(t);
            return (
              <li key={t.id} data-testid={`ajuste-${t.id}`} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-[var(--pp-text)]">{t.nome}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--pp-text-muted)]">
                    <span>{t.liberada ? "Liberada" : "Bloqueada"} · {t.noPlano ? "no plano" : "fora do plano"}</span>
                    {estado && <Selo tom={estado.tom}>{estado.texto}</Selo>}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!t.liberada && <button type="button" disabled={salvando} className={BTN_LINHA} onClick={() => agir("tela", t.id, "incluir")}>Incluir</button>}
                  {!t.liberada && !t.noPlano && <button type="button" disabled={salvando} className={BTN_LINHA} onClick={() => agir("tela", t.id, "demo")}>Demo {DIAS_DEMO} dias</button>}
                  {t.liberada && <button type="button" disabled={salvando} className={BTN_PERIGO} onClick={() => agir("tela", t.id, "remover")}>{remover("tela", t.id)}</button>}
                  {t.proprio && <button type="button" disabled={salvando} className={BTN_LINHA} onClick={() => agir("tela", t.id, "restaurar")}>Padrão</button>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </ModalCentral>
  );
}

const ACOES = { incluir: "Incluído", remover: "Removido", demo: "Demonstração liberada", contratar: "Ativado como adicional", restaurar: "Voltou ao padrão do plano" };

function Historico({ lojaId, carregar, versao }) {
  const [linhas, setLinhas] = useState(null);
  const [erro, setErro] = useState(false);
  const [todas, setTodas] = useState(false);
  useEffect(() => {
    let vivo = true;
    Promise.resolve(carregar(lojaId))
      .then((l) => { if (vivo) { setLinhas(l || []); setErro(false); } })
      .catch(() => { if (vivo) { setLinhas([]); setErro(true); } });
    return () => { vivo = false; };
  }, [lojaId, carregar, versao]);
  return (
    <section className={CARTAO} data-testid="historico-modulos">
      <h2 className={TITULO}>Histórico de módulos</h2>
      <p className={`mt-0.5 ${APOIO}`}>Cada inclusão, remoção, demonstração e ativação desta empresa.</p>
      {linhas === null && <CarregandoTexto className="mt-3" />}
      {erro && <p className="mt-3 text-[13px] text-[#C81E4A]">Não foi possível ler o histórico. Confira se a atualização do banco (326) já foi aplicada.</p>}
      {linhas?.length === 0 && !erro && <p className={`mt-3 ${APOIO}`}>Nenhuma alteração registrada.</p>}
      {linhas?.length > 0 && (
        <ul className="mt-3 divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
          {(todas ? linhas : linhas.slice(0, 8)).map((h) => (
            <li key={h.id} data-testid="historico-linha" className="flex flex-col gap-0.5 px-3 py-2.5 text-[13px] sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
              <div className="min-w-0">
                <p className="text-[var(--pp-text)]"><b className="font-semibold">{ACOES[h.acao] || h.acao}</b> · {h.alvoTipo === "modulo" ? "módulo" : "tela"} {nomeDoAlvo(h.alvoTipo, h.alvo)}{h.demoFim ? ` até ${dataBR(h.demoFim)}` : ""}{h.valorMensal != null ? ` · ${formatCurrency(h.valorMensal)}/mês` : ""}</p>
                {h.observacoes && <p className="text-xs text-[var(--pp-text-muted)]">{h.observacoes}</p>}
              </div>
              <p className="shrink-0 text-xs text-[var(--pp-text-muted)]">{new Date(h.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}{h.usuario ? ` · ${h.usuario}` : ""}</p>
            </li>
          ))}
        </ul>
      )}
      {linhas?.length > 8 && <button type="button" className={`${BTN_LINHA} mt-2`} onClick={() => setTodas((v) => !v)}>{todas ? "Ver menos" : `Ver todas (${linhas.length})`}</button>}
    </section>
  );
}

export default function MeuPlanoModulos({ ctx, lojaId, lojaNome = "", isSuperAdmin = false, definirLiberacao, carregarHistorico, ocultarTelas = [], falar }) {
  const [aberto, setAberto] = useState(null);
  const liberacoes = ctx.liberacoes || [];
  const acesso = { liberada: (id) => telaLiberadaNaEmpresa(id, ctx), noPlano: (id) => planoIncluiTela(id, ctx) };
  const situacoes = MODULOS_CATALOGO.map((m) => situacaoModulo({ ...m, telas: m.telas.filter((t) => !ocultarTelas.includes(t.id)) }, liberacoes, acesso));
  const total = situacoes.reduce((n, s) => n + s.total, 0);
  const liberadas = situacoes.reduce((n, s) => n + s.liberadas, 0);
  const podeGerir = isSuperAdmin && lojaId != null && !!definirLiberacao;
  const emEdicao = situacoes.find((s) => s.modulo.id === aberto);
  // Muda quando há ajuste novo: o histórico é relido.
  const versao = liberacoes.map((l) => `${l.alvoTipo}:${l.alvo}:${l.modo}:${l.atualizadoEm}`).join("|") + `#${ajusteDe(liberacoes, "modulo", aberto)?.modo || ""}`;

  const cartao = (s) => (
    <CartaoModulo key={s.modulo.id} s={s}
      gerenciar={podeGerir ? () => setAberto(s.modulo.id) : null}
      adquirir={!isSuperAdmin && s.modulo.avulso !== false ? () => falar(`Olá! Sou da empresa ${lojaNome} e quero adquirir o módulo ${s.modulo.nome} no Pedido Prime.`) : null} />
  );

  return (
    <>
      <section className={CARTAO}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={TITULO}>Módulos</h2>
          <p className={APOIO} data-testid="plano-contagem">{liberadas === total ? "Todos os módulos estão liberados." : `${liberadas} de ${total} telas liberadas`}</p>
        </div>
        <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Sempre incluídos: Configurações, Meu Plano, Minha Empresa e Cardápio QR.</p>
        <Grupo testid="modulos-demo" titulo="Em demonstração" apoio="O acesso fecha sozinho na data indicada; os registros ficam guardados."
          itens={situacoes.filter((s) => s.grupo === "demo")} render={cartao} />
        <Grupo testid="modulos-liberados" titulo="Seus módulos" itens={situacoes.filter((s) => s.grupo === "ativo")} render={cartao} />
        <Grupo testid="modulos-avulsos" titulo="Disponíveis para adquirir à parte" itens={situacoes.filter((s) => s.grupo === "avulso")} render={cartao} />
      </section>

      {podeGerir && carregarHistorico && <Historico key={lojaId} lojaId={lojaId} carregar={carregarHistorico} versao={versao} />}

      {emEdicao && (
        <JanelaModulo key={emEdicao.modulo.id} s={emEdicao} empresa={lojaNome}
          onAcao={(a) => definirLiberacao({ lojaId, ...a })} onFechar={() => setAberto(null)} />
      )}
    </>
  );
}
