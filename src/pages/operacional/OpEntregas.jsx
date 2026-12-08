import { useEffect, useState } from "react";
import { Bike, CheckCircle2, Clock, MapPin, RefreshCw } from "lucide-react";
import { minhasEntregas, confirmarEntrega, mensagemDeErroEntrega } from "../../lib/entregadoresApi";
import { enderecoEmLinha } from "../../lib/enderecoEntrega";
import { enviarPontoAgora, useEnvioGps } from "./useEnvioGps";

// Aviso do GPS no topo de "Minhas entregas" (migration 306).
const AVISO_GPS = {
  pedindo: ["Ligando o GPS…", "neutro"],
  ativo: ["GPS ligado: a loja e o cliente acompanham sua posição até a entrega.", "ok"],
  negado: ["Localização bloqueada. Libere a localização deste site nas configurações do navegador para a loja acompanhar a entrega.", "erro"],
  indisponivel: ["Este aparelho não tem GPS disponível no navegador.", "erro"],
  sem_banco: ["O acompanhamento por GPS ainda não foi ativado nesta loja.", "neutro"],
  erro: ["Não foi possível enviar a localização agora. Tentando de novo…", "erro"],
};
export function AvisoGps({ status }) {
  const aviso = AVISO_GPS[status?.estado];
  if (!aviso) return null;
  const [texto, tom] = aviso;
  const cor = tom === "ok" ? "bg-[#DFF3E6] text-[#1F7A3D]" : tom === "erro" ? "bg-[#FEF3F2] text-[#B42318]" : "bg-[#F1F4F6] text-[#344054]";
  return (
    <p role="status" data-testid="aviso-gps" className={`flex items-start gap-2 rounded-2xl px-3 py-2 text-xs font-semibold ${cor}`}>
      <MapPin size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{texto}{status.estado === "ativo" && status.precisao != null ? ` Precisão de ${status.precisao} m.` : ""} {status.estado === "ativo" ? "Mantenha esta tela aberta durante a entrega." : ""}</span>
    </p>
  );
}

const moeda = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
const minutosEntre = (a, b) => (a && b ? Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000)) : null);
const totalDoPedido = (p) => (p.itens || []).reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.quantity) || 0), 0) + (Number(p.taxaEntrega) || 0);

