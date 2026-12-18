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

/*
 * Aba "Emissão" da Configuração Fiscal.
 *
 * - Certificado A1 + senha e CSC vão direto para a API do servidor (/api/fiscal-emitir -> cofre).
 *   A tela nunca recebe o segredo de volta.
 * - CSC, séries e teste de conexão existem SEMPRE em par (homologação e produção). Cada par fica em
 *   dois blocos lado a lado (BlocoAmbiente): homologação em cinza neutro, produção com borda e fundo
 *   rosados (mesmo tom de alerta do cartão "Ambiente de emissão"). Cada bloco tem o seu mini-formulário,
 *   sem combo de ambiente, para ninguém gravar no ambiente errado (série queimada em SP não volta).
 * - A tela é longa: cada assunto fica em uma aba. As seções continuam montadas (só escondidas), então o
 *   que foi digitado não se perde ao trocar de aba e os atalhos do assistente acham o campo.
 */

// ---- Constantes ----
const MODELOS_DE_DOCUMENTO = [[65, "NFC-e (65)"], [55, "NF-e (55)"]];
const ABAS_EMISSAO = [
  { id: "situacao", rotulo: "Situação" },
  { id: "certificado", rotulo: "Certificado e CSC" },
  { id: "series", rotulo: "Séries" },
  { id: "pagamentos", rotulo: "Pagamentos e nota" },
];
// Seção para onde cada atalho do assistente leva (a aba precisa estar visível antes de rolar até ela).
const ABA_DO_ALVO = { "emissao-cert": "certificado", "emissao-csc": "certificado", "emissao-series": "series", "emissao-pag": "pagamentos" };
const COR_DO_CERTIFICADO = { ok: "text-[#1F7A3D]", vencendo: "text-[var(--pp-laranja)]", vencido: "text-[#C81E4A]", ausente: "text-[var(--pp-text-muted)]" };
const MSG_SEM_CADASTRO_FISCAL = "Cadastro fiscal da empresa não encontrado.";
const SERIE_INICIAL = { modelo: 65, serie: "1", proximoNumero: "1" };
const CSC_VAZIO = { idCsc: "", codigo: "" };

