import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FilterChip } from "../../Prime";
import { FileSignature, KeyRound, ListOrdered, CreditCard } from "lucide-react";
import {
  buscarEmitenteFiscal, resumoCredenciaisFiscais, listarSeriesFiscais, salvarSerieFiscal,
  buscarConfigFiscalVenda, salvarConfigFiscalVenda, enviarCredencialFiscal, arquivoParaBase64, testarConexaoSefaz,
  consultarLiberacaoProducao,
} from "../../../lib/fiscal/fiscalApi";
import { situacaoCertificado, conferirMapaMeios, textoProblemasMeios, validarSerieForm } from "../../../lib/fiscal/emissaoConfig";
import { passosAtivacao } from "../../../lib/fiscal/ativacaoFiscal";
import { validarEmitenteFiscal } from "../../../lib/emitenteFiscalService";
import { lerTesteSalvo, salvarTeste } from "../../../lib/fiscal/testeConexaoSalvo";
import AssistenteAtivacaoFiscal from "./AssistenteAtivacaoFiscal";
import ProntidaoProducao from "./ProntidaoProducao";
import IbsCbsSimplesConfig from "./IbsCbsSimplesConfig";
import EntregaNfceConfig from "./EntregaNfceConfig";
import AmbienteEmissao from "./AmbienteEmissao";
import { prontidaoProducao } from "../../../lib/fiscal/prontidaoProducao";

// ════════════════════════════════════════════════════════════
//  Aba "Emissão" da Configuração Fiscal (Etapa E4 parte 3).
//  Certificado A1 + senha e CSC vão direto para a API do servidor
//  (/api/fiscal-emitir → cofre). A tela nunca recebe o segredo de volta.
//
//  UI/UX (06/12/2026, a pedido do usuário): CSC, séries e teste de conexão
//  SEMPRE existem em par — um valor de homologação e um de produção — e
//  antes ficavam misturados num só formulário com um combo "Ambiente".
//  Risco real: escolher o ambiente errado no combo sem perceber, num
//  cadastro onde errar é caro (número de série queimado em SP não volta).
//  Agora cada par fica em DOIS blocos lado a lado (`BlocoAmbiente`):
//  HOMOLOGAÇÃO em cinza neutro, PRODUÇÃO com borda/fundo rosado — o mesmo
//  tom de alerta que o cartão "Ambiente de emissão" já usa ao confirmar a
//  troca para produção (ver AmbienteEmissao.jsx). Cada bloco tem seu
//  próprio mini-formulário, sem combo de ambiente: o ambiente já está
//  implícito em qual bloco a pessoa está preenchendo.
// ════════════════════════════════════════════════════════════

