// Janela do cupom não fiscal: prévia da bobina de 80 mm e botões para imprimir
// (80 mm ou A4) ou enviar o resumo por WhatsApp.
import { MessageCircle, Printer } from "lucide-react";
import { PrimeButton } from "../../components/Prime.jsx";
import { useState } from "react";
import PainelDetalhe from "../../components/ModalCentral.jsx";
import { confirmar } from "../../lib/confirmar.js";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { pedidoSeguro } from "../../lib/impressaoSegura.js";
import { rotuloComanda, rotuloMesa, rotuloNumeroPedidoDia } from "../../lib/numeroPedido.js";
import { ajustePedido, taxaPedido } from "../../lib/relatorios/analiseVendas.js";
import { abrirImpressaoTermica, orderTotal, totalComTaxa } from "../pedidoUtil";
import { corpoTermicoDoCupom, dataDoCupom, htmlDoCupomA4, textoDoCupomParaWhatsApp } from "./cupomImpressao.js";

const FORMATOS = [["80mm", "Cupom 80mm"], ["a4", "Folha A4"]];
const agora = () => new Date().toLocaleString("pt-BR");

function escreverNaJanela(janela, html) {
  janela.document.write(html);
  janela.document.close();
}

function SeletorDeFormato({ formato, aoEscolher }) {
  return (
    <div role="group" aria-label="Formato da impressão" className="flex shrink-0 gap-1 rounded-xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.035)] p-1">
      {FORMATOS.map(([id, rotulo]) => (
        <button key={id} type="button" aria-pressed={formato === id} onClick={() => aoEscolher(id)}
          className={`h-9 flex-1 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition ${formato === id ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)] hover:bg-white"}`}>{rotulo}</button>
      ))}
    </div>
  );
}

// Linha "rótulo ........ valor" da prévia.
function LinhaDaPrevia({ rotulo, valor, className = "text-xs" }) {
  return <div className={`flex justify-between ${className}`}><span>{rotulo}</span><span>{valor}</span></div>;
}

const TRACEJADO = <div className="my-2 border-t border-dashed border-slate-400" />;

function PreviaDaBobina({ pedido, empresa, dataStr, valores }) {
  const { subtotal, taxa, ajuste, total, rotuloAjuste } = valores;
  const detalhe = "pl-2 text-xs text-slate-500";
  return (
    <div className="pp-cupom mx-auto w-full max-w-[22rem] rounded-xl border border-[var(--pp-border)] bg-white px-6 py-5 text-slate-900 shadow-[0_1px_3px_rgba(1,46,70,0.08)]" style={{ fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif", fontVariantNumeric: "tabular-nums", fontSize: 12 }}>
      <p className="text-center text-base font-semibold">{empresa}</p>
      <p className="text-center text-xs">CUPOM NÃO FISCAL</p>
      <p className="text-center text-xs text-slate-500">Documento sem valor fiscal</p>
      {TRACEJADO}
      <p className="text-xs">Cupom: {rotuloNumeroPedidoDia(pedido)}</p>
      <p className="text-xs">Data: {dataStr}</p>
      <p className="text-xs">{[rotuloMesa(pedido.table), rotuloComanda(pedido.command)].filter(Boolean).join(" • ")}</p>
      {pedido.customer && <p className="text-xs">Cliente: {pedido.customer}</p>}
      {TRACEJADO}
      {pedido.items.map((it, i) => (
        <div key={i} className="mb-1">
          <LinhaDaPrevia rotulo={`${it.quantity}x ${it.name}`} valor={formatCurrency(it.price * it.quantity)} />
          {it.removedIngredients?.length > 0 && <p className={detalhe}>Sem: {it.removedIngredients.join(", ")}</p>}
          {it.extraIngredients?.length > 0 && <p className={detalhe}>Extra: {it.extraIngredients.join(", ")}</p>}
          {it.observation && <p className={detalhe}>Obs: {it.observation}</p>}
        </div>
      ))}
      {TRACEJADO}
      <LinhaDaPrevia rotulo="Subtotal" valor={formatCurrency(subtotal)} />
      <LinhaDaPrevia rotulo="Taxa de serviço" valor={formatCurrency(taxa)} />
      {ajuste !== 0 && <LinhaDaPrevia rotulo={rotuloAjuste} valor={formatCurrency(ajuste)} />}
      <div className="mt-1 flex justify-between text-sm font-semibold"><span>TOTAL</span><span>{formatCurrency(total)}</span></div>
      {TRACEJADO}
      <p className="text-center text-xs">Obrigado pela preferência!</p>
    </div>
  );
}

export function CupomNaoFiscalModal({ pedido, lojaInfo, onFechar, onAcao = () => {} }) {
  const [formato, setFormato] = useState("80mm"); // "80mm" | "a4"
  const empresa = lojaInfo?.nome || "Restaurante";
  const ajuste = ajustePedido(pedido);
  const valores = {
    subtotal: orderTotal(pedido),
    taxa: taxaPedido(pedido),
    ajuste,
    total: totalComTaxa(pedido),
    rotuloAjuste: ajuste < 0 ? "Desconto" : "Acréscimo",
  };
  const dataStr = dataDoCupom(pedido);

  async function enviarWhatsApp() {
    const fone = await confirmar({ titulo: "Enviar por WhatsApp", mensagem: "Informe o telefone do cliente, com DDD.", confirmar: "Enviar", perigo: false, campo: { rotulo: "Telefone (ex.: 11999998888)", tipo: "tel", obrigatorio: true } });
    if (!fone) return;
    const numero = fone.replace(/\D/g, "");
    window.open(`https://wa.me/55${numero}?text=${encodeURIComponent(textoDoCupomParaWhatsApp(pedido, empresa))}`, "_blank");
    onAcao("whatsapp");
  }

  function imprimirBobina() {
    const seguro = pedidoSeguro(pedido);
    abrirImpressaoTermica(`Cupom · ${rotuloNumeroPedidoDia(seguro)}`, corpoTermicoDoCupom(seguro, empresa, dataStr, agora()));
  }

  function imprimirA4() {
    const seguro = pedidoSeguro(pedido);
    const html = htmlDoCupomA4(seguro, empresa, dataStr, agora());
    const janela = window.open("", "_blank", "width=820,height=900");
    if (!janela) return;
    escreverNaJanela(janela, html);
  }

  function imprimirCupom() {
    if (formato === "a4") imprimirA4(); else imprimirBobina();
    onAcao("imprimir");
  }

  const rodape = (
    <div className="space-y-3">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] text-[var(--pp-text-muted)]">{formato === "80mm" ? "Impressora térmica de bobina (não fiscal)." : "Impressora comum (A4), layout comercial."}</p>
        <SeletorDeFormato formato={formato} aoEscolher={setFormato} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <PrimeButton onClick={imprimirCupom}><Printer className="h-4 w-4" aria-hidden="true" />Imprimir {formato === "a4" ? "em A4" : "cupom 80mm"}</PrimeButton>
        <PrimeButton onClick={enviarWhatsApp} variante="ghost"><MessageCircle className="h-4 w-4" aria-hidden="true" />Enviar pelo WhatsApp</PrimeButton>
      </div>
    </div>
  );

  return (
    <PainelDetalhe tamanho="md" ariaLabel="Cupom não fiscal" titulo="Cupom não fiscal" subtitulo={`${rotuloNumeroPedidoDia(pedido)} · ${empresa}`} onFechar={onFechar} rodape={rodape}>
      <PreviaDaBobina pedido={pedido} empresa={empresa} dataStr={dataStr} valores={valores} />
    </PainelDetalhe>
  );
}
