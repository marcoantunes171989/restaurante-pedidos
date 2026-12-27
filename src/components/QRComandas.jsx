import { useState, useEffect, useMemo, useRef } from "react";
import { estiloFonteImpressao } from "../lib/fonteImpressao.js";
import { ListPlus, Pause, Pencil, X } from "lucide-react";
import { rotuloNumeroPedidoDia, rotuloMesa } from "../lib/numeroPedido";
import CadastroComandasManual from "./CadastroComandasManual";
import { MAX_NUMERO_COMANDA, chaveComanda, extrairCodigoComanda, numeroDaComanda } from "../lib/comandaCadastro";
import QRCode from "qrcode";
import { uploadImagemProduto, validarImagemProduto } from "../lib/supabase";
import {
  IconBusca, IconImpressora, IconQr, IconComanda, IconCheck, IconLixeira,
  IconChevronDown, IconMesas, IconRecibo, IconCardapio,
} from "./PrimeIcons";
import { CAMPO_LABEL_CLS, CAMPO_INPUT_CLS, CAMPO_SELECT_CLS } from "./Prime.jsx";

// ═══════════════════════════════════════════════════════════
//  Códigos e QR
// ═══════════════════════════════════════════════════════════
const PREFIXO_PADRAO = "CMD";
const MAX_COMANDAS_POR_LOTE = 120;
const MAX_QR_GERADOS_POR_VEZ = 50;
const MAX_MINIATURAS_DO_LOTE = 12;
const PREFIXO_MAX_LETRAS = 5;
const AVISO_DURACAO_MS = 2000;

/** "CMD" + 123 -> "CMD-000123". */
function gerarCodigo(prefixo = PREFIXO_PADRAO, numero) {
  return prefixo + "-" + String(numero).padStart(6, "0");
}

/** Número inteiro de um código "PREFIXO-000123" (123), ou null quando não há número. */
function numeroDoCodigo(codigo = "") {
  const numero = parseInt(String(codigo).split("-")[1], 10);
  return Number.isFinite(numero) ? numero : null;
}

// "alta" usa correção de erro H (QR maior); "media" usa M. Cor: petróleo da paleta.
async function gerarQR(texto, densidade = "alta") {
  const alta = densidade === "alta";
  const opcoesDoQr = {
    width: alta ? 420 : 300,
    margin: 1,
    color: { light: "#ffffff", dark: "#012E46" },
    errorCorrectionLevel: alta ? "H" : "M",
  };
  return QRCode.toDataURL(texto, opcoesDoQr);
}

const TAMANHOS_DE_IMPRESSAO = [
  { id: "58x80", label: "58 × 80 mm (térmica)", w: 58 },
  { id: "80x120", label: "80 × 120 mm (térmica)", w: 80 },
  { id: "a4", label: "A4 (folha)", w: 0 },
];
const rotuloTamanho = (id) => (TAMANHOS_DE_IMPRESSAO.find((t) => t.id === id) || TAMANHOS_DE_IMPRESSAO[0]).label;
const chaveModelo = (lojaId) => `pp_modelo_comanda_${lojaId || "default"}`;