const MODELOS = [[65, "NFC-e (65)"], [55, "NF-e (55)"]];
const botao = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#012E46] px-4 py-2 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45";
const campo = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[13px] text-[var(--pp-text)] outline-none focus:border-[#012E46]";
const rotulo = "mb-1 block text-[12px] font-semibold text-[var(--pp-text-body)]";
// A tela é longa: cada assunto fica em uma aba. As seções continuam montadas (só escondidas), então o que
// foi digitado não se perde ao trocar de aba e os atalhos do assistente acham o campo.
const ABAS_EMISSAO = [
  { id: "situacao", rotulo: "Situação" },
  { id: "certificado", rotulo: "Certificado e CSC" },
  { id: "series", rotulo: "Séries" },
  { id: "pagamentos", rotulo: "Pagamentos e nota" },
];
const ABA_DO_ALVO = { "emissao-cert": "certificado", "emissao-csc": "certificado", "emissao-series": "series", "emissao-pag": "pagamentos" };
const cartao = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5";
const TOM = { ok: "text-[#1F7A3D]", vencendo: "text-[var(--pp-laranja)]", vencido: "text-[#C81E4A]", ausente: "text-[var(--pp-text-muted)]" };

function Aviso({ msg }) {
  if (!msg) return null;
  return <p role="status" className={`mt-2 text-[12px] font-semibold ${msg.tipo === "erro" ? "text-[#C81E4A]" : "text-[#1F7A3D]"}`}>{msg.texto}</p>;
}

/** Par homologação/produção: um bloco por ambiente, cor neutra (homologação) ou de atenção (produção). */
function BlocoAmbiente({ ambiente, children, ...rest }) {
  const prod = ambiente === "producao";
  return (
    <div
      {...rest}
      className={`rounded-xl border p-3 sm:p-4 ${prod ? "border-[#F5C2CD] bg-[#FDECEF]/40" : "border-[var(--pp-border)] bg-[var(--pp-bg)]"}`}
    >
      <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${prod ? "bg-[#C81E4A]/10 text-[#C81E4A]" : "bg-[#012E46]/10 text-[#012E46]"}`}>
        {prod ? "Produção" : "Homologação"}
      </span>
      <div className="mt-2">{children}</div>
    </div>
  );
}

/** Tabela compacta de séries de UM ambiente (a coluna "Ambiente" não existe mais — já está implícita no BlocoAmbiente). */
function TabelaSeries({ series }) {
  if (series.length === 0) return <p className="text-[12px] text-[var(--pp-text-muted)]">Nenhuma série cadastrada.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[260px] text-left text-[13px]">
        <thead><tr className="text-[11px] uppercase tracking-wide text-[var(--pp-text-muted)]"><th className="py-1.5">Documento</th><th>Série</th><th>Próximo nº</th><th>Situação</th></tr></thead>
        <tbody>
          {series.map((s) => (
            <tr key={s.id} className="border-t border-[var(--pp-border)] text-[var(--pp-text-body)]">
              <td className="py-1.5">{s.modelo === 65 ? "NFC-e" : "NF-e"}</td>
              <td className="tabular-nums">{s.serie}</td>
              <td className="tabular-nums">{s.proximoNumero}</td>
              <td>{s.ativa ? "em uso" : "inativa"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function EmissaoFiscalConfig({ supabase, lojaInfo, formasPagamento = [], emitenteLegado = null, produtos = [], regrasLoja = [], salvarEmitente = null, ctxFiscal = {}, onIrPara = null, onIrTela = null, focoInicial = null, onFocoConsumido = null }) {
  const lojaId = lojaInfo?.id ?? null;
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState("");
  const [emitente, setEmitente] = useState(null);
  const [credenciais, setCredenciais] = useState([]);
  const [series, setSeries] = useState([]);
  const [config, setConfig] = useState({ mapaMeios: {}, taxaServicoTratamento: null });
  const [msg, setMsg] = useState({});
  const [enviando, setEnviando] = useState("");

  const [arquivo, setArquivo] = useState(null);
  const [senha, setSenha] = useState("");
  const [cscHom, setCscHom] = useState({ idCsc: "", codigo: "" });
  const [cscProd, setCscProd] = useState({ idCsc: "", codigo: "" });
  const [serieFormHom, setSerieFormHom] = useState({ modelo: 65, serie: "1", proximoNumero: "1" });
  const [serieFormProd, setSerieFormProd] = useState({ modelo: 65, serie: "1", proximoNumero: "1" });
  const [mapa, setMapa] = useState({});
  const [taxa, setTaxa] = useState("");
  // Último teste de conexão (E9). Fica guardado no navegador por 12 h para não sumir ao recarregar a página.
  const [teste, setTeste] = useState(() => lerTesteSalvo(lojaId));
  const [producao, setProducao] = useState(null); // E10: liberação da produção (186)
  // Teste de conexão com a SEFAZ de PRODUÇÃO (só consulta o status; não gera nota). Guardado à parte do de homologação.
  const [testeProd, setTesteProd] = useState(() => lerTesteSalvo(`${lojaId}-producao`));
  const [testeProdNfe, setTesteProdNfe] = useState(() => lerTesteSalvo(`${lojaId}-producao-55`)); // NF-e: outro serviço da SEFAZ

  const formas = formasPagamento.filter((f) => f.active !== false && (f.nome || "").trim());

  // Busca (sem mexer em estado) e aplicação separadas: o efeito só aplica
  // depois que os dados chegam, e só se a tela ainda estiver aberta.
  const buscarTudo = useCallback(async () => {
    try {
      const [e, cr, se, cf, pr] = await Promise.all([
        buscarEmitenteFiscal(supabase, lojaId, { legado: emitenteLegado }),
        resumoCredenciaisFiscais(supabase, lojaId).catch(() => []),
        listarSeriesFiscais(supabase, lojaId),
        buscarConfigFiscalVenda(supabase, lojaId),
        consultarLiberacaoProducao(supabase, lojaId).catch(() => null),
      ]);
      return { dados: { e, cr, se, cf, pr } };
    } catch (err) {
      return {
        erro: err?.code === "MIGRACAO_PENDENTE"
          ? "Os recursos de emissão ainda não estão instalados no banco (migrations 175 e 176)."
          : err?.message || "Não foi possível carregar a configuração de emissão.",
      };
    }
  }, [supabase, lojaId, emitenteLegado]);

  const aplicar = useCallback((r) => {
    if (r.erro) setErroCarga(r.erro);
    else {
      const { e, cr, se, cf, pr } = r.dados;
      setErroCarga(""); setEmitente(e); setCredenciais(cr); setSeries(se); setConfig(cf); setProducao(pr);
      setMapa(cf.mapaMeios || {}); setTaxa(cf.taxaServicoTratamento || "");
    }
    setCarregando(false);
  }, []);

  const carregar = useCallback(async () => aplicar(await buscarTudo()), [aplicar, buscarTudo]);

  useEffect(() => {
    if (lojaId == null) return undefined;
    let vivo = true;
    buscarTudo().then((r) => { if (vivo) aplicar(r); });
    return () => { vivo = false; };
  }, [lojaId, buscarTudo, aplicar]);

  const aviso = (bloco, tipo, texto) => setMsg((m) => ({ ...m, [bloco]: { tipo, texto } }));

  async function enviarCertificado(ev) {
    ev.preventDefault();
    if (!arquivo || !senha) return aviso("cert", "erro", "Escolha o arquivo .pfx e digite a senha.");
    setEnviando("cert");
    try {
      const r = await enviarCredencialFiscal(supabase, { acao: "certificado", lojaId, pfxBase64: await arquivoParaBase64(arquivo), senha });
      setSenha(""); setArquivo(null); setTeste(null); salvarTeste(lojaId, { ok: false }); setTesteProd(null); salvarTeste(`${lojaId}-producao`, { ok: false }); setTesteProdNfe(null); salvarTeste(`${lojaId}-producao-55`, { ok: false }); // certificado novo: o teste anterior deixa de valer
      aviso("cert", "ok", `Certificado de ${r.titular} guardado no cofre. Válido por mais ${r.diasRestantes} dias.`);
      await carregar();
    } catch (err) {
      aviso("cert", "erro", err.message);
    } finally {
      setEnviando("");
    }
  }

  async function testarConexao(modelo, ambiente = "homologacao") {
    const prod = ambiente === "producao";
    setEnviando(`teste${prod ? "P" : ""}${modelo}`);
    // Produção: um resultado por serviço (NFC-e e NF-e), para um teste não apagar o do outro.
    const guardarProd = (t) => { (modelo === 55 ? setTesteProdNfe : setTesteProd)(t); salvarTeste(`${lojaId}-producao${modelo === 55 ? "-55" : ""}`, t); };
    try {
      const r = await testarConexaoSefaz(supabase, { lojaId, modelo, ambiente });
      aviso("teste", "ok", `SEFAZ ${modelo === 65 ? "NFC-e" : "NF-e"} (${prod ? "PRODUÇÃO" : "homologação"}): ${r.xMotivo || "em operação"}${r.cStat ? ` (código ${r.cStat})` : ""}.`);
      if (prod) guardarProd({ ok: true, modelo });
      else { setTeste({ ok: true, modelo }); salvarTeste(lojaId, { ok: true, modelo }); }
    } catch (err) {
      aviso("teste", "erro", `${prod ? "Produção: " : ""}${err.message}`);
      if (prod) guardarProd({ ok: false, modelo, texto: err.message });
      else { setTeste({ ok: false, modelo, texto: err.message }); salvarTeste(lojaId, { ok: false }); }
    } finally {
      setEnviando("");
    }
  }

  async function enviarCsc(ev, ambiente) {
    ev.preventDefault();
    const atual = ambiente === "producao" ? cscProd : cscHom;
    setEnviando(`csc-${ambiente}`);
    try {
      await enviarCredencialFiscal(supabase, { acao: "csc", lojaId, ambiente, idCsc: atual.idCsc, csc: atual.codigo });
      (ambiente === "producao" ? setCscProd : setCscHom)({ idCsc: "", codigo: "" });
      aviso("csc", "ok", "CSC guardado no cofre.");
      await carregar();
    } catch (err) {
      aviso("csc", "erro", err.message);
    } finally {
      setEnviando("");
    }
  }

  async function salvarSerie(ev, ambiente) {
    ev.preventDefault();
    const atual = ambiente === "producao" ? serieFormProd : serieFormHom;
    const erros = validarSerieForm({ ...atual, ambiente });
    if (erros.length) return aviso("serie", "erro", erros.join(" "));
    setEnviando(`serie-${ambiente}`);
    try {
      await salvarSerieFiscal(supabase, lojaId, { modelo: Number(atual.modelo), serie: Number(atual.serie), ambiente, proximoNumero: Number(atual.proximoNumero) });
      aviso("serie", "ok", "Série salva.");
      await carregar();
    } catch (err) {
      aviso("serie", "erro", err.message);
    } finally {
      setEnviando("");
    }
  }

  async function salvarPagamentos(ev) {
    ev.preventDefault();
    const limpo = Object.fromEntries(Object.entries(mapa).filter(([, v]) => String(v || "").trim() !== "").map(([k, v]) => [k, String(v).trim()]));
    const c = conferirMapaMeios(formas, limpo);
    if (c.invalidos.length) return aviso("pag", "erro", `Use 2 dígitos no código de: ${c.invalidos.join(", ")}.`);
    if (c.divergentes.length) return aviso("pag", "erro", `Código não combina com a forma: ${textoProblemasMeios(c)}.`);
    setEnviando("pag");
    try {
      await salvarConfigFiscalVenda(supabase, lojaId, { mapaMeios: limpo, taxaServicoTratamento: taxa || null });
      aviso("pag", "ok", c.semCodigo.length ? `Salvo. Ainda faltam códigos para: ${c.semCodigo.join(", ")}.` : "Salvo.");
      await carregar();
    } catch (err) {
      aviso("pag", "erro", err.message);
    } finally {
      setEnviando("");
    }
  }

  const [aba, setAba] = useState("situacao");

  // "Fazer agora" leva ao lugar exato: outra tela (empresa, produtos) ou a seção do passo, que pisca
  // por 2 s com o cursor no primeiro campo que falta.
  function irPara(alvo, passo = null) {
    if (alvo === "produtos" && onIrPara) return onIrPara("produtos:pendentes");
    if (alvo === "empresa") {
      if (onIrTela) return onIrTela("dados-fiscais-empresa", "empresa");
      return aviso("assist", "erro", "Complete os dados fiscais em Configurações › Dados da Empresa (CNPJ, IE, CRT, endereço e código IBGE) e marque NFC-e/NF-e como habilitada.");
    }
    // O passo "series" do assistente é sempre sobre a série de HOMOLOGAÇÃO (ver ativacaoFiscal.js).
    if (passo?.id === "series" && passo.modeloSugerido) setSerieFormHom((f) => ({ ...f, modelo: passo.modeloSugerido }));
    if (ABA_DO_ALVO[alvo]) flushSync(() => setAba(ABA_DO_ALVO[alvo]));
    const secao = document.getElementById(alvo)?.closest("section");
    secao?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    if (secao) {
      secao.classList.add("ring-2", "ring-[#F38525]");
      setTimeout(() => secao.classList.remove("ring-2", "ring-[#F38525]"), 2200);
    }
    const foco = passo?.foco;
    if (foco) setTimeout(() => document.getElementById(foco)?.focus({ preventScroll: true }), 350);
  }
  async function ligarHomologacao() {
    if (!salvarEmitente || !emitente) return { ok: false, erro: "Cadastro fiscal da empresa não encontrado." };
    const novo = { ...emitente, nfceAmbiente: "homologacao" };
    const v = validarEmitenteFiscal(novo, lojaInfo?.documento || "");
    if (!v.ok) return { ok: false, erro: v.erros.join(" ") };
    const r = await salvarEmitente(lojaId, novo);
    if (!r) return { ok: false, erro: "Não foi possível salvar o cadastro fiscal." };
    await carregar();
    return { ok: true };
  }

  // E10: produção. A tela pede a palavra de confirmação; o banco confere a homologação (186).
  async function ligarProducao() {
    if (!salvarEmitente || !emitente) return { ok: false, erro: "Cadastro fiscal da empresa não encontrado." };
    const novo = { ...emitente, nfceAmbiente: "producao" };
    const v = validarEmitenteFiscal(novo, lojaInfo?.documento || "", { permitirProducao: true });
    if (!v.ok) return { ok: false, erro: v.erros.join(" ") };
    const r = await salvarEmitente(lojaId, novo);
    await carregar();
    if (!r) return { ok: false, erro: "O banco não liberou a produção. Veja o que falta no passo 9." };
    return { ok: true };
  }

  // Troca rápida de ambiente (cartão "Ambiente de emissão"): a confirmação digitada é pedida no cartão; o banco ainda confere a trava da produção.
  const trocarAmbiente = (destino) => (destino === "producao" ? ligarProducao() : ligarHomologacao());

  // Vindo do Painel Fiscal: depois de carregar, vai direto ao passo pendente (rola, destaca e põe o cursor).
  const focoFeito = useRef(false);
  useEffect(() => {
    if (!focoInicial || carregando || erroCarga || focoFeito.current) return;
    focoFeito.current = true;
    const r = passosAtivacao({ emitente, documentoLoja: lojaInfo?.documento || "", credenciais, series, formas, config, produtos, regrasLoja, ctxFiscal, teste });
    const passo = r.passos.find((p) => p.alvo === focoInicial && !p.ok) || r.passos.find((p) => p.alvo === focoInicial) || null;
    setTimeout(() => { irPara(focoInicial, passo); onFocoConsumido?.(); }, 150);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoInicial, carregando, erroCarga]);

  if (lojaId == null) return <p className="text-[13px] text-[var(--pp-text-muted)]">Selecione uma empresa.</p>;
  if (carregando) return <p className="text-[13px] text-[var(--pp-text-muted)]">Carregando…</p>;
  if (erroCarga) return <div className={cartao}><p className="text-[13px] font-semibold text-[#C81E4A]">{erroCarga}</p></div>;

  const cert = credenciais.find((c) => c.tipo === "certificado_a1") || null;
  const sc = situacaoCertificado(cert);
  const prontidao = prontidaoProducao({ emitente, documentoLoja: lojaInfo?.documento || "", credenciais, series, formas, config, produtos, regrasLoja, ctxFiscal, producao, testeProducao: testeProd, testeProducaoNfe: testeProdNfe });
  const ativacao = passosAtivacao({ emitente, documentoLoja: lojaInfo?.documento || "", credenciais, series, formas, config, produtos, regrasLoja, ctxFiscal, teste });
  const cscDe = (amb) => credenciais.find((c) => c.tipo === "csc" && c.ambiente === amb);
  const seriesDe = (amb) => series.filter((s) => s.ambiente === amb);
  const testarHabilitado = emitente?.nfceHabilitada || emitente?.nfeHabilitada;

  return (
    <div className="space-y-3" data-testid="emissao-fiscal-config">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Seções da Emissão">
        {ABAS_EMISSAO.map((t) => <FilterChip key={t.id} size="sm" selected={aba === t.id} onClick={() => setAba(t.id)} label={t.rotulo} />)}
      </div>

      <div className="space-y-3" hidden={aba !== "situacao"} data-aba="situacao">
      <AmbienteEmissao nfceAmbiente={emitente?.nfceAmbiente} producao={producao} series={series} onTrocar={trocarAmbiente} />
      <AssistenteAtivacaoFiscal resultado={ativacao} onIr={irPara} onLigar={ligarHomologacao} producao={producao} onLigarProducao={ligarProducao} />
      <Aviso msg={msg.assist} />
      <ProntidaoProducao resultado={prontidao} />
      </div>

      <div className="space-y-3" hidden={aba !== "certificado"} data-aba="certificado">

      <section className={cartao} aria-labelledby="emissao-cert">
        <h3 id="emissao-cert" className="flex items-center gap-2 text-base font-semibold tracking-tight text-[#012E46]"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#012E46]/[0.06] text-[#012E46]" aria-hidden="true"><FileSignature size={16} /></span>Certificado digital A1</h3>
        <p className={`mt-1 text-[13px] font-semibold ${TOM[sc.estado]}`}>{sc.texto}</p>
        {cert && <p className="text-[12px] text-[var(--pp-text-muted)]">{cert.titular}</p>}
        <form onSubmit={enviarCertificado} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div className="min-w-0">
            <label htmlFor="emissao-pfx" className={rotulo}>Arquivo do certificado (.pfx)</label>
            <input id="emissao-pfx" type="file" accept=".pfx,.p12,application/x-pkcs12" onChange={(e) => setArquivo(e.target.files?.[0] || null)} className={campo} />
          </div>
          <div className="min-w-0">
            <label htmlFor="emissao-senha" className={rotulo}>Senha do certificado</label>
            <input id="emissao-senha" type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} className={campo} />
          </div>
          <button type="submit" disabled={enviando === "cert"} className={botao}>{enviando === "cert" ? "Enviando…" : cert ? "Trocar certificado" : "Enviar certificado"}</button>
        </form>
        <p className="mt-2 text-[12px] text-[var(--pp-text-muted)]">O arquivo e a senha vão direto para o cofre do servidor. A tela nunca mostra a senha de volta. O certificado é o mesmo para homologação e produção — só muda qual SEFAZ ele fala.</p>
        <Aviso msg={msg.cert} />
        {cert && (
          <div className="mt-3 grid gap-3 border-t border-[var(--pp-border)] pt-3 sm:grid-cols-2">
            <BlocoAmbiente ambiente="homologacao">
              <p className="mb-2 text-[12px] font-semibold text-[var(--pp-text-body)]">Testar conexão com a SEFAZ:</p>
              <div className="flex flex-wrap gap-2">
                <button id="emissao-testar-65" type="button" onClick={() => testarConexao(65)} disabled={!!enviando} className={botao}>{enviando === "teste65" ? "Testando…" : "NFC-e"}</button>
                {emitente?.nfeHabilitada && <button id="emissao-testar-55" type="button" onClick={() => testarConexao(55)} disabled={!!enviando} className={botao}>{enviando === "teste55" ? "Testando…" : "NF-e"}</button>}
              </div>
            </BlocoAmbiente>
            {testarHabilitado && (
              <BlocoAmbiente ambiente="producao" data-testid="teste-producao">
                <p className="mb-2 text-[12px] font-semibold text-[var(--pp-text-body)]">Testar conexão com a SEFAZ:</p>
                <div className="flex flex-wrap gap-2">
                  {emitente?.nfceHabilitada && <button id="emissao-testar-prod-65" type="button" onClick={() => testarConexao(65, "producao")} disabled={!!enviando} className={botao}>{enviando === "testeP65" ? "Testando…" : "NFC-e"}</button>}
                  {emitente?.nfeHabilitada && <button id="emissao-testar-prod-55" type="button" onClick={() => testarConexao(55, "producao")} disabled={!!enviando} className={botao}>{enviando === "testeP55" ? "Testando…" : "NF-e"}</button>}
                </div>
                <p className="mt-2 text-[11px] text-[var(--pp-text-muted)]">Só consulta se o serviço está no ar. Não gera nota nem número.</p>
              </BlocoAmbiente>
            )}
          </div>
        )}
        <Aviso msg={msg.teste} />
      </section>

      <section className={cartao} aria-labelledby="emissao-csc">
        <h3 id="emissao-csc" className="flex items-center gap-2 text-base font-semibold tracking-tight text-[#012E46]"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#012E46]/[0.06] text-[#012E46]" aria-hidden="true"><KeyRound size={16} /></span>CSC da NFC-e (código de segurança da SEFAZ)</h3>
        <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">Gerado no portal da SEFAZ do seu estado. O QR Code versão 3 dispensa o CSC na emissão normal; ele continua útil para a versão 2.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <BlocoAmbiente ambiente="homologacao">
            <p className="mb-2 text-[12px]">{cscDe("homologacao") ? <span className="font-semibold text-[#1F7A3D]">Cadastrado (id {cscDe("homologacao").idCsc})</span> : <span className="text-[var(--pp-text-muted)]">Não cadastrado</span>}</p>
            <form onSubmit={(e) => enviarCsc(e, "homologacao")} className="grid gap-2 sm:grid-cols-[6rem_1fr_auto] sm:items-end">
              <div>
                <label htmlFor="emissao-csc-id" className={rotulo}>Id do CSC</label>
                <input id="emissao-csc-id" inputMode="numeric" value={cscHom.idCsc} onChange={(e) => setCscHom((c) => ({ ...c, idCsc: e.target.value.replace(/\D/g, "").slice(0, 6) }))} className={campo} />
              </div>
              <div className="min-w-0">
                <label htmlFor="emissao-csc-cod" className={rotulo}>CSC</label>
                <input id="emissao-csc-cod" type="password" autoComplete="off" value={cscHom.codigo} onChange={(e) => setCscHom((c) => ({ ...c, codigo: e.target.value }))} className={campo} />
              </div>
              <button type="submit" disabled={enviando === "csc-homologacao"} className={botao}>{enviando === "csc-homologacao" ? "Salvando…" : "Salvar"}</button>
            </form>
          </BlocoAmbiente>
          <BlocoAmbiente ambiente="producao">
            <p className="mb-2 text-[12px]">{cscDe("producao") ? <span className="font-semibold text-[#1F7A3D]">Cadastrado (id {cscDe("producao").idCsc})</span> : <span className="text-[var(--pp-text-muted)]">Não cadastrado</span>}</p>
            <form onSubmit={(e) => enviarCsc(e, "producao")} className="grid gap-2 sm:grid-cols-[6rem_1fr_auto] sm:items-end">
              <div>
                <label htmlFor="emissao-csc-id-prod" className={rotulo}>Id do CSC</label>
                <input id="emissao-csc-id-prod" inputMode="numeric" value={cscProd.idCsc} onChange={(e) => setCscProd((c) => ({ ...c, idCsc: e.target.value.replace(/\D/g, "").slice(0, 6) }))} className={campo} />
              </div>
              <div className="min-w-0">
                <label htmlFor="emissao-csc-cod-prod" className={rotulo}>CSC</label>
                <input id="emissao-csc-cod-prod" type="password" autoComplete="off" value={cscProd.codigo} onChange={(e) => setCscProd((c) => ({ ...c, codigo: e.target.value }))} className={campo} />
              </div>
              <button type="submit" disabled={enviando === "csc-producao"} className={botao}>{enviando === "csc-producao" ? "Salvando…" : "Salvar"}</button>
            </form>
          </BlocoAmbiente>
        </div>
        <Aviso msg={msg.csc} />
      </section>

      </div>

      <div hidden={aba !== "series"} data-aba="series">
      <section className={cartao} aria-labelledby="emissao-series">
        <h3 id="emissao-series" className="flex items-center gap-2 text-base font-semibold tracking-tight text-[#012E46]"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#012E46]/[0.06] text-[#012E46]" aria-hidden="true"><ListOrdered size={16} /></span>Séries e numeração</h3>
        <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">Homologação e produção têm numeração separada. O sistema não deixa voltar para um número já usado.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <BlocoAmbiente ambiente="homologacao">
            <TabelaSeries series={seriesDe("homologacao")} />
            <form onSubmit={(e) => salvarSerie(e, "homologacao")} className="mt-3 grid gap-2 sm:grid-cols-[1fr_5rem_7rem_auto] sm:items-end">
              <div>
                <label htmlFor="emissao-serie-mod" className={rotulo}>Documento</label>
                <select id="emissao-serie-mod" value={serieFormHom.modelo} onChange={(e) => setSerieFormHom((f) => ({ ...f, modelo: Number(e.target.value) }))} className={campo}>
                  {MODELOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="emissao-serie-num" className={rotulo}>Série</label>
                <input id="emissao-serie-num" inputMode="numeric" value={serieFormHom.serie} onChange={(e) => setSerieFormHom((f) => ({ ...f, serie: e.target.value.replace(/\D/g, "").slice(0, 3) }))} className={campo} />
              </div>
              <div>
                <label htmlFor="emissao-serie-prox" className={rotulo}>Próximo número</label>
                <input id="emissao-serie-prox" inputMode="numeric" value={serieFormHom.proximoNumero} onChange={(e) => setSerieFormHom((f) => ({ ...f, proximoNumero: e.target.value.replace(/\D/g, "").slice(0, 9) }))} className={campo} />
              </div>
              <button type="submit" disabled={enviando === "serie-homologacao"} className={botao}>{enviando === "serie-homologacao" ? "Salvando…" : "Salvar"}</button>
            </form>
          </BlocoAmbiente>
          <BlocoAmbiente ambiente="producao">
            <TabelaSeries series={seriesDe("producao")} />
            <form onSubmit={(e) => salvarSerie(e, "producao")} className="mt-3 grid gap-2 sm:grid-cols-[1fr_5rem_7rem_auto] sm:items-end">
              <div>
                <label htmlFor="emissao-serie-mod-prod" className={rotulo}>Documento</label>
                <select id="emissao-serie-mod-prod" value={serieFormProd.modelo} onChange={(e) => setSerieFormProd((f) => ({ ...f, modelo: Number(e.target.value) }))} className={campo}>
                  {MODELOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="emissao-serie-num-prod" className={rotulo}>Série</label>
                <input id="emissao-serie-num-prod" inputMode="numeric" value={serieFormProd.serie} onChange={(e) => setSerieFormProd((f) => ({ ...f, serie: e.target.value.replace(/\D/g, "").slice(0, 3) }))} className={campo} />
              </div>
              <div>
                <label htmlFor="emissao-serie-prox-prod" className={rotulo}>Próximo número</label>
                <input id="emissao-serie-prox-prod" inputMode="numeric" value={serieFormProd.proximoNumero} onChange={(e) => setSerieFormProd((f) => ({ ...f, proximoNumero: e.target.value.replace(/\D/g, "").slice(0, 9) }))} className={campo} />
              </div>
              <button type="submit" disabled={enviando === "serie-producao"} className={botao}>{enviando === "serie-producao" ? "Salvando…" : "Salvar"}</button>
            </form>
          </BlocoAmbiente>
        </div>
        <Aviso msg={msg.serie} />
      </section>

      </div>

      <div className="space-y-3" hidden={aba !== "pagamentos"} data-aba="pagamentos">
      <section className={cartao} aria-labelledby="emissao-pag">
        <h3 id="emissao-pag" className="flex items-center gap-2 text-base font-semibold tracking-tight text-[#012E46]"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#012E46]/[0.06] text-[#012E46]" aria-hidden="true"><CreditCard size={16} /></span>Pagamentos e taxa de serviço na nota</h3>
        <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">Código de 2 dígitos da tabela oficial de meios de pagamento (Informe Técnico ENCAT). Confirme com o contador.</p>
        <form onSubmit={salvarPagamentos} className="mt-3 space-y-3">
          {formas.length === 0 && <p className="text-[13px] text-[var(--pp-text-muted)]">Nenhuma forma de pagamento ativa.</p>}
          {formas.some((f) => /pontos/i.test(f.nome || "")) && (
            <p className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2 text-[12px] text-[var(--pp-text-body)]" data-testid="dica-pontos">
              <b>Pontos (programa de fidelidade):</b> deixe o código em branco. O valor pago em pontos é lançado na nota como <b>desconto incondicional</b>, rateado
              proporcionalmente nos produtos, com a informação na nota (padrão aceito pela SEFAZ-SP, RC 32591/2025 — confirme com o contador). Se preencher um código (ex.: 19), os pontos passam a valer como meio de pagamento.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {formas.map((f) => {
              const chave = `id:${f.id}`;
              const valor = mapa[chave] ?? mapa[f.tipo] ?? "";
              return (
                <div key={chave} className="flex items-end gap-2">
                  <label htmlFor={`emissao-tpag-${f.id}`} className="min-w-0 flex-1 truncate pb-2 text-[13px] font-semibold text-[var(--pp-text-body)]">{f.nome}</label>
                  <input id={`emissao-tpag-${f.id}`} inputMode="numeric" placeholder="00" value={valor}
                    onChange={(e) => setMapa((m) => ({ ...m, [chave]: e.target.value.replace(/\D/g, "").slice(0, 2) }))}
                    className={`${campo.replace("w-full", "w-20")} shrink-0 text-center tabular-nums`} />
                </div>
              );
            })}
          </div>
          <div className="max-w-md">
            <label htmlFor="emissao-taxa" className={rotulo}>Taxa de serviço (gorjeta)</label>
            <select id="emissao-taxa" value={taxa} onChange={(e) => setTaxa(e.target.value)} className={campo}>
              <option value="">Ainda não definido</option>
              <option value="outras_despesas">Entra na nota como outras despesas</option>
              <option value="fora_da_nota">Fica fora da nota</option>
            </select>
          </div>
          <button type="submit" disabled={enviando === "pag"} className={botao}>Salvar pagamentos</button>
        </form>
        <Aviso msg={msg.pag} />
      </section>

      {String(emitente?.crt || "") === "1" && <IbsCbsSimplesConfig key={lojaId} supabase={supabase} lojaId={lojaId} config={config?.ibsCbsSn} onSalvo={carregar} />}
      {emitente?.nfceHabilitada && <EntregaNfceConfig key={`entrega-${lojaId}`} supabase={supabase} lojaId={lojaId} config={config?.entregaNfce} onSalvo={carregar} />}
      </div>
    </div>
  );
}
