import { Camera, Check, Circle, Copy, ExternalLink, Lock, MapPin, Monitor, Pencil, Plus, Printer, QrCode, Shuffle, Smartphone, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";
import { estiloFonteImpressao } from "../lib/fonteImpressao.js";
import LojaCadastroModal from "../components/admin/loja/LojaCadastroModal";
import { IconCardapio } from "../components/PrimeIcons";
import { FilterChip, PageHeader, PrimeButton, BotaoIcone } from "../components/Prime";
import { CARTAO_ADMIN } from "../lib/estilosAdmin.js";
import { avaliarFuncionamentoLoja, gradeDoCanal, normalizarFuncionamento } from "../lib/horarioFuncionamentoService";
import { numeroWhatsAppValido } from "../lib/whatsappPedido";
import { fmtMoedaDigitando, normalizaMoedaReais } from "./moedaDigitada.js";
import { externalOrderingEnabled, qrMesaEnabled } from "./modoDeUsoEmpresa.js";

// ════════════════════════════════════════════════════════════
//  Cardápio externo (tela admin) — link + QR + ativar modo
// ════════════════════════════════════════════════════════════

const ABAS = [
  ["link", "Link público"], ["qrmesa", "QR por mesa"], ["pedido", "Pedido externo"],
  ["pagamento", "Pagamento"], ["entrega", "Entrega"], ["horarios", "Horários"],
];
const DIAS_DA_SEMANA = [["seg", "Segunda"], ["ter", "Terça"], ["qua", "Quarta"], ["qui", "Quinta"], ["sex", "Sexta"], ["sab", "Sábado"], ["dom", "Domingo"]];
const TEMPOS_SUGERIDOS = ["20", "30", "40", "45", "60", "30-45", "45-60"];
const FORMAS_PERMITIDAS = [["pagPix", "PIX"], ["pagCartao", "Cartão"], ["pagDinheiro", "Dinheiro"]];

// Configuração inicial (migration 033 — config_externo).
const CONFIG_PADRAO = {
  aceitaPedidoExterno: true, consumoLocal: true, entrega: false, retirada: true, pedidoMinimo: "",
  pedidoViaWhatsapp: false, whatsappNumero: "", whatsappMensagem: "Olá! Fiz um pedido pelo cardápio digital.",
  pagOnline: false, pagEntrega: true, pagRetirada: true, pagPix: true, pagCartao: true, pagDinheiro: true,
  taxaEntrega: "", tempoEntregaMin: "", areaAtendimento: "", areasAtendimento: [], obsEntrega: "",
  enderecoLoja: "", telefoneLoja: "", // aparecem no cardápio do cliente (migration 285)
  horarios: { seg: "", ter: "", qua: "", qui: "", sex: "", sab: "", dom: "" }, bloquearForaHorario: false,
};

const CLASSE_CAMPO = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-4 py-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)] placeholder:text-[var(--pp-text-muted)]";
const CLASSE_ROTULO = "mb-1.5 block text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]";
const CLASSE_PAINEL_ABA = "rounded-xl border border-[var(--pp-border)] bg-white p-5 space-y-3";
const CLASSE_AVISO_LARANJA = "mt-4 rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] px-3 py-2 text-xs font-semibold text-[#012E46]";

// Áreas de atendimento: lista nova, ou a string antiga separada por vírgulas.
function areasDaConfig(externo) {
  if (Array.isArray(externo.areasAtendimento)) return externo.areasAtendimento;
  if (!externo.areaAtendimento) return [];
  return String(externo.areaAtendimento).split(",").map((s) => s.trim()).filter(Boolean);
}

function configDaLoja(lojaInfo) {
  const externo = lojaInfo?.configExterno || {};
  return {
    ...CONFIG_PADRAO,
    ...externo,
    pedidoMinimo: normalizaMoedaReais(externo.pedidoMinimo),
    taxaEntrega: normalizaMoedaReais(externo.taxaEntrega),
    areasAtendimento: areasDaConfig(externo),
    horarios: { ...CONFIG_PADRAO.horarios, ...(externo.horarios || {}) },
  };
}

const OPCOES_QR = { width: 520, margin: 1, color: { dark: "#0f172a", light: "#ffffff" } };

async function gerarQr(texto) {
  const QRCode = (await import("qrcode")).default;
  return QRCode.toDataURL(texto, OPCOES_QR);
}