// ═══════════════════════════════════════════════════════════
//  Impressão (usada pelas duas abas)
// ═══════════════════════════════════════════════════════════
const escaparHtml = (texto) => String(texto ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

// Cartão de uma comanda dentro da folha de impressão.
function htmlDoCartao({ codigo, qrUrl }, { nomeEmpresa, chamada, logoTag, instrucaoTag }) {
  return `
    <div class="card">
      <div class="top">${logoTag}<div class="emp">${escaparHtml(nomeEmpresa) || "Restaurante"}</div><div class="tag">Comanda do cliente</div></div>
      <img class="qr" src="${qrUrl}" alt="${escaparHtml(codigo)}" />
      <div class="num">${escaparHtml(codigo)}</div>
      ${chamada ? `<div class="cta">${escaparHtml(chamada)}</div>` : ""}
      ${instrucaoTag}
    </div>`;
}

// Documento HTML completo da impressão: térmica de uma coluna ou A4 em grade.
function montarHtmlDeImpressao(comandas, opcoes) {
  const {
    nomeEmpresa = "Restaurante", logoUrl = "", chamada = "", colunas = 3,
    tamanho = "a4", instrucao = false, layout = "padrao",
  } = opcoes;
  const termica = tamanho !== "a4";
  const larguraMm = termica ? (TAMANHOS_DE_IMPRESSAO.find((t) => t.id === tamanho)?.w || 58) : 0;
  const colunasDaGrade = termica ? 1 : colunas;
  const compacto = layout === "compacto";
  const padding = compacto ? 8 : 14;
  const logoTag = !logoUrl ? "" : `<img class="logo" src="${logoUrl}" alt="logo" />`;
  const instrucaoTag = instrucao ? `<div class="instr">1. Aponte a câmera no QR · 2. Peça pelo cardápio · 3. Envie</div>` : "";
  const cartoes = comandas.map((c) => htmlDoCartao(c, { nomeEmpresa, chamada, logoTag, instrucaoTag })).join("");
  const regraDePagina = termica ? `@page{size:${larguraMm}mm auto;margin:4mm}` : `@page{size:A4;margin:8mm}`;
  const ladoDoQr = termica ? 130 : 150;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/>${estiloFonteImpressao()}
  <title>Comandas — ${escaparHtml(nomeEmpresa)}</title>
  <style>
    ${regraDePagina}*{box-sizing:border-box;margin:0;padding:0}
    body{font-family: 'Inter', 'Segoe UI', Arial, sans-serif;color:#012E46;background:#fff}
    .grade{display:grid;grid-template-columns:repeat(${colunasDaGrade},1fr);gap:${compacto ? 6 : 8}px}
    .card{position:relative;border:1.5px dashed #cbd5e1;border-radius:14px;padding:${padding}px 10px ${padding - 2}px;display:flex;flex-direction:column;align-items:center;text-align:center;break-inside:avoid;page-break-inside:avoid;overflow:hidden}
    .card::before{content:"";position:absolute;top:0;left:0;right:0;background:#012E46;height:6px}
    .top{display:flex;flex-direction:column;align-items:center;margin-top:4px}
    .logo{width:44px;height:44px;object-fit:contain;border-radius:10px;margin-bottom:4px}
    .emp{font-size:15px;font-weight:800;letter-spacing:.3px;line-height:1.1;color:#2D3436}
    .tag{font-size:8px;color:#8A7D73;text-transform:uppercase;letter-spacing:2.5px;margin-top:2px}
    .qr{width:${ladoDoQr}px;height:${ladoDoQr}px;margin:8px 0 6px}
    .num{font-family:'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif;font-size:18px;font-weight:800;letter-spacing:3px;color:#2D3436}
    .cta{font-size:9.5px;color:#5b6b6f;margin-top:5px}
    .instr{margin-top:6px;font-size:8px;color:#8A7D73;line-height:1.3}
  </style></head><body>
  <div class="grade">${cartoes}</div>
  <script>window.onload=function(){setTimeout(function(){window.print();},250)}</script>
  </body></html>`;
}

function imprimirComandas(comandas, opcoes = {}) {
  if (!comandas.length) return;
  const html = montarHtmlDeImpressao(comandas, opcoes);
  const janela = window.open("", "_blank");
  if (!janela) return;
  janela.document.write(html);
  janela.document.close();
}

// ═══════════════════════════════════════════════════════════
//  Peças visuais comuns
// ═══════════════════════════════════════════════════════════
const CLASSE_ROTULO = CAMPO_LABEL_CLS;
const CLASSE_CAMPO = CAMPO_INPUT_CLS;

const CLASSE_ABA_ATIVA = "bg-[#012E46] text-white";
const CLASSE_ABA_INATIVA = "border border-[var(--pp-border)] bg-white text-dash-navy hover:bg-[var(--pp-bg)]";
const CLASSE_ABA_BASE = "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition";
const CLASSE_SECAO = "space-y-4 rounded-xl border border-[var(--pp-border)] bg-white p-5";
const CLASSE_BOTAO_ACAO_BASE =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)]";
const CLASSE_ICONE_PEQUENO = "[&>svg]:h-4 [&>svg]:w-4";
const CLASSE_BOTAO_ACAO = `${CLASSE_BOTAO_ACAO_BASE} ${CLASSE_ICONE_PEQUENO}`;
const CLASSE_BOTAO_ACAO_DESABILITAVEL = `${CLASSE_BOTAO_ACAO_BASE} disabled:opacity-50 ${CLASSE_ICONE_PEQUENO}`;
const CLASSE_BOTAO_CANCELAR = "rounded-xl border border-[var(--pp-border)] bg-white py-3 text-sm font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)]";
const CLASSE_FUNDO_MODAL = "fixed inset-0 z-[100] flex items-center justify-center bg-[#012E46]/60 p-4";

function InterruptorLigaDesliga({ ligado, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      onClick={() => onChange(!ligado)}
      className="flex items-center gap-2.5 text-sm font-semibold text-dash-navy"
    >
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${ligado ? "bg-[#012E46]" : "bg-[var(--pp-border)]"}`}
      >
        <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${ligado ? "translate-x-5" : "translate-x-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

// Cabeçalho numerado de cada seção do formulário (1, 2, 3, 4).
function TituloDeSecao({ n, children }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#012E46] text-xs font-semibold text-white">{n}</span>
      <h4 className="text-base font-semibold text-dash-navy">{children}</h4>
    </div>
  );
}

// Quando o valor vindo de fora muda, repassa o novo valor ao estado local
// (ajuste feito na renderização, sem efeito).
function useAoMudarDeFora(valor, aplicar) {
  const [anterior, setAnterior] = useState(valor);
  if (!Object.is(anterior, valor)) {
    setAnterior(valor);
    aplicar(valor);
  }
}

// ═══════════════════════════════════════════════════════════
//  Tela principal: cabeçalho + abas (Gerar | Cadastrar | Visualizar)
// ═══════════════════════════════════════════════════════════
function BotaoDeAba({ ativa, aoClicar, children, testId }) {
  return (
    <button
      onClick={aoClicar}
      data-testid={testId}
      className={`${CLASSE_ABA_BASE} ${ativa ? CLASSE_ABA_ATIVA : CLASSE_ABA_INATIVA}`}
    >
      {children}
    </button>
  );
}

export function GeradorComandas({
  prefixoLoja = PREFIXO_PADRAO,
  empresa = "Restaurante",
  onGerar,
  comandasRegistradas = [],
  orders = [],
  onExcluirComanda,
  onRenomearComanda,
  onToggleComanda,
  lojaId,
  logoSalvo = "",
  onSalvarLogo,
  onIrCardapioExterno,
}) {
  const [aba, setAba] = useState("gerar"); // "gerar" | "manual" | "visualizar"

  let conteudo;
  if (aba === "manual") {
    conteudo = <CadastroComandasManual prefixoLoja={prefixoLoja} comandasRegistradas={comandasRegistradas} onCadastrar={onGerar} />;
  } else if (aba === "gerar") {
    conteudo = (
      <PainelGerar
        prefixoLoja={prefixoLoja}
        empresa={empresa}
        onGerar={onGerar}
        lojaId={lojaId}
        logoSalvo={logoSalvo}
        onSalvarLogo={onSalvarLogo}
        onIrCardapioExterno={onIrCardapioExterno}
        comandasRegistradas={comandasRegistradas}
      />
    );
  } else {
    conteudo = (
      <PainelVisualizar
        comandasRegistradas={comandasRegistradas}
        orders={orders}
        empresa={empresa}
        prefixoLoja={prefixoLoja}
        onExcluir={onExcluirComanda}
        onRenomear={onRenomearComanda}
        onToggle={onToggleComanda}
      />
    );
  }

  return (
    <main className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="page-title flex items-center gap-2.5 text-2xl font-semibold tracking-tight text-dash-navy">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#012E46]/30 bg-[#012E46]/10 text-[#012E46] [&>svg]:h-5 [&>svg]:w-5"
            ><IconQr /></span>
            Comandas QR — uso local nas mesas
          </h2>
          <p className="mt-1 text-sm text-[var(--pp-text-muted)]">Gere e imprima as comandas físicas das mesas. No atendimento, o tablet escaneia o QR da comanda para abrir o pedido.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <BotaoDeAba ativa={aba === "gerar"} aoClicar={() => setAba("gerar")}>
            <IconQr /> Gerar comandas
          </BotaoDeAba>
          <BotaoDeAba ativa={aba === "manual"} aoClicar={() => setAba("manual")} testId="aba-cadastrar-manual">
            <ListPlus className="h-4 w-4" aria-hidden="true" /> Cadastrar manualmente
          </BotaoDeAba>
          <BotaoDeAba ativa={aba === "visualizar"} aoClicar={() => setAba("visualizar")}>
            <IconRecibo /> Visualizar comandas ({comandasRegistradas.length})
          </BotaoDeAba>
        </div>
      </div>

      {conteudo}
    </main>
  );
}

// ═══════════════════════════════════════════════════════════
//  Aba 1: gerar novas comandas
// ═══════════════════════════════════════════════════════════
const PASSOS_DE_USO = [
  { n: "1", Icone: IconImpressora, t: "Gere e imprima", d: "Crie as comandas com a identidade da empresa e imprima." },
  { n: "2", Icone: IconMesas, t: "Distribua nas mesas", d: "Cada comanda fica disponível para o atendimento local." },
  { n: "3", Icone: IconQr, t: "Escaneie no tablet", d: "O tablet lê o QR e vincula o pedido à comanda da mesa." },
];

function PassoDeUso({ passo, comSeta }) {
  const { Icone } = passo;

  return (
    <div key={passo.n} className="relative flex items-start gap-3 rounded-xl px-3 py-2.5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--pp-bg)] text-[#012E46] [&>svg]:h-5 [&>svg]:w-5"><Icone /></span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-dash-navy">{passo.n}. {passo.t}</p>
        <p className="mt-0.5 text-[12px] leading-snug text-[var(--pp-text-muted)]">{passo.d}</p>
      </div>
      {comSeta && (
        <span className="absolute -right-1 top-1/2 hidden -translate-y-1/2 text-[var(--pp-border)] sm:block [&>svg]:-rotate-90"><IconChevronDown /></span>
      )}
    </div>
  );
}

function PassosDeUso() {
  const indiceDoUltimo = PASSOS_DE_USO.length - 1;
  return (
    <div className="grid gap-2 rounded-xl border border-[var(--pp-border)] bg-white p-3 sm:grid-cols-3 sm:items-stretch">
      {PASSOS_DE_USO.map((passo, i) => (
        <PassoDeUso key={passo.n} passo={passo} comSeta={i < indiceDoUltimo} />
      ))}
    </div>
  );
}

function AvisoCardapioExterno({ aoIrCardapioExterno }) {
  return (
    <div
      className="flex flex-col gap-2 rounded-2xl border border-[#012E46]/20 bg-[#012E46]/[0.04] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2">
        <span
          className="mt-0.5 shrink-0 text-[#012E46] [&>svg]:h-4 [&>svg]:w-4"
        ><IconCardapio /></span>
        <p className="text-sm text-dash-navy">Procurando o link do <b>cardápio digital do cliente</b> (externo)? Ele fica na tela <b>Cardápio externo</b>.</p>
      </div>
      {aoIrCardapioExterno && (
        <button onClick={aoIrCardapioExterno} className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-[#012E46] hover:underline">
          Abrir Cardápio externo ↗
        </button>
      )}
    </div>
  );
}

// Indicadores 100% derivados do banco (tab_comandas: codigo, ativo).
function calcularIndicadores(comandasRegistradas, prefixoLoja) {
  const total = comandasRegistradas.length;
  const ativas = comandasRegistradas.filter((c) => c.ativo !== false).length;
  const numeros = comandasRegistradas
    .map((c) => numeroDoCodigo(c.codigo))
    .filter((n) => n != null)
    .sort((a, b) => a - b);
  const menor = numeros[0];
  const maior = numeros[numeros.length - 1];
  return {
    total,
    ativas,
    inativas: total - ativas,
    faixa: numeros.length ? `${gerarCodigo(prefixoLoja, menor)} → ${gerarCodigo(prefixoLoja, maior)}` : "—",
    proximo: gerarCodigo(prefixoLoja, numeros.length ? maior + 1 : 1),
  };
}

function CartaoIndicador({ indicador }) {
  const { rot, val, sub, cor, Icone, mono } = indicador;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-[var(--pp-border)] bg-white p-4">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl [&>svg]:h-5 [&>svg]:w-5" style={{ background: `${cor}1A`, color: cor }}><Icone /></span>
      <div className="min-w-0">
        <p className="pp-cabe text-xs font-semibold text-[var(--pp-text-muted)]">{rot}</p>
        <p className={`text-dash-navy ${mono ? "font-mono text-sm font-semibold" : "page-title text-xl font-semibold"}`}>{val}</p>
        {sub && <p className="mt-0.5 pp-cabe text-[11px] font-semibold text-[var(--pp-text-muted)]">{sub}</p>}
      </div>
    </div>
  );
}

function SecaoIdentidade({
  nomeEmpresa, setNomeEmpresa, chamada, setChamada, logoUrl, setLogoUrl,
  uploadandoLogo, erroLogo, fileLogoRef, aoImportarLogo, aoRemoverLogo, aoSalvar,
}) {
  return (
    <section className={CLASSE_SECAO}>
      <TituloDeSecao n="1">Identidade da comanda</TituloDeSecao>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-1">
          <label htmlFor="qrcomandas-nome-da-empresa" className={CLASSE_ROTULO}>Nome da empresa</label>
          <input id="qrcomandas-nome-da-empresa" value={nomeEmpresa} onChange={(e) => setNomeEmpresa(e.target.value)} placeholder="Ex.: Pizzaria do Bairro" className={CLASSE_CAMPO} />
        </div>
        <div className="sm:col-span-1">
          <label htmlFor="qrcomandas-frase-no-rodape" className={CLASSE_ROTULO}>Frase no rodapé</label>
          <input id="qrcomandas-frase-no-rodape" value={chamada} onChange={(e) => setChamada(e.target.value)} placeholder="Escaneie e faça seu pedido" className={CLASSE_CAMPO} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="qrcomandas-logo-da-empresa" className={CLASSE_ROTULO}>Logo da empresa</label>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)]">
              {logoUrl
                ? <img src={logoUrl} alt="logo" className="h-full w-full object-contain p-1" onError={() => {}} />
                : <span className="text-[var(--pp-text-muted)] [&>svg]:h-6 [&>svg]:w-6"><IconMesas /></span>}
              {uploadandoLogo && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/70"><span className="h-5 w-5 animate-spin rounded-full border-2 border-[#012E46] border-t-transparent" /></div>
              )}
            </div>
            <div className="flex flex-1 flex-col gap-2">
              <input ref={fileLogoRef} type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" className="hidden" onChange={aoImportarLogo} />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => fileLogoRef.current?.click()}
                  disabled={uploadandoLogo}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3.5 py-2 text-sm font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)] disabled:opacity-50"
                >
                  Trocar logo
                </button>
                {logoUrl && (
                  <button type="button" onClick={aoRemoverLogo} className="inline-flex items-center gap-1.5 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/[0.06] px-3 py-2 text-sm font-semibold text-[#B91C1C] transition hover:bg-[#DC2626]/12 [&>svg]:h-4 [&>svg]:w-4">
                    <IconLixeira />
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[var(--pp-text-muted)]">PNG, JPG ou JPEG · Máx. 2 MB</p>
              <input id="qrcomandas-logo-da-empresa" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="ou cole uma URL da logo…" className={`${CLASSE_CAMPO} text-xs`} />
            </div>
          </div>
          {erroLogo && <p className="mt-1.5 text-[11px] font-semibold text-[#B91C1C]">{erroLogo}</p>}
        </div>
      </div>
      <div className="flex justify-end">
        <button onClick={aoSalvar} className="inline-flex items-center gap-2 rounded-xl border border-[#5E8C31]/30 bg-[#5E8C31]/10 px-4 py-2 text-sm font-semibold text-[#3F6021] transition hover:bg-[#5E8C31]/20 [&>svg]:h-4 [&>svg]:w-4">
          <IconCheck /> Salvar identidade
        </button>
      </div>
    </section>
  );
}

function SecaoNumeracao({ prefixo, setPrefixo, inicio, setInicio, qtdEfetiva, setQuantidade, colunas, setColunas, codigoExemplo }) {
  const maximoNoLote = Math.min(MAX_COMANDAS_POR_LOTE, MAX_NUMERO_COMANDA - inicio + 1);
  return (
    <section className={CLASSE_SECAO}>
      <TituloDeSecao n="2">Numeração e lote</TituloDeSecao>
      <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        <div>
          <label htmlFor="qrcomandas-prefixo" className={CLASSE_ROTULO}>Prefixo</label>
          <input id="qrcomandas-prefixo"
            value={prefixo}
            onChange={(e) => setPrefixo(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, PREFIXO_MAX_LETRAS))}
            maxLength={PREFIXO_MAX_LETRAS}
            className={`${CLASSE_CAMPO} font-mono font-semibold tracking-widest`}
          />
        </div>
        <div>
          <label htmlFor="qrcomandas-numero-inicial" className={CLASSE_ROTULO}>Número inicial</label>
          <input id="qrcomandas-numero-inicial" type="number" min={1} max={MAX_NUMERO_COMANDA} value={inicio} onChange={(e) => setInicio(Math.min(MAX_NUMERO_COMANDA, Math.max(1, Number(e.target.value))))} className={CLASSE_CAMPO} />
        </div>
        <div>
          <label htmlFor="qrcomandas-quantidade" className={CLASSE_ROTULO}>Quantidade</label>
          <input id="qrcomandas-quantidade" type="number" min={1} max={maximoNoLote} value={qtdEfetiva} onChange={(e) => setQuantidade(Math.min(MAX_COMANDAS_POR_LOTE, MAX_NUMERO_COMANDA - inicio + 1, Math.max(1, Number(e.target.value))))} className={CLASSE_CAMPO} />
        </div>
        <div>
          <label htmlFor="qrcomandas-colunas-por-linha" className={CLASSE_ROTULO}>Colunas por linha</label>
          <select id="qrcomandas-colunas-por-linha"
            value={colunas}
            onChange={(e) => setColunas(Number(e.target.value))}
            className={CAMPO_SELECT_CLS}
          >
            <option value={2}>2 por linha</option>
            <option value={3}>3 por linha (padrão)</option>
            <option value={4}>4 por linha</option>
          </select>
        </div>
      </div>
      <div
        className="flex items-center gap-2.5 rounded-xl border border-[#012E46]/25 bg-[#012E46]/[0.06] px-4 py-2.5"
      >
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#012E46]/15 text-[#012E46] [&>svg]:h-4 [&>svg]:w-4"
        ><IconRecibo /></span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Resumo automático deste lote</p>
          <p className="pp-cabe font-mono text-sm font-semibold text-dash-navy">{codigoExemplo} até {gerarCodigo(prefixo || PREFIXO_PADRAO, inicio + qtdEfetiva - 1)}</p>
        </div>
      </div>
    </section>
  );
}

function SecaoConfiguracoes({
  tamanho, setTamanho, densidade, setDensidade, layout, setLayout,
  instrucaoUso, setInstrucaoUso, mostrarLogo, setMostrarLogo,
}) {
  return (
    <section className={CLASSE_SECAO}>
      <TituloDeSecao n="3">Configurações inteligentes</TituloDeSecao>
      <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
        <div>
          <label htmlFor="qrcomandas-tamanho-de-impressao" className={CLASSE_ROTULO}>Tamanho de impressão</label>
          <select id="qrcomandas-tamanho-de-impressao"
            value={tamanho}
            onChange={(e) => setTamanho(e.target.value)}
            className={CAMPO_SELECT_CLS}
          >
            {TAMANHOS_DE_IMPRESSAO.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="qrcomandas-densidade-do-qr" className={CLASSE_ROTULO}>Densidade do QR</label>
          <select id="qrcomandas-densidade-do-qr"
            value={densidade}
            onChange={(e) => setDensidade(e.target.value)}
            className={CAMPO_SELECT_CLS}
          >
            <option value="alta">Alta (mais robusto)</option>
            <option value="media">Média (mais leve)</option>
          </select>
        </div>
        <div>
          <label htmlFor="qrcomandas-layout" className={CLASSE_ROTULO}>Layout</label>
          <select id="qrcomandas-layout"
            value={layout}
            onChange={(e) => setLayout(e.target.value)}
            className={CAMPO_SELECT_CLS}
          >
            <option value="padrao">Padrão</option>
            <option value="compacto">Compacto</option>
          </select>
        </div>
        <div className="flex items-center pt-1 sm:pt-6"><InterruptorLigaDesliga ligado={instrucaoUso} onChange={setInstrucaoUso} label="Instrução de uso" /></div>
        <div className="flex items-center pt-1 sm:pt-6"><InterruptorLigaDesliga ligado={mostrarLogo} onChange={setMostrarLogo} label="Mostrar logo" /></div>
      </div>
      <p className="text-[11px] text-[var(--pp-text-muted)]">Configurações otimizadas para melhor leitura do QR e apresentação.</p>
    </section>
  );
}

function SecaoAcoes({ lote, gerando, prefixo, aviso, aoSalvarModelo, aoGerarPdf, aoImprimirTeste, aoGerar }) {
  return (
    <section className="space-y-3 rounded-xl border border-[var(--pp-border)] bg-white p-5">
      <TituloDeSecao n="4">Ações</TituloDeSecao>
      <div className="grid gap-2.5 sm:grid-cols-2 2xl:grid-cols-4">
        <button onClick={aoSalvarModelo} className={CLASSE_BOTAO_ACAO}><IconCheck /> Salvar modelo</button>
        <button onClick={aoGerarPdf} disabled={!lote.length} className={CLASSE_BOTAO_ACAO_DESABILITAVEL}><IconRecibo /> Gerar PDF</button>
        <button onClick={aoImprimirTeste} className={CLASSE_BOTAO_ACAO}><IconImpressora /> Imprimir teste</button>
        <button onClick={aoGerar} disabled={gerando || prefixo.length < 1} className="btn-petroleo inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60 [&>svg]:h-4 [&>svg]:w-4">
          {gerando ? "Gerando…" : <><IconQr /> Gerar lote de comandas</>}
        </button>
      </div>
      {aviso && <p className="rounded-xl border border-[#5E8C31]/25 bg-[#5E8C31]/10 px-3.5 py-2 text-sm font-semibold text-[#3F6021]">{aviso}</p>}
    </section>
  );
}

function FrenteDaPrevia({ mostrarLogo, logoUrl, nomeEmpresa, qrAmostra, codigoExemplo, chamada }) {
  return (
    <div
      className="flex flex-col items-center px-4 pb-4 pt-3 text-center"
    >
      {mostrarLogo && logoUrl ? <img src={logoUrl} alt="logo" className="mb-1 h-11 w-11 rounded-lg object-contain" /> : null}
      <p className="text-[15px] font-semibold leading-tight text-dash-navy">{nomeEmpresa || "Restaurante"}</p>
      <p className="text-[8px] font-semibold uppercase tracking-[2px] text-[var(--pp-text-muted)]">Comanda do cliente</p>
      <div className="my-2 h-[150px] w-[150px] overflow-hidden rounded-lg bg-[var(--pp-bg)]">
        {qrAmostra
          ? <img src={qrAmostra} alt="qr" className="h-full w-full" />
          : <div className="flex h-full w-full items-center justify-center text-xs text-[var(--pp-text-muted)]">QR</div>}
      </div>
      <p className="font-mono text-lg font-semibold tracking-widest text-dash-navy">{codigoExemplo}</p>
      {chamada && <p className="mt-1 text-[10px] text-[var(--pp-text-muted)]">{chamada}</p>}
    </div>
  );
}

function VersoDaPrevia({ codigoExemplo }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 pb-5 pt-4 text-center">
      <p className="text-[13px] font-semibold text-dash-navy">Como pedir</p>
      <ol className="space-y-1.5 text-left text-[11px] text-[var(--pp-text-muted)]">
        <li><b className="text-dash-navy">1.</b> Abra a câmera e aponte para o QR.</li>
        <li><b className="text-dash-navy">2.</b> Escolha os itens no cardápio.</li>
        <li><b className="text-dash-navy">3.</b> Envie — o pedido vai para a comanda da mesa.</li>
      </ol>
      <p className="mt-1 font-mono text-sm font-semibold tracking-widest text-dash-navy">{codigoExemplo}</p>
    </div>
  );
}

function PreviaEmTempoReal({
  verPreview, setVerPreview, mostrarLogo, logoUrl, nomeEmpresa, qrAmostra, codigoExemplo, chamada,
  tamanho, totalPaginas, lote,
}) {
  const estatisticas = [
    { r: "Tamanho", v: rotuloTamanho(tamanho).split(" (")[0] },
    { r: "Total de páginas", v: `${totalPaginas} pág.` },
    { r: "Status", v: lote.length ? "Pronto para imprimir" : "Aguardando geração", ok: lote.length > 0 },
  ];
  return (
    <div className="rounded-xl border border-[var(--pp-border)] bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-dash-navy"><span className="text-[#012E46] [&>svg]:h-4 [&>svg]:w-4"><IconBusca /></span> Pré-visualização em tempo real</p>
        <select aria-label="Lado da pré-visualização" value={verPreview} onChange={(e) => setVerPreview(e.target.value)} className="rounded-lg border border-[var(--pp-border)] bg-white px-2.5 py-1.5 text-xs font-semibold text-dash-navy outline-none">
          <option value="frente">Ver frente</option>
          <option value="verso">Ver verso</option>
        </select>
      </div>

      <div
        className="mx-auto w-full max-w-[240px] overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white"
      >
        <div
          className="h-1.5 w-full bg-[#012E46]"
        />
        {verPreview === "frente"
          ? <FrenteDaPrevia mostrarLogo={mostrarLogo} logoUrl={logoUrl} nomeEmpresa={nomeEmpresa} qrAmostra={qrAmostra} codigoExemplo={codigoExemplo} chamada={chamada} />
          : <VersoDaPrevia codigoExemplo={codigoExemplo} />}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 min-[430px]:grid-cols-3 lg:max-2xl:grid-cols-1">
        {estatisticas.map((s) => (
          <div key={s.r} className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2.5 py-2 text-center">
            <p className="text-[9px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">{s.r}</p>
            <p className={`mt-0.5 text-[11px] font-semibold ${s.ok ? "text-[#3F6021]" : "text-dash-navy"}`}>{s.v}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-[10px] text-[var(--pp-text-muted)]">A pré-visualização pode variar levemente da impressão real.</p>
    </div>
  );
}

function LoteGerado({ lote }) {
  return (
    <div className="rounded-xl border border-[var(--pp-border)] bg-white p-4">
      <p className="mb-3 text-sm font-semibold text-dash-navy">Lote gerado ({lote.length})</p>
      <div className="grid grid-cols-3 gap-2">
        {lote.slice(0, MAX_MINIATURAS_DO_LOTE).map(({ codigo, qrUrl }) => (
          <div key={codigo} className="flex flex-col items-center rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-1.5 text-center">
            <img src={qrUrl} alt={codigo} className="h-14 w-14 rounded-md bg-white p-0.5" />
            <p className="mt-1 font-mono text-[9px] font-semibold text-dash-navy">{codigo}</p>
          </div>
        ))}
      </div>
      {lote.length > MAX_MINIATURAS_DO_LOTE && (
        <p className="mt-2 text-center text-[11px] text-[var(--pp-text-muted)]">+ {lote.length - MAX_MINIATURAS_DO_LOTE} no lote</p>
      )}
    </div>
  );
}

// Preferências de impressão guardadas neste aparelho (lidas uma vez).
function lerModeloSalvo(lojaId) {
  try { return JSON.parse(localStorage.getItem(chaveModelo(lojaId)) || "{}") || {}; }
  catch { return {}; }
}

// Modelo do cartão (texto, colunas, tamanho, layout...) lembrado neste aparelho.
// As preferências são lidas uma vez, ao abrir o painel.
function useModeloDoCartao(lojaId) {
  const [modelo] = useState(() => lerModeloSalvo(lojaId));
  const [chamada, setChamada] = useState(modelo.chamada ?? "Escaneie e faça seu pedido");
  const [colunas, setColunas] = useState(modelo.colunas ?? 3);
  const [tamanho, setTamanho] = useState(modelo.tamanho ?? "58x80");
  const [instrucaoUso, setInstrucaoUso] = useState(typeof modelo.instrucaoUso === "boolean" ? modelo.instrucaoUso : true);
  const [mostrarLogo, setMostrarLogo] = useState(typeof modelo.mostrarLogo === "boolean" ? modelo.mostrarLogo : true);
  const [densidade, setDensidade] = useState(modelo.densidade ?? "alta");
  const [layout, setLayout] = useState(modelo.layout ?? "padrao");

  // Devolve se conseguiu gravar (o armazenamento pode estar bloqueado).
  function gravar() {
    try {
      localStorage.setItem(chaveModelo(lojaId), JSON.stringify({ chamada, colunas, tamanho, instrucaoUso, mostrarLogo, densidade, layout }));
      return true;
    } catch {
      return false;
    }
  }

  return {
    chamada, setChamada, colunas, setColunas, tamanho, setTamanho, instrucaoUso, setInstrucaoUso,
    mostrarLogo, setMostrarLogo, densidade, setDensidade, layout, setLayout, gravar,
  };
}

// Gera os QR de um lote numerado, um após o outro.
async function gerarLoteDeQR({ prefixo, inicio, quantidade, densidade }) {
  const lote = [];
  for (let i = 0; i < quantidade; i++) {
    const numero = inicio + i;
    const codigo = gerarCodigo(prefixo, numero);
    lote.push({ codigo, qrUrl: await gerarQR(codigo, densidade) });
  }
  return lote;
}

function PainelGerar({ prefixoLoja, empresa, onGerar, lojaId, logoSalvo = "", onSalvarLogo, onIrCardapioExterno, comandasRegistradas = [] }) {
  const [nomeEmpresa, setNomeEmpresa] = useState(() => empresa);
  const [logoUrl, setLogoUrl] = useState(logoSalvo || "");
  const {
    chamada, setChamada, colunas, setColunas, tamanho, setTamanho, instrucaoUso, setInstrucaoUso,
    mostrarLogo, setMostrarLogo, densidade, setDensidade, layout, setLayout, gravar: gravarModelo,
  } = useModeloDoCartao(lojaId);
  const [prefixo, setPrefixo] = useState(() => prefixoLoja);
  const [inicio, setInicio] = useState(() => 1);
  const [quantidade, setQuantidade] = useState(() => 10);
  // O número da comanda vai de 1 a 9999: o lote nunca passa disso.
  const qtdEfetiva = Math.max(1, Math.min(quantidade, MAX_NUMERO_COMANDA - inicio + 1));
  const [lote, setLote] = useState([]);
  const [gerando, setGerando] = useState(() => false);
  const [uploadandoLogo, setUploadandoLogo] = useState(false);
  const [erroLogo, setErroLogo] = useState("");
  const [aviso, setAviso] = useState("");
  const [verPreview, setVerPreview] = useState("frente"); // frente | verso
  const [qrAmostra, setQrAmostra] = useState(() => "");
  const fileLogoRef = useRef(null);

  // A identidade acompanha a empresa, a logo e o prefixo que vêm do banco.
  useAoMudarDeFora(logoSalvo, (logo) => setLogoUrl(logo || ""));
  useAoMudarDeFora(empresa, setNomeEmpresa);
  useAoMudarDeFora(prefixoLoja, setPrefixo);

  const opcoesDeImpressao = () => ({
    nomeEmpresa, logoUrl: mostrarLogo ? logoUrl : "", chamada, colunas, tamanho, instrucao: instrucaoUso, layout,
  });

  const indicadores = useMemo(() => calcularIndicadores(comandasRegistradas, prefixoLoja), [comandasRegistradas, prefixoLoja]);

  // Estimativa real de páginas pelo layout escolhido.
  const cartoesPorPagina = colunas * (tamanho === "a4" ? 5 : 3);
  const totalPaginas = Math.max(1, Math.ceil((lote.length || qtdEfetiva) / cartoesPorPagina));

  // Prévia do QR: amostra do primeiro código do lote.
  useEffect(() => {
    let descartado = false;
    gerarQR(gerarCodigo(prefixo || PREFIXO_PADRAO, inicio), densidade).then((url) => { if (!descartado) setQrAmostra(url); });
    return () => { descartado = true; };
  }, [prefixo, inicio, densidade]);

  function mostrarAviso(mensagem) {
    setAviso(mensagem);
    setTimeout(() => setAviso(""), AVISO_DURACAO_MS);
  }

  // Importa a logo: Storage, depois banco, e reflete na prévia e na impressão.
  async function importarLogo(e) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    setErroLogo("");
    const erroDeValidacao = validarImagemProduto(arquivo);
    if (erroDeValidacao) { setErroLogo(erroDeValidacao); return; }
    setUploadandoLogo(true);
    try {
      const url = await uploadImagemProduto(arquivo, lojaId || "logos");
      setLogoUrl(url);
      if (onSalvarLogo) await onSalvarLogo(url);
    } catch (err) {
      setErroLogo(err.message || "Falha ao enviar a logo.");
    }
    setUploadandoLogo(false);
  }

  function removerLogo() {
    setLogoUrl("");
    if (onSalvarLogo) onSalvarLogo("");
  }

  function salvarIdentidade() {
    if (onSalvarLogo) onSalvarLogo(logoUrl.trim());
    mostrarAviso("Identidade salva na empresa.");
  }

  function salvarModelo() {
    mostrarAviso(gravarModelo() ? "Modelo salvo neste dispositivo." : "Não foi possível salvar o modelo.");
  }

  async function gerarLote() {
    setGerando(true);
    const novoLote = await gerarLoteDeQR({ prefixo, inicio, quantidade: qtdEfetiva, densidade });
    setLote(novoLote);
    setGerando(false);
    if (novoLote[0]) setQrAmostra(novoLote[0].qrUrl);
    if (onGerar) onGerar(novoLote.map((c) => c.codigo));
    mostrarAviso(`${novoLote.length} comanda(s) gerada(s) e registrada(s).`);
  }

  function gerarPdf() {
    if (!lote.length) { mostrarAviso("Gere o lote antes de exportar o PDF."); return; }
    imprimirComandas(lote, opcoesDeImpressao());
  }

  async function imprimirTeste() {
    const codigo = gerarCodigo(prefixo || PREFIXO_PADRAO, inicio);
    const qrUrl = qrAmostra || await gerarQR(codigo, densidade);
    imprimirComandas([{ codigo, qrUrl }], opcoesDeImpressao());
  }

  const codigoExemplo = gerarCodigo(prefixo || PREFIXO_PADRAO, inicio);
  const indicador = (rot, val, sub, cor, Icone, mono = false) => ({ rot, val, sub, cor, Icone, mono });
  const cartoesDeIndicador = [
    indicador("Total de comandas geradas", indicadores.total, "registradas nesta empresa", "#012E46", IconComanda),
    indicador("Faixa numérica atual", indicadores.faixa, `Próximo: ${indicadores.proximo}`, "#012E46", IconRecibo, true),
    indicador("Comandas ativas", indicadores.ativas, indicadores.inativas > 0 ? `${indicadores.inativas} inativa(s)` : "todas ativas", "#5E8C31", IconCheck),
    indicador("Prontas para impressão", lote.length, lote.length ? "comandas neste lote" : "gere um lote", "#F38525", IconImpressora),
  ];

  return (
    <div className="space-y-5">
      <PassosDeUso />
      <AvisoCardapioExterno aoIrCardapioExterno={onIrCardapioExterno} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cartoesDeIndicador.map((c) => <CartaoIndicador key={c.rot} indicador={c} />)}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <SecaoIdentidade
            nomeEmpresa={nomeEmpresa} setNomeEmpresa={setNomeEmpresa}
            chamada={chamada} setChamada={setChamada}
            logoUrl={logoUrl} setLogoUrl={setLogoUrl}
            uploadandoLogo={uploadandoLogo} erroLogo={erroLogo} fileLogoRef={fileLogoRef}
            aoImportarLogo={importarLogo} aoRemoverLogo={removerLogo} aoSalvar={salvarIdentidade}
          />
          <SecaoNumeracao
            prefixo={prefixo} setPrefixo={setPrefixo} inicio={inicio} setInicio={setInicio}
            qtdEfetiva={qtdEfetiva} setQuantidade={setQuantidade} colunas={colunas} setColunas={setColunas}
            codigoExemplo={codigoExemplo}
          />
          <SecaoConfiguracoes
            tamanho={tamanho} setTamanho={setTamanho} densidade={densidade} setDensidade={setDensidade}
            layout={layout} setLayout={setLayout} instrucaoUso={instrucaoUso} setInstrucaoUso={setInstrucaoUso}
            mostrarLogo={mostrarLogo} setMostrarLogo={setMostrarLogo}
          />
          <SecaoAcoes
            lote={lote} gerando={gerando} prefixo={prefixo} aviso={aviso}
            aoSalvarModelo={salvarModelo} aoGerarPdf={gerarPdf} aoImprimirTeste={imprimirTeste} aoGerar={gerarLote}
          />
        </div>

        <div className="space-y-4">
          <PreviaEmTempoReal
            verPreview={verPreview} setVerPreview={setVerPreview} mostrarLogo={mostrarLogo} logoUrl={logoUrl}
            nomeEmpresa={nomeEmpresa} qrAmostra={qrAmostra} codigoExemplo={codigoExemplo} chamada={chamada}
            tamanho={tamanho} totalPaginas={totalPaginas} lote={lote}
          />
          {lote.length > 0 && <LoteGerado lote={lote} />}
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
//  Aba 2: visualizar, reimprimir e editar comandas existentes
// ═══════════════════════════════════════════════════════════
function CartaoDaComandaRegistrada({
  comanda, selecionada, qr, pedidos, aoAlternarSelecao, aoReimprimir, aoEditar, aoAlternarAtiva, aoExcluir, aoVerBloqueio,
}) {
  const inativa = comanda.ativo === false;
  const temHistorico = pedidos.length > 0;
  return (
    <div
      onClick={aoAlternarSelecao}
      className={`group cursor-pointer rounded-xl border p-3 transition ${selecionada ? "border-[#012E46]/60 bg-[#012E46]/[0.06]" : "border-[var(--pp-border)] bg-white hover:bg-[var(--pp-bg)]"}`}
    >
      <div className="flex items-center gap-3">
        <input aria-label="Selecionar comanda" type="checkbox" checked={selecionada} onChange={aoAlternarSelecao} onClick={(e) => e.stopPropagation()} className="h-4 w-4 shrink-0 accent-[#F38525]" />
        <div className="min-w-0 flex-1">
          <div className="relative mb-1 inline-block">
            {qr
              ? <img src={qr} alt={comanda.codigo} className={`h-16 w-16 rounded-lg border border-[var(--pp-border)] bg-white p-0.5 ${inativa ? "opacity-40 grayscale" : ""}`} />
              : <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] text-[10px] text-[var(--pp-text-muted)]">QR</div>}
            {inativa && <span className="absolute -bottom-1 left-0 right-0 rounded-full bg-[var(--pp-text-muted)] px-1 py-0.5 text-center text-[9px] font-semibold text-white">INATIVA</span>}
            {temHistorico && <span title={`${pedidos.length} pedido(s)`} className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#012E46] text-[9px] font-semibold text-white">{pedidos.length}</span>}
          </div>
          <p className={`font-mono text-xs font-semibold ${inativa ? "text-[var(--pp-text-muted)] line-through" : "text-dash-navy"}`}>{comanda.codigo}</p>
        </div>
        <div className="flex shrink-0 flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button onClick={aoReimprimir} title="Reimprimir esta comanda" className="rounded-lg border border-[var(--pp-border)] bg-white p-2 text-[#012E46] transition hover:bg-[var(--pp-bg)] [&>svg]:h-4 [&>svg]:w-4"><IconImpressora /></button>
          <button onClick={aoEditar} title="Editar código" aria-label="Editar código" className="rounded-lg border border-[var(--pp-border)] bg-white p-2 text-dash-navy transition hover:bg-[var(--pp-bg)] text-xs font-semibold"><Pencil size={14} aria-hidden="true" /></button>
          {aoAlternarAtiva && (
            <button
              onClick={aoAlternarAtiva}
              title={inativa ? "Reativar comanda" : "Inativar comanda"}
              className={`rounded-lg border p-2 text-xs font-semibold transition ${inativa ? "border-[#5E8C31]/30 bg-[#5E8C31]/10 text-[#3F6021] hover:bg-[#5E8C31]/20" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)]"}`}
            >
              {inativa ? "▶" : "⏸"}
            </button>
          )}
          {aoExcluir && (
            <button
              onClick={temHistorico ? aoVerBloqueio : aoExcluir}
              title={temHistorico ? "Comanda com histórico — veja opções" : "Excluir comanda"}
              className="rounded-lg border border-[#DC2626]/25 bg-[#DC2626]/[0.06] p-2 text-[#B91C1C] transition hover:bg-[#DC2626]/12 [&>svg]:h-4 [&>svg]:w-4"
            ><IconLixeira /></button>
          )}
        </div>
      </div>
    </div>
  );
}

function ModalConfirmarExclusao({ comanda, aoCancelar, aoConfirmar }) {
  return (
    <div className={CLASSE_FUNDO_MODAL} onClick={aoCancelar}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm space-y-4 rounded-2xl border border-[var(--pp-border)] bg-white p-6">
        <div>
          <h2 className="text-lg font-semibold text-dash-navy">Excluir comanda?</h2>
          <p className="mt-1 text-sm text-[var(--pp-text-muted)]">A comanda <span className="font-mono font-semibold text-dash-navy">{comanda.codigo}</span> será removida do sistema permanentemente.</p>
        </div>
        <div className="flex gap-3">
          <button onClick={aoCancelar} className={`flex-1 ${CLASSE_BOTAO_CANCELAR}`}>Cancelar</button>
          <button onClick={aoConfirmar} className="flex-[1.5] rounded-xl bg-[#DC2626] py-3 text-sm font-semibold text-white transition hover:opacity-90">Excluir</button>
        </div>
      </div>
    </div>
  );
}

const MAX_PEDIDOS_NA_LISTA_DO_BLOQUEIO = 10;

// Exclusão bloqueada: a comanda tem pedidos e apagá-la quebraria o histórico.
function ModalComandaComHistorico({ comanda, pedidos, aoCancelar, aoAlternarAtiva }) {
  const inativa = comanda.ativo === false;
  return (
    <div className={CLASSE_FUNDO_MODAL} onClick={aoCancelar}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#012E46]/30 bg-white"
      >
        <div
          className="flex items-center gap-3 border-b border-[#012E46]/20 bg-[#012E46]/[0.06] px-6 py-4"
        >
          <span
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#012E46]/15 text-[#012E46] [&>svg]:h-5 [&>svg]:w-5"
          ><IconComanda /></span>
          <div>
            <h2 className="text-base font-semibold text-dash-navy">Comanda com histórico de pedidos</h2>
            <p
              className="text-xs text-[#012E46]"
            >Exclusão bloqueada para preservar as referências</p>
          </div>
        </div>
        <div className="space-y-4 px-6 py-5">
          <p className="text-sm text-dash-navy">
            A comanda <span className="font-mono font-semibold text-[#012E46]">{comanda.codigo}</span> possui{" "}
            <span className="font-semibold">{pedidos.length} pedido(s)</span> registrado(s). Excluí-la quebraria o histórico financeiro e de pedidos.
          </p>
          <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Pedidos vinculados</p>
            {pedidos.slice(0, MAX_PEDIDOS_NA_LISTA_DO_BLOQUEIO).map((o) => (
              <div key={o.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-dash-navy">{rotuloNumeroPedidoDia(o)}</span>
                <span className="text-[var(--pp-text-muted)]">{rotuloMesa(o.table)} · {o.createdAt}</span>
                <span className={`rounded-full px-2 py-0.5 font-semibold ${o.paymentStatus === "paid" ? "bg-[#5E8C31]/15 text-[#3F6021]" : "bg-[#012E46]/15 text-[#012E46]"}`}>{o.paymentStatus === "paid" ? "Pago" : "Em aberto"}</span>
              </div>
            ))}
            {pedidos.length > MAX_PEDIDOS_NA_LISTA_DO_BLOQUEIO && (
              <p className="text-center text-xs text-[var(--pp-text-muted)]">+ {pedidos.length - MAX_PEDIDOS_NA_LISTA_DO_BLOQUEIO} pedido(s)</p>
            )}
          </div>
          <div
            className="rounded-xl border border-[#012E46]/20 bg-[#012E46]/[0.05] px-4 py-3"
          >
            <p className="text-xs font-semibold text-[#012E46]">Recomendação</p>
            <p className="mt-0.5 text-xs text-dash-navy">Inative a comanda para que ela não aceite novos pedidos, mantendo o histórico intacto. Você pode reativá-la a qualquer momento.</p>
          </div>
        </div>
        <div className="flex gap-2 border-t border-[var(--pp-border)] px-6 py-4">
          <button onClick={aoCancelar} className={`flex-1 ${CLASSE_BOTAO_CANCELAR}`}>Cancelar</button>
          {aoAlternarAtiva && !inativa && (
            <button onClick={() => aoAlternarAtiva(false)} className="flex-[1.5] rounded-xl bg-[#012E46] py-3 inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-white transition hover:opacity-90"><Pause size={16} aria-hidden="true" /> Inativar comanda</button>
          )}
          {aoAlternarAtiva && inativa && (
            <button onClick={() => aoAlternarAtiva(true)} className="flex-[1.5] rounded-xl bg-[#5E8C31] py-3 text-sm font-semibold text-white transition hover:opacity-90">▶ Reativar comanda</button>
          )}
        </div>
      </div>
    </div>
  );
}

// Filtra as comandas pelo texto: só dígitos procuram o NÚMERO da comanda
// ("2", "02" e "0002" são a mesma), qualquer outro texto procura no código.
function filtrarComandas(comandasRegistradas, busca) {
  const termo = busca.trim().toLowerCase();
  if (!termo) return comandasRegistradas;
  if (/^\d+$/.test(termo)) {
    const numero = numeroDaComanda(termo);
    return numero == null ? [] : comandasRegistradas.filter((c) => numeroDaComanda(c.codigo) === numero);
  }
  return comandasRegistradas.filter((c) => c.codigo.toLowerCase().includes(termo));
}

// QR de miniatura das comandas filtradas: gera os que faltam, no máximo
// MAX_QR_GERADOS_POR_VEZ por vez, enquanto a tela está aberta.
function useQrDasComandas(filtradas) {
  const [qrCache, setQrCache] = useState({});
  useEffect(() => {
    let descartado = false;
    const faltam = filtradas.filter((c) => !qrCache[c.codigo]).slice(0, MAX_QR_GERADOS_POR_VEZ);
    if (!faltam.length) return;
    (async () => {
      const novos = {};
      for (const c of faltam) {
        if (descartado) break;
        novos[c.codigo] = await gerarQR(c.codigo);
      }
      if (!descartado) setQrCache((anterior) => ({ ...anterior, ...novos }));
    })();
    return () => { descartado = true; };
  }, [filtradas]);
  return qrCache;
}

function PainelVisualizar({ comandasRegistradas, orders, empresa, prefixoLoja, onExcluir, onRenomear, onToggle }) {
  const [busca, setBusca] = useState("");
  const [selecionadas, setSelecionadas] = useState(new Set());
  const [editando, setEditando] = useState(null);
  const [confirmarExclusao, setConfirmarExclusao] = useState(null);
  const [bloqueioDeExclusao, setBloqueioDeExclusao] = useState(null);
  const [gerando, setGerando] = useState(() => false);
  const [nomeEmpresa] = useState(empresa);
  const [chamada] = useState("Escaneie e faça seu pedido");

  const pedidosDaComanda = (codigo) => (orders || []).filter((o) => o.command === codigo);
  const filtradas = useMemo(() => filtrarComandas(comandasRegistradas, busca), [comandasRegistradas, busca]);

  const qrCache = useQrDasComandas(filtradas);

  function alternarSelecao(codigo) {
    setSelecionadas((atual) => {
      const nova = new Set(atual);
      if (nova.has(codigo)) nova.delete(codigo);
      else nova.add(codigo);
      return nova;
    });
  }

  function alternarTodas() {
    setSelecionadas((atual) => (atual.size === filtradas.length ? new Set() : new Set(filtradas.map((c) => c.codigo))));
  }

  const opcoesDeReimpressao = { nomeEmpresa, logoUrl: "", chamada, colunas: 3 };

  async function reimprimirSelecionadas() {
    const alvo = selecionadas.size > 0 ? filtradas.filter((c) => selecionadas.has(c.codigo)) : filtradas;
    if (alvo.length === 0) return;
    const lista = [];
    setGerando(true);
    for (const c of alvo) {
      const qrUrl = qrCache[c.codigo] || await gerarQR(c.codigo);
      lista.push({ codigo: c.codigo, qrUrl });
    }
    setGerando(false);
    imprimirComandas(lista, opcoesDeReimpressao);
  }

  async function reimprimirUma(codigo) {
    const qrUrl = qrCache[codigo] || await gerarQR(codigo);
    imprimirComandas([{ codigo, qrUrl }], opcoesDeReimpressao);
  }

  const totalSelecionadas = selecionadas.size;
  const todasMarcadas = selecionadas.size === filtradas.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--pp-border)] bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-lg font-semibold text-dash-navy">Comandas registradas</h3>
          <p className="mt-0.5 text-sm text-[var(--pp-text-muted)]">
            {comandasRegistradas.length} comanda(s) gerada(s) nesta empresa.
            {totalSelecionadas > 0 && <span className="ml-2 font-semibold text-[#012E46]">{totalSelecionadas} selecionada(s)</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {totalSelecionadas > 0 && (
            <button onClick={() => setSelecionadas(new Set())} className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)]"><X size={14} aria-hidden="true" /> Limpar seleção</button>
          )}
          <button onClick={reimprimirSelecionadas} disabled={gerando || filtradas.length === 0} className="btn-petroleo inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-50 [&>svg]:h-4 [&>svg]:w-4">
            <IconImpressora /> {gerando ? "Gerando…" : `${totalSelecionadas > 0 ? `Reimprimir ${totalSelecionadas}` : "Reimprimir todas"}`}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--pp-border)] bg-white p-5">
        <label className="mb-4 flex items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2.5">
          <span className="text-[var(--pp-text-muted)] [&>svg]:h-4 [&>svg]:w-4"><IconBusca /></span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar comanda pelo código…" className="w-full bg-transparent text-sm text-dash-navy outline-none placeholder:text-[var(--pp-text-muted)]" />
        </label>

        {filtradas.length === 0 && (
          <div className="py-12 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--pp-bg)] text-[var(--pp-text-muted)] [&>svg]:h-6 [&>svg]:w-6"><IconComanda /></span>
            <p className="mt-3 text-sm text-[var(--pp-text-muted)]">
              {comandasRegistradas.length === 0 ? "Nenhuma comanda registrada. Gere as primeiras na aba Gerar comandas." : "Nenhuma comanda encontrada para esta busca."}
            </p>
          </div>
        )}

        {filtradas.length > 0 && (
          <>
            <div className="mb-3 flex items-center gap-3 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-4 py-2.5">
              <input aria-label="Selecionar todas as comandas" type="checkbox" checked={todasMarcadas && filtradas.length > 0} onChange={alternarTodas} className="h-4 w-4 accent-[#F38525]" />
              <span className="text-xs font-semibold text-[var(--pp-text-muted)]">{todasMarcadas ? "Desmarcar todas" : `Selecionar todas (${filtradas.length})`}</span>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtradas.map((c) => (
                <CartaoDaComandaRegistrada
                  key={c.codigo}
                  comanda={c}
                  selecionada={selecionadas.has(c.codigo)}
                  qr={qrCache[c.codigo]}
                  pedidos={pedidosDaComanda(c.codigo)}
                  aoAlternarSelecao={() => alternarSelecao(c.codigo)}
                  aoReimprimir={() => reimprimirUma(c.codigo)}
                  aoEditar={() => setEditando(c)}
                  aoAlternarAtiva={onToggle ? () => onToggle(c.codigo, c.ativo === false) : null}
                  aoExcluir={onExcluir ? () => setConfirmarExclusao(c) : null}
                  aoVerBloqueio={() => setBloqueioDeExclusao(c)}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {editando && (
        <ModalEditarComanda
          comanda={editando}
          prefixoLoja={prefixoLoja}
          comandasRegistradas={comandasRegistradas}
          onSalvar={async (novoCodigo) => {
            if (onRenomear) await onRenomear(editando.codigo, novoCodigo);
            setEditando(null);
          }}
          onFechar={() => setEditando(null)}
        />
      )}

      {confirmarExclusao && (
        <ModalConfirmarExclusao
          comanda={confirmarExclusao}
          aoCancelar={() => setConfirmarExclusao(null)}
          aoConfirmar={async () => {
            await onExcluir?.(confirmarExclusao.codigo);
            setConfirmarExclusao(null);
          }}
        />
      )}

      {bloqueioDeExclusao && (
        <ModalComandaComHistorico
          comanda={bloqueioDeExclusao}
          pedidos={pedidosDaComanda(bloqueioDeExclusao.codigo)}
          aoCancelar={() => setBloqueioDeExclusao(null)}
          aoAlternarAtiva={onToggle ? async (ativar) => {
            await onToggle?.(bloqueioDeExclusao.codigo, ativar);
            setBloqueioDeExclusao(null);
          } : null}
        />
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
//  Modal: editar o código de uma comanda
// ═══════════════════════════════════════════════════════════
const CLASSE_CAMPO_CODIGO =
  "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3.5 py-2.5 font-mono text-lg font-semibold tracking-widest text-[var(--pp-text)] outline-none transition focus:border-[#012E46]";

export function ModalEditarComanda({ comanda, prefixoLoja, comandasRegistradas = [], onSalvar, onFechar }) {
  const [codigo, setCodigo] = useState(comanda.codigo);
  const [qr, setQr] = useState("");

  // "HAM-2", "HAM-0002" e "HAM-000002" são o mesmo número: grava-se sempre o código padrão.
  const codigoNovo = extrairCodigoComanda(codigo, prefixoLoja);
  const valido = chaveComanda(codigoNovo) !== "";
  const alterado = valido && codigoNovo !== comanda.codigo;
  // Outra comanda já tem esse número: avisa antes de salvar (o App também recusa).
  const duplicada = valido && comandasRegistradas.find((c) => c.codigo !== comanda.codigo && chaveComanda(c.codigo) === chaveComanda(codigoNovo));

  useEffect(() => { if (codigoNovo) gerarQR(codigoNovo).then(setQr); }, [codigoNovo]);

  return (
    <div className={CLASSE_FUNDO_MODAL} onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="flex w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white">
        <div className="flex items-center justify-between border-b border-[var(--pp-border)] px-6 py-4">
          <h2 className="text-lg font-semibold text-dash-navy">Editar comanda</h2>
          <button onClick={onFechar} aria-label="Fechar" className="rounded-lg border border-[var(--pp-border)] bg-white px-3 py-1.5 text-sm font-semibold text-dash-navy hover:bg-[var(--pp-bg)]"><X size={16} aria-hidden="true" /></button>
        </div>
        <div className="space-y-4 px-6 py-5">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Código atual</p>
            <p className="font-mono text-base font-semibold text-[var(--pp-text-muted)]">{comanda.codigo}</p>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Novo código *</p>
            <input aria-label="Novo código" value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder={`Número (1 a ${MAX_NUMERO_COMANDA}) ou ${prefixoLoja}-000001`} className={CLASSE_CAMPO_CODIGO} />
            {!valido && codigo.trim() && <p className="mt-1 text-xs text-[#012E46]">Use o número da comanda (de 1 a {MAX_NUMERO_COMANDA}) ou {prefixoLoja}-NÚMERO, ex.: {prefixoLoja}-000001. Zeros à esquerda não contam.</p>}
            {duplicada && <p className="mt-1 text-xs font-semibold text-[var(--pp-danger)]" role="alert">Já existe a comanda {duplicada.codigo} com este número. Escolha outro.</p>}
          </div>
          {qr && valido && (
            <div className="flex items-center gap-4 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3">
              <img src={qr} alt={codigo} className="h-20 w-20 shrink-0 rounded-lg border border-[var(--pp-border)] bg-white p-1" />
              <div>
                <p className="text-xs text-[var(--pp-text-muted)]">Novo QR Code</p>
                <p className="font-mono text-sm font-semibold text-dash-navy">{codigoNovo}</p>
              </div>
            </div>
          )}
        </div>
        <div className="flex gap-3 border-t border-[var(--pp-border)] px-6 py-4">
          <button onClick={onFechar} className={`flex-1 ${CLASSE_BOTAO_CANCELAR}`}>Cancelar</button>
          <button onClick={() => onSalvar(codigoNovo)} disabled={!valido || !alterado || !!duplicada} className="btn-petroleo flex-[2] rounded-xl py-3 text-sm font-semibold disabled:opacity-50">Salvar novo código</button>
        </div>
      </div>
    </div>
  );
}