// ---- Estilos ----
const CLASSE_BOTAO = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#012E46] px-4 py-2 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45";
const CLASSE_CAMPO = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[13px] text-[var(--pp-text)] outline-none focus:border-[#012E46]";
const CLASSE_ROTULO = "mb-1 block text-[12px] font-semibold text-[var(--pp-text-body)]";
const CLASSE_CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5";
const CLASSE_TEXTO_MUDO = "text-[var(--pp-text-muted)]";

const soDigitos = (texto, maximo) => texto.replace(/\D/g, "").slice(0, maximo);

function Aviso({ msg }) {
  if (!msg) return null;
  return <p role="status" className={`mt-2 text-[12px] font-semibold ${msg.tipo === "erro" ? "text-[#C81E4A]" : "text-[#1F7A3D]"}`}>{msg.texto}</p>;
}

/** Título de seção com o ícone no quadradinho azul claro. */
function TituloDaSecao({ id, Icone, children }) {
  return (
    <h3 id={id} className="flex items-center gap-2 text-base font-semibold tracking-tight text-[#012E46]">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#012E46]/[0.06] text-[#012E46]" aria-hidden="true"><Icone size={16} /></span>
      {children}
    </h3>
  );
}

/** Par homologação/produção: um bloco por ambiente, cor neutra (homologação) ou de atenção (produção). */
function BlocoAmbiente({ ambiente, children, ...rest }) {
  const producao = ambiente === "producao";
  const classeDoBloco = producao ? "border-[#F5C2CD] bg-[#FDECEF]/40" : "border-[var(--pp-border)] bg-[var(--pp-bg)]";
  const classeDoSelo = producao ? "bg-[#C81E4A]/10 text-[#C81E4A]" : "bg-[#012E46]/10 text-[#012E46]";
  return (
    <div {...rest} className={`rounded-xl border p-3 sm:p-4 ${classeDoBloco}`}>
      <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${classeDoSelo}`}>
        {producao ? "Produção" : "Homologação"}
      </span>
      <div className="mt-2">{children}</div>
    </div>
  );
}

/** Tabela compacta de séries de UM ambiente (o ambiente já está implícito no BlocoAmbiente). */
function TabelaSeries({ series }) {
  if (series.length === 0) return <p className={`text-[12px] ${CLASSE_TEXTO_MUDO}`}>Nenhuma série cadastrada.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[260px] text-left text-[13px]">
        <thead>
          <tr className={`text-[11px] uppercase tracking-wide ${CLASSE_TEXTO_MUDO}`}>
            <th className="py-1.5">Documento</th><th>Série</th><th>Próximo nº</th><th>Situação</th>
          </tr>
        </thead>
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

/** Botão "Testar conexão" de um modelo (NFC-e ou NF-e). */
function BotaoTestarConexao({ id, rotulo, ocupado, ocupadoCom, onClick }) {
  return <button id={id} type="button" onClick={onClick} disabled={ocupado} className={CLASSE_BOTAO}>{ocupadoCom ? "Testando…" : rotulo}</button>;
}

/** Bloco de CSC de um ambiente: situação do cadastro + mini-formulário (ids com sufixo "-prod" na produção). */
function BlocoCsc({ ambiente, cadastrado, valor, onMudar, onEnviar, enviando }) {
  const sufixo = ambiente === "producao" ? "-prod" : "";
  return (
    <BlocoAmbiente ambiente={ambiente}>
      <p className="mb-2 text-[12px]">
        {cadastrado
          ? <span className="font-semibold text-[#1F7A3D]">Cadastrado (id {cadastrado.idCsc})</span>
          : <span className={CLASSE_TEXTO_MUDO}>Não cadastrado</span>}
      </p>
      <form onSubmit={(ev) => onEnviar(ev, ambiente)} className="grid gap-2 sm:grid-cols-[6rem_1fr_auto] sm:items-end">
        <div>
          <label htmlFor={`emissao-csc-id${sufixo}`} className={CLASSE_ROTULO}>Id do CSC</label>
          <input id={`emissao-csc-id${sufixo}`} inputMode="numeric" value={valor.idCsc} onChange={(e) => onMudar((c) => ({ ...c, idCsc: soDigitos(e.target.value, 6) }))} className={CLASSE_CAMPO} />
        </div>
        <div className="min-w-0">
          <label htmlFor={`emissao-csc-cod${sufixo}`} className={CLASSE_ROTULO}>CSC</label>
          <input id={`emissao-csc-cod${sufixo}`} type="password" autoComplete="off" value={valor.codigo} onChange={(e) => onMudar((c) => ({ ...c, codigo: e.target.value }))} className={CLASSE_CAMPO} />
        </div>
        <button type="submit" disabled={enviando === `csc-${ambiente}`} className={CLASSE_BOTAO}>{enviando === `csc-${ambiente}` ? "Salvando…" : "Salvar"}</button>
      </form>
    </BlocoAmbiente>
  );
}

/** Bloco de séries de um ambiente: tabela das séries + formulário de nova série/numeração. */
function BlocoSerie({ ambiente, series, formulario, onMudar, onSalvar, enviando }) {
  const sufixo = ambiente === "producao" ? "-prod" : "";
  return (
    <BlocoAmbiente ambiente={ambiente}>
      <TabelaSeries series={series} />
      <form onSubmit={(ev) => onSalvar(ev, ambiente)} className="mt-3 grid gap-2 sm:grid-cols-[1fr_5rem_7rem_auto] sm:items-end">
        <div>
          <label htmlFor={`emissao-serie-mod${sufixo}`} className={CLASSE_ROTULO}>Documento</label>
          <select id={`emissao-serie-mod${sufixo}`} value={formulario.modelo} onChange={(e) => onMudar((f) => ({ ...f, modelo: Number(e.target.value) }))} className={CLASSE_CAMPO}>
            {MODELOS_DE_DOCUMENTO.map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`emissao-serie-num${sufixo}`} className={CLASSE_ROTULO}>Série</label>
          <input id={`emissao-serie-num${sufixo}`} inputMode="numeric" value={formulario.serie} onChange={(e) => onMudar((f) => ({ ...f, serie: soDigitos(e.target.value, 3) }))} className={CLASSE_CAMPO} />
        </div>
        <div>
          <label htmlFor={`emissao-serie-prox${sufixo}`} className={CLASSE_ROTULO}>Próximo número</label>
          <input id={`emissao-serie-prox${sufixo}`} inputMode="numeric" value={formulario.proximoNumero} onChange={(e) => onMudar((f) => ({ ...f, proximoNumero: soDigitos(e.target.value, 9) }))} className={CLASSE_CAMPO} />
        </div>
        <button type="submit" disabled={enviando === `serie-${ambiente}`} className={CLASSE_BOTAO}>{enviando === `serie-${ambiente}` ? "Salvando…" : "Salvar"}</button>
      </form>
    </BlocoAmbiente>
  );
}

/** Campo do código de pagamento (2 dígitos) de uma forma de pagamento. */
function CampoCodigoPagamento({ forma, chave, valor, onMudar }) {
  return (
    <div className="flex items-end gap-2">
      <label htmlFor={`emissao-tpag-${forma.id}`} className="min-w-0 flex-1 truncate pb-2 text-[13px] font-semibold text-[var(--pp-text-body)]">{forma.nome}</label>
      <input id={`emissao-tpag-${forma.id}`} inputMode="numeric" placeholder="00" value={valor}
        onChange={(e) => onMudar((m) => ({ ...m, [chave]: soDigitos(e.target.value, 2) }))}
        className={`${CLASSE_CAMPO.replace("w-full", "w-20")} shrink-0 text-center tabular-nums`} />
    </div>
  );
}

const AVISO_PONTOS = (
  <p className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2 text-[12px] text-[var(--pp-text-body)]" data-testid="dica-pontos">
    <b>Pontos (programa de fidelidade):</b> deixe o código em branco. O valor pago em pontos é lançado na nota como <b>desconto incondicional</b>, rateado
    proporcionalmente nos produtos, com a informação na nota (padrão aceito pela SEFAZ-SP, RC 32591/2025 — confirme com o contador). Se preencher um código (ex.: 19), os pontos passam a valer como meio de pagamento.
  </p>
);

export default function EmissaoFiscalConfig({ supabase, lojaInfo, formasPagamento = [], emitenteLegado = null, produtos = [], regrasLoja = [], salvarEmitente = null, ctxFiscal = {}, onIrPara = null, onIrTela = null, focoInicial = null, onFocoConsumido = null }) {
  const lojaId = lojaInfo?.id ?? null;
  const documentoDaLoja = lojaInfo?.documento || "";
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
  const [cscHom, setCscHom] = useState(CSC_VAZIO);
  const [cscProd, setCscProd] = useState(CSC_VAZIO);
  const [serieFormHom, setSerieFormHom] = useState(SERIE_INICIAL);
  const [serieFormProd, setSerieFormProd] = useState(SERIE_INICIAL);
  const [mapa, setMapa] = useState({});
  const [taxa, setTaxa] = useState("");
  // Último teste de conexão (E9). Fica guardado no navegador por 12 h para não sumir ao recarregar a página.
  const [teste, setTeste] = useState(() => lerTesteSalvo(lojaId));
  const [producao, setProducao] = useState(null); // E10: liberação da produção (186)
  // Teste de conexão com a SEFAZ de PRODUÇÃO (só consulta o status; não gera nota). Guardado à parte do de homologação.
  const [testeProd, setTesteProd] = useState(() => lerTesteSalvo(`${lojaId}-producao`));
  const [testeProdNfe, setTesteProdNfe] = useState(() => lerTesteSalvo(`${lojaId}-producao-55`)); // NF-e: outro serviço da SEFAZ
  const [aba, setAba] = useState("situacao");

  const formas = formasPagamento.filter((f) => f.active !== false && (f.nome || "").trim());

  // Busca (sem mexer em estado) e aplicação ficam separadas: o efeito só aplica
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
      const migracaoPendente = err?.code === "MIGRACAO_PENDENTE";
      return {
        erro: migracaoPendente
          ? "Os recursos de emissão ainda não estão instalados no banco (migrations 175 e 176)."
          : err?.message || "Não foi possível carregar a configuração de emissão.",
      };
    }
  }, [supabase, lojaId, emitenteLegado]);

  const aplicar = useCallback((resultado) => {
    if (resultado.erro) {
      setErroCarga(resultado.erro);
    } else {
      const { e, cr, se, cf, pr } = resultado.dados;
      setErroCarga("");
      setEmitente(e);
      setCredenciais(cr);
      setSeries(se);
      setConfig(cf);
      setProducao(pr);
      setMapa(cf.mapaMeios || {});
      setTaxa(cf.taxaServicoTratamento || "");
    }
    setCarregando(false);
  }, []);

  const carregar = useCallback(async () => aplicar(await buscarTudo()), [aplicar, buscarTudo]);

  useEffect(() => {
    if (lojaId == null) return undefined;
    let vivo = true;
    buscarTudo().then((resultado) => { if (vivo) aplicar(resultado); });
    return () => { vivo = false; };
  }, [lojaId, buscarTudo, aplicar]);

  const aviso = (bloco, tipo, texto) => setMsg((m) => ({ ...m, [bloco]: { tipo, texto } }));

  // ---- Certificado ----
  async function enviarCertificado(ev) {
    ev.preventDefault();
    if (!arquivo || !senha) return aviso("cert", "erro", "Escolha o arquivo .pfx e digite a senha.");
    setEnviando("cert");
    try {
      const r = await enviarCredencialFiscal(supabase, { acao: "certificado", lojaId, pfxBase64: await arquivoParaBase64(arquivo), senha });
      setSenha("");
      setArquivo(null);
      // certificado novo: os testes de conexão anteriores deixam de valer
      setTeste(null);
      salvarTeste(lojaId, { ok: false });
      setTesteProd(null);
      salvarTeste(`${lojaId}-producao`, { ok: false });
      setTesteProdNfe(null);
      salvarTeste(`${lojaId}-producao-55`, { ok: false });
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
    const guardarTesteDeProducao = (resultado) => {
      const definir = modelo === 55 ? setTesteProdNfe : setTesteProd;
      definir(resultado);
      salvarTeste(`${lojaId}-producao${modelo === 55 ? "-55" : ""}`, resultado);
    };
    try {
      const r = await testarConexaoSefaz(supabase, { lojaId, modelo, ambiente });
      const servico = modelo === 65 ? "NFC-e" : "NF-e";
      const codigo = r.cStat ? ` (código ${r.cStat})` : "";
      aviso("teste", "ok", `SEFAZ ${servico} (${prod ? "PRODUÇÃO" : "homologação"}): ${r.xMotivo || "em operação"}${codigo}.`);
      if (prod) {
        guardarTesteDeProducao({ ok: true, modelo });
      } else {
        setTeste({ ok: true, modelo });
        salvarTeste(lojaId, { ok: true, modelo });
      }
    } catch (err) {
      aviso("teste", "erro", `${prod ? "Produção: " : ""}${err.message}`);
      if (prod) {
        guardarTesteDeProducao({ ok: false, modelo, texto: err.message });
      } else {
        setTeste({ ok: false, modelo, texto: err.message });
        salvarTeste(lojaId, { ok: false });
      }
    } finally {
      setEnviando("");
    }
  }

  // ---- CSC ----
  async function enviarCsc(ev, ambiente) {
    ev.preventDefault();
    const atual = ambiente === "producao" ? cscProd : cscHom;
    setEnviando(`csc-${ambiente}`);
    try {
      await enviarCredencialFiscal(supabase, { acao: "csc", lojaId, ambiente, idCsc: atual.idCsc, csc: atual.codigo });
      const limparCampos = ambiente === "producao" ? setCscProd : setCscHom;
      limparCampos(CSC_VAZIO);
      aviso("csc", "ok", "CSC guardado no cofre.");
      await carregar();
    } catch (err) {
      aviso("csc", "erro", err.message);
    } finally {
      setEnviando("");
    }
  }

  // ---- Séries ----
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

  // ---- Pagamentos e taxa de serviço ----
  async function salvarPagamentos(ev) {
    ev.preventDefault();
    const codigosPreenchidos = Object.entries(mapa).filter(([, v]) => String(v || "").trim() !== "");
    const limpo = Object.fromEntries(codigosPreenchidos.map(([k, v]) => [k, String(v).trim()]));
    const conferencia = conferirMapaMeios(formas, limpo);
    if (conferencia.invalidos.length) return aviso("pag", "erro", `Use 2 dígitos no código de: ${conferencia.invalidos.join(", ")}.`);
    if (conferencia.divergentes.length) return aviso("pag", "erro", `Código não combina com a forma: ${textoProblemasMeios(conferencia)}.`);
    setEnviando("pag");
    try {
      await salvarConfigFiscalVenda(supabase, lojaId, { mapaMeios: limpo, taxaServicoTratamento: taxa || null });
      const faltando = conferencia.semCodigo;
      aviso("pag", "ok", faltando.length ? `Salvo. Ainda faltam códigos para: ${faltando.join(", ")}.` : "Salvo.");
      await carregar();
    } catch (err) {
      aviso("pag", "erro", err.message);
    } finally {
      setEnviando("");
    }
  }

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
    const idDoFoco = passo?.foco;
    if (idDoFoco) setTimeout(() => document.getElementById(idDoFoco)?.focus({ preventScroll: true }), 350);
  }

  // ---- Troca de ambiente de emissão ----
  async function ligarHomologacao() {
    if (!salvarEmitente || !emitente) return { ok: false, erro: MSG_SEM_CADASTRO_FISCAL };
    const novo = { ...emitente, nfceAmbiente: "homologacao" };
    const validacao = validarEmitenteFiscal(novo, documentoDaLoja);
    if (!validacao.ok) return { ok: false, erro: validacao.erros.join(" ") };
    const salvo = await salvarEmitente(lojaId, novo);
    if (!salvo) return { ok: false, erro: "Não foi possível salvar o cadastro fiscal." };
    await carregar();
    return { ok: true };
  }

  // E10: produção. A tela pede a palavra de confirmação; o banco confere a homologação (186).
  async function ligarProducao() {
    if (!salvarEmitente || !emitente) return { ok: false, erro: MSG_SEM_CADASTRO_FISCAL };
    const novo = { ...emitente, nfceAmbiente: "producao" };
    const validacao = validarEmitenteFiscal(novo, documentoDaLoja, { permitirProducao: true });
    if (!validacao.ok) return { ok: false, erro: validacao.erros.join(" ") };
    const salvo = await salvarEmitente(lojaId, novo);
    await carregar();
    if (!salvo) return { ok: false, erro: "O banco não liberou a produção. Veja o que falta no passo 9." };
    return { ok: true };
  }

  // Troca rápida de ambiente (cartão "Ambiente de emissão"): a confirmação digitada é pedida no cartão;
  // o banco ainda confere a trava da produção.
  const trocarAmbiente = (destino) => (destino === "producao" ? ligarProducao() : ligarHomologacao());

  // Vindo do Painel Fiscal: depois de carregar, vai direto ao passo pendente (rola, destaca e põe o cursor).
  const focoFeito = useRef(false);
  useEffect(() => {
    if (!focoInicial || carregando || erroCarga || focoFeito.current) return;
    focoFeito.current = true;
    const { passos } = passosAtivacao({ emitente, documentoLoja: documentoDaLoja, credenciais, series, formas, config, produtos, regrasLoja, ctxFiscal, teste });
    const passo = passos.find((p) => p.alvo === focoInicial && !p.ok) || passos.find((p) => p.alvo === focoInicial) || null;
    setTimeout(() => { irPara(focoInicial, passo); onFocoConsumido?.(); }, 150);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoInicial, carregando, erroCarga]);

  if (lojaId == null) return <p className={`text-[13px] ${CLASSE_TEXTO_MUDO}`}>Selecione uma empresa.</p>;
  if (carregando) return <p className={`text-[13px] ${CLASSE_TEXTO_MUDO}`}>Carregando…</p>;
  if (erroCarga) return <div className={CLASSE_CARTAO}><p className="text-[13px] font-semibold text-[#C81E4A]">{erroCarga}</p></div>;

  const certificado = credenciais.find((c) => c.tipo === "certificado_a1") || null;
  const situacao = situacaoCertificado(certificado);
  const prontidao = prontidaoProducao({ emitente, documentoLoja: documentoDaLoja, credenciais, series, formas, config, produtos, regrasLoja, ctxFiscal, producao, testeProducao: testeProd, testeProducaoNfe: testeProdNfe });
  const ativacao = passosAtivacao({ emitente, documentoLoja: documentoDaLoja, credenciais, series, formas, config, produtos, regrasLoja, ctxFiscal, teste });
  const cscDoAmbiente = (ambiente) => credenciais.find((c) => c.tipo === "csc" && c.ambiente === ambiente);
  const seriesDoAmbiente = (ambiente) => series.filter((s) => s.ambiente === ambiente);
  const podeTestarProducao = emitente?.nfceHabilitada || emitente?.nfeHabilitada;
  const temFormaDePontos = formas.some((f) => /pontos/i.test(f.nome || ""));
  const ocupado = !!enviando;

  return (
    <div className="space-y-3" data-testid="emissao-fiscal-config">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Seções da Emissão">
        {ABAS_EMISSAO.map((t) => <FilterChip key={t.id} size="sm" selected={aba === t.id} onClick={() => setAba(t.id)} label={t.rotulo} />)}
      </div>

      {/* Aba Situação */}
      <div className="space-y-3" hidden={aba !== "situacao"} data-aba="situacao">
        <AmbienteEmissao nfceAmbiente={emitente?.nfceAmbiente} producao={producao} series={series} onTrocar={trocarAmbiente} />
        <AssistenteAtivacaoFiscal resultado={ativacao} onIr={irPara} onLigar={ligarHomologacao} producao={producao} onLigarProducao={ligarProducao} />
        <Aviso msg={msg.assist} />
        <ProntidaoProducao resultado={prontidao} />
      </div>

      {/* Aba Certificado e CSC */}
      <div className="space-y-3" hidden={aba !== "certificado"} data-aba="certificado">
        <section className={CLASSE_CARTAO} aria-labelledby="emissao-cert">
          <TituloDaSecao id="emissao-cert" Icone={FileSignature}>Certificado digital A1</TituloDaSecao>
          <p className={`mt-1 text-[13px] font-semibold ${COR_DO_CERTIFICADO[situacao.estado]}`}>{situacao.texto}</p>
          {certificado && <p className={`text-[12px] ${CLASSE_TEXTO_MUDO}`}>{certificado.titular}</p>}
          <form onSubmit={enviarCertificado} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div className="min-w-0">
              <label htmlFor="emissao-pfx" className={CLASSE_ROTULO}>Arquivo do certificado (.pfx)</label>
              <input id="emissao-pfx" type="file" accept=".pfx,.p12,application/x-pkcs12" onChange={(e) => setArquivo(e.target.files?.[0] || null)} className={CLASSE_CAMPO} />
            </div>
            <div className="min-w-0">
              <label htmlFor="emissao-senha" className={CLASSE_ROTULO}>Senha do certificado</label>
              <input id="emissao-senha" type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} className={CLASSE_CAMPO} />
            </div>
            <button type="submit" disabled={enviando === "cert"} className={CLASSE_BOTAO}>{enviando === "cert" ? "Enviando…" : certificado ? "Trocar certificado" : "Enviar certificado"}</button>
          </form>
          <p className={`mt-2 text-[12px] ${CLASSE_TEXTO_MUDO}`}>O arquivo e a senha vão direto para o cofre do servidor. A tela nunca mostra a senha de volta. O certificado é o mesmo para homologação e produção — só muda qual SEFAZ ele fala.</p>
          <Aviso msg={msg.cert} />
          {certificado && (
            <div className="mt-3 grid gap-3 border-t border-[var(--pp-border)] pt-3 sm:grid-cols-2">
              <BlocoAmbiente ambiente="homologacao">
                <p className="mb-2 text-[12px] font-semibold text-[var(--pp-text-body)]">Testar conexão com a SEFAZ:</p>
                <div className="flex flex-wrap gap-2">
                  <BotaoTestarConexao id="emissao-testar-65" rotulo="NFC-e" ocupado={ocupado} ocupadoCom={enviando === "teste65"} onClick={() => testarConexao(65)} />
                  {emitente?.nfeHabilitada && <BotaoTestarConexao id="emissao-testar-55" rotulo="NF-e" ocupado={ocupado} ocupadoCom={enviando === "teste55"} onClick={() => testarConexao(55)} />}
                </div>
              </BlocoAmbiente>
              {podeTestarProducao && (
                <BlocoAmbiente ambiente="producao" data-testid="teste-producao">
                  <p className="mb-2 text-[12px] font-semibold text-[var(--pp-text-body)]">Testar conexão com a SEFAZ:</p>
                  <div className="flex flex-wrap gap-2">
                    {emitente?.nfceHabilitada && <BotaoTestarConexao id="emissao-testar-prod-65" rotulo="NFC-e" ocupado={ocupado} ocupadoCom={enviando === "testeP65"} onClick={() => testarConexao(65, "producao")} />}
                    {emitente?.nfeHabilitada && <BotaoTestarConexao id="emissao-testar-prod-55" rotulo="NF-e" ocupado={ocupado} ocupadoCom={enviando === "testeP55"} onClick={() => testarConexao(55, "producao")} />}
                  </div>
                  <p className={`mt-2 text-[11px] ${CLASSE_TEXTO_MUDO}`}>Só consulta se o serviço está no ar. Não gera nota nem número.</p>
                </BlocoAmbiente>
              )}
            </div>
          )}
          <Aviso msg={msg.teste} />
        </section>

        <section className={CLASSE_CARTAO} aria-labelledby="emissao-csc">
          <TituloDaSecao id="emissao-csc" Icone={KeyRound}>CSC da NFC-e (código de segurança da SEFAZ)</TituloDaSecao>
          <p className={`mt-1 text-[12px] ${CLASSE_TEXTO_MUDO}`}>Gerado no portal da SEFAZ do seu estado. O QR Code versão 3 dispensa o CSC na emissão normal; ele continua útil para a versão 2.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <BlocoCsc ambiente="homologacao" cadastrado={cscDoAmbiente("homologacao")} valor={cscHom} onMudar={setCscHom} onEnviar={enviarCsc} enviando={enviando} />
            <BlocoCsc ambiente="producao" cadastrado={cscDoAmbiente("producao")} valor={cscProd} onMudar={setCscProd} onEnviar={enviarCsc} enviando={enviando} />
          </div>
          <Aviso msg={msg.csc} />
        </section>
      </div>

      {/* Aba Séries */}
      <div hidden={aba !== "series"} data-aba="series">
        <section className={CLASSE_CARTAO} aria-labelledby="emissao-series">
          <TituloDaSecao id="emissao-series" Icone={ListOrdered}>Séries e numeração</TituloDaSecao>
          <p className={`mt-1 text-[12px] ${CLASSE_TEXTO_MUDO}`}>Homologação e produção têm numeração separada. O sistema não deixa voltar para um número já usado.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <BlocoSerie ambiente="homologacao" series={seriesDoAmbiente("homologacao")} formulario={serieFormHom} onMudar={setSerieFormHom} onSalvar={salvarSerie} enviando={enviando} />
            <BlocoSerie ambiente="producao" series={seriesDoAmbiente("producao")} formulario={serieFormProd} onMudar={setSerieFormProd} onSalvar={salvarSerie} enviando={enviando} />
          </div>
          <Aviso msg={msg.serie} />
        </section>
      </div>

      {/* Aba Pagamentos e nota */}
      <div className="space-y-3" hidden={aba !== "pagamentos"} data-aba="pagamentos">
        <section className={CLASSE_CARTAO} aria-labelledby="emissao-pag">
          <TituloDaSecao id="emissao-pag" Icone={CreditCard}>Pagamentos e taxa de serviço na nota</TituloDaSecao>
          <p className={`mt-1 text-[12px] ${CLASSE_TEXTO_MUDO}`}>Código de 2 dígitos da tabela oficial de meios de pagamento (Informe Técnico ENCAT). Confirme com o contador.</p>
          <form onSubmit={salvarPagamentos} className="mt-3 space-y-3">
            {formas.length === 0 && <p className={`text-[13px] ${CLASSE_TEXTO_MUDO}`}>Nenhuma forma de pagamento ativa.</p>}
            {temFormaDePontos && AVISO_PONTOS}
            <div className="grid gap-3 sm:grid-cols-2">
              {formas.map((forma) => {
                const chave = `id:${forma.id}`;
                return <CampoCodigoPagamento key={chave} forma={forma} chave={chave} valor={mapa[chave] ?? mapa[forma.tipo] ?? ""} onMudar={setMapa} />;
              })}
            </div>
            <div className="max-w-md">
              <label htmlFor="emissao-taxa" className={CLASSE_ROTULO}>Taxa de serviço (gorjeta)</label>
              <select id="emissao-taxa" value={taxa} onChange={(e) => setTaxa(e.target.value)} className={CLASSE_CAMPO}>
                <option value="">Ainda não definido</option>
                <option value="outras_despesas">Entra na nota como outras despesas</option>
                <option value="fora_da_nota">Fica fora da nota</option>
              </select>
            </div>
            <button type="submit" disabled={enviando === "pag"} className={CLASSE_BOTAO}>Salvar pagamentos</button>
          </form>
          <Aviso msg={msg.pag} />
        </section>

        {String(emitente?.crt || "") === "1" && <IbsCbsSimplesConfig key={lojaId} supabase={supabase} lojaId={lojaId} config={config?.ibsCbsSn} onSalvo={carregar} />}
        {emitente?.nfceHabilitada && <EntregaNfceConfig key={`entrega-${lojaId}`} supabase={supabase} lojaId={lojaId} config={config?.entregaNfce} onSalvo={carregar} />}
      </div>
    </div>
  );
}