function Toggle({ on, onClick, label, hint }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} onClick={onClick} className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-3 text-left transition hover:bg-[rgba(1,46,70,0.03)]">
      <span><span className="text-sm font-semibold text-[var(--pp-text)]">{label}</span>{hint && <span className="block text-xs text-[var(--pp-text-muted)]">{hint}</span>}</span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-[#5E8C31]" : "bg-[var(--pp-border)]"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} /></span>
    </button>
  );
}

// Abre a janela de impressão com um cartão de QR por mesa selecionada.
function imprimirQrDasMesas({ mesas, qrPorMesa, nomeLoja }) {
  if (mesas.length === 0) return;
  const janela = window.open("", "_blank", "width=820,height=900");
  if (!janela) return;
  const cartoes = mesas.map((n) => `
      <div class="card">
        <p class="t">${(nomeLoja || "").toUpperCase()}</p>
        <p class="m">Mesa Nº ${String(n).padStart(2, "0")}</p>
        <div class="qr"><img src="${qrPorMesa[n] || ""}" /></div>
        <p class="h">📷 Aponte a câmera e faça seu pedido</p>
        <p class="s">Peça e acompanhe pelo seu celular</p>
      </div>`).join("");
  janela.document.write(`<!doctype html><html><head><meta charset="utf-8">${estiloFonteImpressao()}<title>QR das mesas — ${nomeLoja || ""}</title>
      <style>*{box-sizing:border-box;font-family: 'Inter', 'Segoe UI', Arial, sans-serif}body{margin:0;padding:16px;color:#0f172a}
      .grid{display:flex;flex-wrap:wrap;gap:14px;justify-content:center}
      .card{width:300px;border:2px solid #e2e8f0;border-radius:22px;padding:20px;text-align:center;page-break-inside:avoid}
      .t{font-size:12px;font-weight:800;color:#475569;letter-spacing:.1em}.m{font-size:26px;font-weight:900;margin:4px 0 2px}
      .qr{width:230px;height:230px;margin:12px auto}.qr img{width:100%}.h{margin-top:6px;font-size:12px;font-weight:800}.s{margin-top:2px;font-size:10px;color:#94a3b8}</style>
      </head><body><div class="grid">${cartoes}</div>
      <script>window.onload=function(){setTimeout(function(){window.print()},400)}</script></body></html>`);
  janela.document.close();
}

// ── Abas ────────────────────────────────────────────────────

function AbaLinkPublico({ ativo, link, qr, copiado, aoCopiar }) {
  const classeLink = ativo
    ? "bg-white text-[#3F6420]"
    : "cursor-not-allowed select-none bg-[rgba(1,46,70,0.04)] text-[var(--pp-text-muted)] opacity-60";
  let areaQr;
  if (!ativo) {
    areaQr = (
      <div className="flex h-44 w-44 flex-col items-center justify-center gap-2 text-[var(--pp-text-muted)]">
        <Lock className="h-8 w-8" aria-hidden="true" />
        <span className="px-3 text-center text-xs font-semibold">QR indisponível no modo Interno</span>
      </div>
    );
  } else if (qr) {
    areaQr = <img src={qr} alt="QR do cardápio" className="h-44 w-44" />;
  } else {
    areaQr = <div className="flex h-44 w-44 items-center justify-center text-xs text-[var(--pp-text-muted)]">gerando QR…</div>;
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_auto]">
      <div className={CARTAO_ADMIN}>
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Link geral (divulgação)</p>
        <input aria-label="Link geral do cardápio"
          readOnly
          disabled={!ativo}
          value={ativo ? link : "Disponível apenas nos modos Externo ou Ambos"}
          onClick={ativo ? (e) => e.target.select() : undefined}
          className={`mt-2 w-full rounded-xl border border-[var(--pp-border)] px-4 py-3 font-mono text-xs outline-none ${classeLink}`}
        />
        <div className="mt-2 flex gap-2">
          <PrimeButton onClick={aoCopiar} disabled={!ativo} variante="ghost">{copiado ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}{copiado ? "Copiado" : "Copiar link"}</PrimeButton>
          <a href={link} target="_blank" rel="noreferrer" aria-disabled={!ativo || undefined} tabIndex={ativo ? undefined : -1}
            className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#012E46] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46] ${ativo ? "" : "pointer-events-none opacity-40"}`}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />Abrir cardápio</a>
        </div>
        <p className="mt-3 text-xs text-[var(--pp-text-muted)]">Por mesa: acrescente <code className="rounded bg-[rgba(1,46,70,0.08)] px-1 text-[#012E46]">&amp;mesa=NN&amp;c=COMANDA</code> ao link (ex.: pedido já vinculado à comanda da mesa).</p>
      </div>
      <div className={`flex flex-col items-center justify-center rounded-xl border border-[var(--pp-border)] p-5 ${ativo ? "bg-white" : "bg-[rgba(1,46,70,0.03)]"}`}>
        {areaQr}
        <p className="mt-2 text-xs font-semibold text-[var(--pp-text-muted)]">{ativo ? "Aponte a câmera no cardápio" : "Ative Externo ou Ambos para gerar"}</p>
      </div>
    </div>
  );
}