export function CardEntrega({ pedido, onConfirmado }) {
  const [codigo, setCodigo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const numero = pedido.numero || String(pedido.id || "").replace(/\D/g, "").slice(-4);
  const entregue = !!pedido.entregueClienteEm;
  const bloqueado = !entregue && pedido.tentativasRestantes <= 0;

  async function confirmar() {
    if (enviando || codigo.length !== 4) return;
    setEnviando(true); setAviso(null);
    try {
      await enviarPontoAgora(); // comprovante: ponto de GPS de onde o código foi digitado (308)
      const r = await confirmarEntrega(pedido.id, codigo);
      if (r.ok) { setAviso({ ok: true, texto: "Entrega confirmada." }); onConfirmado?.(); }
      else if (r.codigo === "codigo_incorreto") setAviso({ ok: false, texto: `Código incorreto. ${r.tentativasRestantes} tentativa(s) restante(s).` });
      else if (r.codigo === "bloqueado") setAviso({ ok: false, texto: "Tentativas esgotadas. Fale com a loja." });
      else setAviso({ ok: false, texto: "Este pedido foi cancelado." });
      setCodigo("");
    } catch (e) { setAviso({ ok: false, texto: mensagemDeErroEntrega(e) }); }
    finally { setEnviando(false); }
  }

  return (
    <article className="rounded-3xl border border-[#E5E7EB] bg-white p-4 shadow-[0_8px_24px_rgba(16,24,40,.06)]" data-testid="card-entrega">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-base font-semibold text-[#182230]">Pedido #{numero}</p>
          <p className="text-xs text-[#667085]">{pedido.cliente || "Cliente"}{pedido.clienteTelefone ? ` · ${pedido.clienteTelefone}` : ""}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${entregue ? "bg-[#DFF3E6] text-[#1F7A3D]" : "bg-[#FCE8D4] text-[#012E46]"}`}>
          {entregue ? `Entregue ${hora(pedido.entregueClienteEm)}` : "Em rota"}
        </span>
      </div>
      {pedido.endereco && (
        <p className="mt-2 flex gap-1.5 text-sm text-[#344054]"><MapPin size={16} className="mt-0.5 shrink-0 text-[#012E46]" aria-hidden="true" />{enderecoEmLinha(pedido.endereco)}</p>
      )}
      <p className="mt-2 text-xs text-[#667085]">{(pedido.itens || []).map((i) => `${i.quantity}x ${i.name}`).join(" · ")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#344054]">
        <span className="font-semibold">{moeda(totalDoPedido(pedido))}</span>
        <span>{pedido.statusPagamento === "pago" ? "Pago" : `Cobrar: ${pedido.pagamentoForma || "na entrega"}`}</span>
        {pedido.pagamentoTrocoPara ? <span>Troco para {moeda(pedido.pagamentoTrocoPara)}</span> : null}
        <span className="inline-flex items-center gap-1"><Clock size={12} aria-hidden="true" /> Saiu {hora(pedido.saiuEntregaEm)}</span>
        {entregue && <span>Rota: {minutosEntre(pedido.saiuEntregaEm, pedido.entregueClienteEm)} min</span>}
      </div>

      {!entregue && !bloqueado && (
        <div className="mt-3 flex gap-2">
          <input inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={codigo} aria-label={`Código de entrega do pedido ${numero}`}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Código"
            className="min-h-[48px] w-0 flex-1 rounded-2xl border border-[#D0D5DD] px-4 text-center text-lg font-semibold tracking-[0.3em] text-[#182230] outline-none focus:border-[#012E46]" />
          <button type="button" onClick={confirmar} disabled={enviando || codigo.length !== 4}
            className="min-h-[48px] shrink-0 rounded-2xl bg-[#012E46] px-4 text-sm font-semibold text-white disabled:opacity-40">
            {enviando ? "Conferindo…" : "Confirmar entrega"}
          </button>
        </div>
      )}
      {bloqueado && <p className="mt-3 rounded-2xl bg-[#FEF3F2] px-3 py-2 text-xs font-semibold text-[#B42318]">Tentativas esgotadas. Fale com a loja.</p>}
      {aviso && <p role={aviso.ok ? "status" : "alert"} className={`mt-2 text-xs font-semibold ${aviso.ok ? "text-[#1F7A3D]" : "text-[#B42318]"}`}>{aviso.texto}</p>}
    </article>
  );
}

/**
 * Módulo "Entregas" da Operação Mobile (migration 292): o entregador vê os pedidos
 * despachados para ele e confirma cada entrega com o código de 4 dígitos do cliente.
 */
export default function OpEntregas() {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState("");
  const [versao, setVersao] = useState(0);
  const recarregar = () => setVersao((v) => v + 1);

  useEffect(() => {
    let vivo = true;
    const buscar = () => minhasEntregas()
      .then((l) => { if (vivo) { setLista(l); setErro(""); } })
      .catch((e) => { if (vivo) { setErro(mensagemDeErroEntrega(e)); setLista((x) => x || []); } });
    buscar();
    const iv = setInterval(buscar, 15000);
    return () => { vivo = false; clearInterval(iv); };
  }, [versao]);

  const emRota = (lista || []).filter((p) => !p.entregueClienteEm);
  const entregues = (lista || []).filter((p) => p.entregueClienteEm);
  const gps = useEnvioGps(emRota.length > 0);
  const tempos = entregues.map((p) => minutosEntre(p.saiuEntregaEm, p.entregueClienteEm)).filter((n) => n != null);
  const media = tempos.length ? Math.round(tempos.reduce((s, n) => s + n, 0) / tempos.length) : null;

  return (
    <section className="space-y-3 pb-28" aria-label="Minhas entregas">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-[#182230]"><Bike size={20} className="text-[#012E46]" aria-hidden="true" /> Minhas entregas</h2>
        <button type="button" onClick={recarregar} aria-label="Atualizar" className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl border border-[#E5E7EB] bg-white text-[#012E46]"><RefreshCw size={16} /></button>
      </div>
      {erro && <p role="alert" className="rounded-2xl bg-[#FEF3F2] px-3 py-2 text-xs font-semibold text-[#B42318]">{erro}</p>}
      <AvisoGps status={gps} />
      {lista === null ? (
        <p className="py-8 text-center text-sm text-[#667085]">Carregando…</p>
      ) : lista.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-[#D0D5DD] bg-white px-4 py-8 text-center text-sm text-[#667085]">Nenhuma entrega para você nas últimas 24 horas. Quando o caixa despachar um pedido com o seu nome, ele aparece aqui.</p>
      ) : (
        <>
          {emRota.map((p) => <CardEntrega key={p.id} pedido={p} onConfirmado={recarregar} />)}
          {entregues.length > 0 && (
            <div className="pt-2">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-[#344054]"><CheckCircle2 size={16} className="text-[#1F7A3D]" aria-hidden="true" /> Entregues hoje: {entregues.length}{media != null ? ` · média de rota ${media} min` : ""}</p>
              <div className="space-y-3">{entregues.map((p) => <CardEntrega key={p.id} pedido={p} />)}</div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