function AbaQrPorMesa({ podeMesa, mesasAtivas, selecionadas, disponiveis, valorSelect, qrPorMesa, aoAdicionar, aoAdicionarTodas, aoRemover, aoImprimir }) {
  let conteudo;
  if (!podeMesa) {
    conteudo = (
      <p className={CLASSE_AVISO_LARANJA}>
        <TriangleAlert className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />O QR Code por mesa está disponível nos modos Interno ou Ambos.
      </p>
    );
  } else if (mesasAtivas.length === 0) {
    conteudo = (
      <p className={CLASSE_AVISO_LARANJA}>
        Nenhuma mesa cadastrada. Cadastre em <b className="text-[var(--pp-text)]">Cadastros → Mesas</b> para gerar os QRs.
      </p>
    );
  } else {
    conteudo = (
      <>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex-1">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Adicionar mesa</span>
            <select
              value={valorSelect}
              onChange={(e) => aoAdicionar(e.target.value)}
              disabled={disponiveis.length === 0}
              className="w-full rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)] disabled:opacity-50"
            >
              <option value="">{disponiveis.length === 0 ? "Todas as mesas já selecionadas" : "Selecione uma mesa…"}</option>
              {disponiveis.map((m) => <option key={m.numero} value={m.numero}>Mesa {String(m.numero).padStart(2, "0")}{m.nome ? ` — ${m.nome}` : ""}</option>)}
            </select>
          </label>
          <div className="flex gap-2">
            <PrimeButton onClick={aoAdicionarTodas} disabled={disponiveis.length === 0} variante="ghost"><Plus className="h-4 w-4" aria-hidden="true" />Adicionar todas</PrimeButton>
            <PrimeButton onClick={aoImprimir} disabled={selecionadas.length === 0}><Printer className="h-4 w-4" aria-hidden="true" />Imprimir todas ({selecionadas.length})</PrimeButton>
          </div>
        </div>

        {selecionadas.length === 0 ? (
          <p className="mt-4 text-xs text-[var(--pp-text-muted)]">Nenhuma mesa selecionada ainda.</p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {selecionadas.map((n) => (
              <div key={n} className="flex flex-col items-center rounded-xl border border-[var(--pp-border)] bg-white p-4">
                <div className="flex w-full items-center justify-between">
                  <span className="text-sm font-semibold text-[var(--pp-text)]">Mesa Nº {String(n).padStart(2, "0")}</span>
                  <BotaoIcone perigo onClick={() => aoRemover(n)} title="Remover" aria-label={`Remover mesa ${n}`}><X className="h-4 w-4" aria-hidden="true" /></BotaoIcone>
                </div>
                {qrPorMesa[n]
                  ? <img src={qrPorMesa[n]} alt={`QR mesa ${n}`} className="mt-2 h-36 w-36" />
                  : <div className="mt-2 flex h-36 w-36 items-center justify-center text-xs text-[var(--pp-text-muted)]">gerando…</div>}
                <p className="mt-1 text-xs font-semibold text-[var(--pp-text-muted)]"><Camera className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />Aponte a câmera</p>
              </div>
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <div className={CARTAO_ADMIN}>
      <h3 className="text-base font-semibold text-[var(--pp-text)]"><QrCode className="mr-1 inline h-4 w-4 align-[-2px]" aria-hidden="true" />QR Code das mesas (colar na mesa)</h3>
      <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Selecione as mesas cadastradas para gerar um QR por mesa. O cliente aponta a câmera, abre o cardápio já na mesa e pede pelo celular.</p>
      {conteudo}
    </div>
  );
}

function CampoReais({ id, valor, aoMudar }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-[var(--pp-text-muted)]">R$</span>
      <input id={id} inputMode="numeric" value={valor} onChange={(e) => aoMudar(fmtMoedaDigitando(e.target.value))} placeholder="0,00" className={`${CLASSE_CAMPO} pl-11`} />
    </div>
  );
}

function AbaPedidoExterno({ cfg, alterar, rodape }) {
  const inverter = (campo) => () => alterar(campo, !cfg[campo]);
  return (
    <div className={CLASSE_PAINEL_ABA}>
      <h3 className="text-base font-semibold text-[var(--pp-text)]">Pedido externo</h3>
      <Toggle on={cfg.aceitaPedidoExterno} onClick={inverter("aceitaPedidoExterno")} label="Aceitar pedido externo" hint="Cliente pode pedir pelo link/QR de divulgação" />
      <Toggle on={cfg.consumoLocal} onClick={inverter("consumoLocal")} label="Aceita consumo no local" hint="Pedido para consumir no estabelecimento" />
      <Toggle on={cfg.retirada} onClick={inverter("retirada")} label="Aceita retirada" hint="Cliente retira no balcão" />
      <Toggle on={cfg.entrega} onClick={inverter("entrega")} label="Aceita entrega" hint="Delivery na área de atendimento" />
      <div>
        <label htmlFor="cardapio-externo-pedido-minimo" className={CLASSE_ROTULO}>Pedido mínimo (R$)</label>
        <CampoReais id="cardapio-externo-pedido-minimo" valor={cfg.pedidoMinimo} aoMudar={(v) => alterar("pedidoMinimo", v)} />
      </div>
      {rodape}
    </div>
  );
}

function AbaPagamento({ cfg, alterar, rodape }) {
  const inverter = (campo) => () => alterar(campo, !cfg[campo]);
  return (
    <div className={CLASSE_PAINEL_ABA}>
      <h3 className="text-base font-semibold text-[var(--pp-text)]">Pagamento</h3>
      <Toggle on={cfg.pagOnline} onClick={inverter("pagOnline")} label="Aceita pagamento online" hint="Cobrança no momento do pedido" />
      <Toggle on={cfg.pagEntrega} onClick={inverter("pagEntrega")} label="Pagamento na entrega" />
      <Toggle on={cfg.pagRetirada} onClick={inverter("pagRetirada")} label="Pagamento na retirada" />
      <div>
        <label className={CLASSE_ROTULO}>Formas permitidas</label>
        <div className="flex flex-wrap gap-2">
          {FORMAS_PERMITIDAS.map(([campo, texto]) => (
            <button
              key={campo}
              type="button"
              aria-pressed={!!cfg[campo]}
              onClick={inverter(campo)}
              className={`min-h-11 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${cfg[campo] ? "border-[rgba(1,46,70,0.3)] bg-[rgba(1,46,70,0.08)] text-[#012E46]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]"}`}
            >
              {cfg[campo] ? <Check className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" /> : <Circle className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />}{texto}
            </button>
          ))}
        </div>
      </div>
      {rodape}
    </div>
  );
}

function AbaEntrega({ cfg, alterar, novaArea, aoDigitarArea, aoAdicionarArea, aoRemoverArea, rodape }) {
  const areas = cfg.areasAtendimento || [];
  return (
    <div className={CLASSE_PAINEL_ABA}>
      <h3 className="text-base font-semibold text-[var(--pp-text)]">Entrega e retirada</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="cardapio-externo-taxa-de-entrega" className={CLASSE_ROTULO}>Taxa de entrega (R$)</label>
          <CampoReais id="cardapio-externo-taxa-de-entrega" valor={cfg.taxaEntrega} aoMudar={(v) => alterar("taxaEntrega", v)} />
        </div>
        <div>
          <label htmlFor="cardapio-externo-tempo-medio-de-entrega-min" className={CLASSE_ROTULO}>Tempo médio de entrega (min)</label>
          <input id="cardapio-externo-tempo-medio-de-entrega-min" inputMode="numeric" value={cfg.tempoEntregaMin} onChange={(e) => alterar("tempoEntregaMin", e.target.value.replace(/[^\d-]/g, "").slice(0, 7))} placeholder="Ex.: 45 ou 30-45" className={CLASSE_CAMPO} />
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {TEMPOS_SUGERIDOS.map((tempo) => (
              <button
                key={tempo}
                type="button"
                onClick={() => alterar("tempoEntregaMin", tempo)}
                className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${cfg.tempoEntregaMin === tempo ? "border-[rgba(1,46,70,0.3)] bg-[rgba(1,46,70,0.1)] text-[#012E46]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]"}`}
              >
                {tempo} min
              </button>
            ))}
          </div>
        </div>
      </div>
      <div>
        <label htmlFor="cardapio-externo-area-de-atendimento" className={CLASSE_ROTULO}>Área de atendimento</label>
        <div className="flex gap-2">
          <input id="cardapio-externo-area-de-atendimento"
            value={novaArea}
            onChange={(e) => aoDigitarArea(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); aoAdicionarArea(); } }}
            placeholder="Ex.: Centro"
            className={CLASSE_CAMPO}
          />
          <PrimeButton onClick={aoAdicionarArea} disabled={!novaArea.trim()} className="shrink-0"><Plus className="h-4 w-4" aria-hidden="true" />Adicionar</PrimeButton>
        </div>
        {areas.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {areas.map((area, indice) => (
              <span key={indice} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pp-border)] bg-white px-3 py-1 text-xs font-semibold text-[var(--pp-text)]"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{area}
                <button type="button" onClick={() => aoRemoverArea(indice)} aria-label={`Remover área ${area}`} className="pp-controle-livre -mr-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full text-[#C81E4A] transition hover:bg-[rgba(200,30,74,0.08)]"><X className="h-3.5 w-3.5" aria-hidden="true" /></button></span>
            ))}
          </div>
        ) : <p className="mt-1.5 text-xs text-[var(--pp-text-muted)]">Cadastre os bairros/regiões atendidos. Digite e clique em “Adicionar” (ou Enter).</p>}
      </div>
      <div>
        <label htmlFor="cardapio-externo-observacoes-de-entrega" className={CLASSE_ROTULO}>Observações de entrega</label>
        <textarea id="cardapio-externo-observacoes-de-entrega" value={cfg.obsEntrega} onChange={(e) => alterar("obsEntrega", e.target.value)} rows={3} maxLength={500} placeholder="Texto livre — ex.: Não entregamos em condomínios fechados após 22h. Pedido mínimo para bairros distantes." className={`${CLASSE_CAMPO} resize-y`} />
        <p className="mt-1 text-right text-xs text-[var(--pp-text-muted)]">{(cfg.obsEntrega || "").length}/500</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="cardapio-externo-endereco-da-loja" className={CLASSE_ROTULO}>Endereço da loja</label>
          <input id="cardapio-externo-endereco-da-loja" value={cfg.enderecoLoja || ""} onChange={(e) => alterar("enderecoLoja", e.target.value.slice(0, 120))} maxLength={120} placeholder="Ex.: Rua das Flores, 123 — Centro" className={CLASSE_CAMPO} />
        </div>
        <div>
          <label htmlFor="cardapio-externo-telefone-da-loja" className={CLASSE_ROTULO}>Telefone da loja</label>
          <input id="cardapio-externo-telefone-da-loja" inputMode="numeric" value={cfg.telefoneLoja || ""} onChange={(e) => alterar("telefoneLoja", e.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="DDD + número" className={CLASSE_CAMPO} />
        </div>
      </div>
      <p className="text-xs text-[var(--pp-text-muted)]">Endereço, telefone, taxa e tempo de entrega aparecem para o cliente no cardápio. A taxa é só um aviso — ela não é somada ao valor do pedido.</p>
      {rodape}
      <p className="text-xs text-[var(--pp-text-muted)]">Os entregadores são cadastrados em Gestão → Entregadores.</p>
    </div>
  );
}

function textoSituacaoHorario(avaliacao) {
  if (avaliacao.aberto) {
    return `Aberto agora${avaliacao.intervaloAtual ? ` — fecha às ${avaliacao.intervaloAtual.fecha}` : ""}`;
  }
  const proxima = avaliacao.proximaAbertura;
  if (!proxima) return "Sem horário configurado.";
  return `Fechado para novos pedidos. Próxima abertura: ${proxima.emDias === 0 ? "hoje" : proxima.diaRotulo} às ${proxima.hora}`;
}

// Somente leitura: a fonte única é Cadastro da Empresa → Operação.
function AbaHorarios({ lojaInfo, horariosPadrao, aoEditar }) {
  const funcionamento = normalizarFuncionamento(lojaInfo?.funcionamento, horariosPadrao);
  const grade = gradeDoCanal(funcionamento, "externo");
  const avaliacao = avaliarFuncionamentoLoja(funcionamento, "externo", new Date());
  const classeSituacao = avaliacao.aberto
    ? "border-[rgba(94,140,49,0.25)] bg-[rgba(94,140,49,0.1)] text-[#3F6420]"
    : "border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] text-[#012E46]";

  return (
    <div className={CLASSE_PAINEL_ABA}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[var(--pp-text)]">Horário de pedidos externos</h3>
          <p className="text-xs text-[var(--pp-text-muted)]">Somente leitura. Configurado no Cadastro da Empresa → Operação.</p>
        </div>
        <PrimeButton onClick={aoEditar} variante="ghost"><Pencil className="h-4 w-4" aria-hidden="true" />Alterar horários</PrimeButton>
      </div>
      <p className={`rounded-xl border px-3 py-2 text-xs font-semibold ${classeSituacao}`}>{textoSituacaoHorario(avaliacao)}</p>
      <div className="space-y-1.5">
        {DIAS_DA_SEMANA.map(([chave, rotulo]) => {
          const intervalos = grade[chave] || [];
          return (
            <div key={chave} className="flex items-center gap-3 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-sm">
              <span className="w-24 shrink-0 font-semibold text-[var(--pp-text)]">{rotulo}</span>
              {intervalos.length
                ? <span className="text-[var(--pp-text-body)]">{intervalos.map((iv) => `${iv.abre}–${iv.fecha}`).join("  ·  ")}</span>
                : <span className="text-[var(--pp-text-muted)]">Fechado</span>}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-[var(--pp-text-muted)]">Bloqueio de novos pedidos fora do horário: <b className="text-[var(--pp-text-body)]">{funcionamento.bloquearForaHorario ? "ligado" : "desligado"}</b> · Fuso: {funcionamento.timezone}</p>
    </div>
  );
}

function CartaoModoDeUso({ modo, ativo, aoEditar }) {
  const Icone = modo === "externo" ? Smartphone : modo === "ambos" ? Shuffle : Monitor;
  const nome = modo === "externo" ? "Externo" : modo === "ambos" ? "Ambos" : "Interno";
  let descricao = "Uso por tablets e dispositivos dentro do estabelecimento.";
  if (modo === "externo") descricao = "Cardápio digital acessado pelo celular do cliente através de link ou QR Code.";
  else if (modo === "ambos") descricao = "Atendimento interno e pedidos pelo cardápio digital externo.";

  return (
    <div className={CARTAO_ADMIN}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[rgba(1,46,70,0.06)] text-[#012E46]"><Icone className="h-5 w-5" aria-hidden="true" /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Modo de uso</p>
            <p className="text-base font-semibold text-[var(--pp-text)]">{nome}</p>
            <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">{descricao}</p>
            <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Configurado no Cadastro da Empresa.</p>
          </div>
        </div>
        <PrimeButton onClick={aoEditar} variante="ghost" className="max-w-full"><Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />Alterar no Cadastro da Empresa</PrimeButton>
      </div>
      {/* Aviso conforme o modo (derivado do mesmo campo) */}
      {!ativo && (
        <div className="mt-3 rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] px-3 py-2.5">
          <p className="text-xs font-semibold text-[#012E46]"><TriangleAlert className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />Cardápio externo desativado</p>
          <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">O estabelecimento está configurado somente para atendimento interno. Altere para Externo ou Ambos para disponibilizar link e QR Code aos clientes.</p>
        </div>
      )}
      {ativo && (
        <p className="mt-3 rounded-xl border border-[rgba(94,140,49,0.25)] bg-[rgba(94,140,49,0.1)] px-3 py-2 text-xs font-semibold text-[#3F6420]">
          <Check className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />{modo === "ambos" ? "Atendimento interno e externo ativos — o link abaixo abre para o cliente." : "Cardápio externo ativo — clientes acessam pelo link ou QR Code."}
        </p>
      )}
    </div>
  );
}

function RodapeSalvar({ feedback, salvando, aoSalvar }) {
  return (
    <div className="space-y-2 pt-1">
      {feedback && (
        <p
          role={feedback.tipo === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${feedback.tipo === "error" ? "border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}
        >
          {feedback.tipo === "success" ? <Check className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" /> : <TriangleAlert className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />}{feedback.texto}
        </p>
      )}
      <div className="flex justify-end">
        <PrimeButton onClick={aoSalvar} carregando={salvando}>{salvando ? "Salvando…" : feedback?.tipo === "success" ? "Salvo" : "Salvar configurações"}</PrimeButton>
      </div>
    </div>
  );
}

// ── Tela ────────────────────────────────────────────────────

export function CardapioExternoAdmin({ lojaInfo, editarLoja = async () => {}, emitenteFiscalApi = null, salvarConfigExterno = async () => {}, mesas = [] }) {
  const [qr, setQr] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [editarEmpresa, setEditarEmpresa] = useState(false); // abre o cadastro na aba Operação
  const [aba, setAba] = useState("link");
  const [novaArea, setNovaArea] = useState("");
  const [cfg, setCfg] = useState(() => configDaLoja(lojaInfo));
  const [salvandoCfg, setSalvandoCfg] = useState(false);
  const [feedbackCfg, setFeedbackCfg] = useState(null);

  const origem = (typeof window !== "undefined") ? window.location.origin : "";
  const prefixo = lojaInfo?.prefixo || "";
  const link = `${origem}/cardapio?e=${prefixo}`;
  const modo = lojaInfo?.modoUso || "interno";
  const ativo = externalOrderingEnabled(modo); // link público / pedido externo
  const podeMesa = qrMesaEnabled(modo);        // QR por mesa (recurso local)

  // ── QR por mesa (selecionar mesas cadastradas, sem duplicar, gerar em lote) ──
  const mesasAtivas = (mesas || []).filter((m) => m.ativo !== false).sort((a, b) => a.numero - b.numero);
  const [selMesas, setSelMesas] = useState([]); // números selecionados
  const [addNum, setAddNum] = useState("");      // valor do select
  const [qrMap, setQrMap] = useState({});        // numero -> dataURL
  const disponiveis = mesasAtivas.filter((m) => !selMesas.includes(m.numero));

  // `mid` (id persistente da mesa, migration 066) somado ao `mesa=NN` de sempre:
  // o QR novo fica imune a uma futura renumeração, e o QR já impresso (sem `mid`)
  // continua funcionando pelo número.
  const linkDaMesa = (numero) => {
    const mesa = mesasAtivas.find((x) => x.numero === numero);
    return `${origem}/cardapio?e=${prefixo}&mesa=${numero}${mesa?.id != null ? `&mid=${mesa.id}` : ""}`;
  };

  function adicionarMesa(valor) {
    const numero = Number(valor);
    if (!numero || selMesas.includes(numero)) return;
    setSelMesas((atuais) => [...atuais, numero].sort((a, b) => a - b));
    setAddNum("");
  }
  const adicionarTodasAsMesas = () => setSelMesas(mesasAtivas.map((m) => m.numero));
  const removerMesaSelecionada = (numero) => setSelMesas((atuais) => atuais.filter((x) => x !== numero));

  // Gera o QR de cada mesa selecionada (reaproveita os que já existem).
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const novos = {};
        for (const numero of selMesas) {
          novos[numero] = qrMap[numero] || await gerarQr(linkDaMesa(numero));
        }
        if (vivo) setQrMap(novos);
      } catch { /* Falha de geração afeta apenas a imagem QR desta mesa */ }
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selMesas.join(","), prefixo]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const imagem = await gerarQr(link);
        if (vivo) setQr(imagem);
      } catch { /* Falha de geração deixa o QR individual sem imagem */ }
    })();
    return () => { vivo = false; };
  }, [link]);

  function copiarLink() {
    try {
      navigator.clipboard?.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch { /* Clipboard pode estar indisponível por permissão ou contexto */ }
  }

  // ── Configurações do cardápio externo (migration 033 — config_externo) ──
  useEffect(() => { setCfg(configDaLoja(lojaInfo)); /* eslint-disable-next-line */ }, [lojaInfo?.id]);

  const alterarCfg = (campo, valor) => {
    setFeedbackCfg(null);
    setCfg((atual) => ({ ...atual, [campo]: valor }));
  };
  function adicionarArea() {
    const nome = novaArea.trim();
    if (!nome) return;
    setCfg((atual) => ({ ...atual, areasAtendimento: [...(atual.areasAtendimento || []), nome] }));
    setNovaArea("");
  }
  const removerArea = (indice) => setCfg((atual) => ({
    ...atual,
    areasAtendimento: (atual.areasAtendimento || []).filter((_, i) => i !== indice),
  }));

  // Salva sincronizando a string legada areaAtendimento com a lista de áreas.
  async function salvarCfg() {
    if (cfg.pedidoViaWhatsapp && !numeroWhatsAppValido(cfg.whatsappNumero)) {
      setFeedbackCfg({ tipo: "error", texto: "Informe um WhatsApp comercial válido com DDI, DDD e número." });
      return false;
    }
    setSalvandoCfg(true);
    setFeedbackCfg(null);
    try {
      const gravou = await salvarConfigExterno(lojaInfo?.id, { ...cfg, areaAtendimento: (cfg.areasAtendimento || []).join(", ") });
      setFeedbackCfg(gravou === true
        ? { tipo: "success", texto: "Configurações do cardápio externo atualizadas com sucesso." }
        : { tipo: "error", texto: "Não foi possível salvar. Verifique sua permissão e tente novamente." });
      return gravou === true;
    } catch (e) {
      setFeedbackCfg({ tipo: "error", texto: `Não foi possível salvar: ${e?.message || "tente novamente."}` });
      return false;
    } finally {
      setSalvandoCfg(false);
    }
  }

  const rodape = <RodapeSalvar feedback={feedbackCfg} salvando={salvandoCfg} aoSalvar={salvarCfg} />;

  return (
    <main className="space-y-5">
      <PageHeader
        icone={<IconCardapio />}
        titulo="Cardápio Digital Externo"
        descricao={`Cardápio do cliente no celular — visualizar, pedir e acompanhar. Empresa: ${lojaInfo?.nome || "—"}.`}
        indicadores={[{ valor: ativo ? "Ativo" : "Inativo", rotulo: "canal externo", tom: ativo ? "ok" : "alerta" }, { valor: modo === "ambos" ? "Interno e externo" : modo === "externo" ? "Externo" : "Interno", rotulo: "modo de operação" }]}
      />

      {/* Modo de uso — SOMENTE LEITURA. Fonte única: Cadastro da Empresa → Operação.
          Esta tela apenas CONSULTA; a edição acontece no cadastro unificado. */}
      <CartaoModoDeUso modo={modo} ativo={ativo} aoEditar={() => setEditarEmpresa(true)} />

      {editarEmpresa && (
        <LojaCadastroModal
          mode="edit"
          loja={lojaInfo}
          emitenteApi={emitenteFiscalApi}
          initialTab="operacao"
          onSalvarOperacional={(id, dados) => editarLoja(id, dados)}
          onFechar={() => setEditarEmpresa(false)}
        />
      )}

      <div className="flex items-center gap-1.5 overflow-x-auto">
        {ABAS.map(([id, rotulo]) => (
          <FilterChip key={id} selected={aba === id} label={rotulo} onClick={() => setAba(id)} />
        ))}
      </div>

      {aba === "link" && <AbaLinkPublico ativo={ativo} link={link} qr={qr} copiado={copiado} aoCopiar={copiarLink} />}
      {aba === "qrmesa" && (
        <AbaQrPorMesa
          podeMesa={podeMesa}
          mesasAtivas={mesasAtivas}
          selecionadas={selMesas}
          disponiveis={disponiveis}
          valorSelect={addNum}
          qrPorMesa={qrMap}
          aoAdicionar={adicionarMesa}
          aoAdicionarTodas={adicionarTodasAsMesas}
          aoRemover={removerMesaSelecionada}
          aoImprimir={() => imprimirQrDasMesas({ mesas: selMesas, qrPorMesa: qrMap, nomeLoja: lojaInfo?.nome })}
        />
      )}
      {aba === "pedido" && <AbaPedidoExterno cfg={cfg} alterar={alterarCfg} rodape={rodape} />}
      {aba === "pagamento" && <AbaPagamento cfg={cfg} alterar={alterarCfg} rodape={rodape} />}
      {aba === "entrega" && (
        <AbaEntrega
          cfg={cfg}
          alterar={alterarCfg}
          novaArea={novaArea}
          aoDigitarArea={setNovaArea}
          aoAdicionarArea={adicionarArea}
          aoRemoverArea={removerArea}
          rodape={rodape}
        />
      )}
      {aba === "horarios" && <AbaHorarios lojaInfo={lojaInfo} horariosPadrao={cfg.horarios} aoEditar={() => setEditarEmpresa(true)} />}
    </main>
  );
}
