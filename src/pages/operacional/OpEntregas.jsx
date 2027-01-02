import { useEffect, useState } from "react";
import { Bike, CheckCircle2, Clock, MapPin, RefreshCw } from "lucide-react";
import { minhasEntregas, confirmarEntrega, mensagemDeErroEntrega } from "../../lib/entregadoresApi";
import { CarregandoTexto, EmptyState } from "../../components/Estados.jsx";
import { BotaoIcone, PrimeButton } from "../../components/Prime.jsx";
import { enderecoEmLinha } from "../../lib/enderecoEntrega";
import { somaDosItens } from "../../lib/valorDoItem";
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
  const cor = tom === "ok" ? "bg-[#DFF3E6] text-[var(--pp-success-text)]" : tom === "erro" ? "bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)]" : "bg-[#F1F4F6] text-[var(--pp-text-body)]";
  return (
    <p role="status" data-testid="aviso-gps" className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-[13px] font-medium ${cor}`}>
      <MapPin size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{texto}{status.estado === "ativo" && status.precisao != null ? ` Precisão de ${status.precisao} m.` : ""} {status.estado === "ativo" ? "Mantenha esta tela aberta durante a entrega." : ""}</span>
    </p>
  );
}

const moeda = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
const minutosEntre = (a, b) => (a && b ? Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000)) : null);
const totalDoPedido = (p) => somaDosItens(p.itens) + (Number(p.taxaEntrega) || 0);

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
    <article className="rounded-xl border border-[var(--pp-border)] bg-white p-4" data-testid="card-entrega">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-base font-semibold text-[var(--pp-text)]">Pedido #{numero}</p>
          <p className="text-xs text-[var(--pp-text-muted)]">{pedido.cliente || "Cliente"}{pedido.clienteTelefone ? ` · ${pedido.clienteTelefone}` : ""}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${entregue ? "bg-[#DFF3E6] text-[var(--pp-success-text)]" : "bg-[#FCE8D4] text-[#012E46]"}`}>
          {entregue ? `Entregue ${hora(pedido.entregueClienteEm)}` : "Em rota"}
        </span>
      </div>
      {pedido.endereco && (
        <p className="mt-2 flex gap-1.5 text-sm text-[var(--pp-text-body)]"><MapPin size={16} className="mt-0.5 shrink-0 text-[#012E46]" aria-hidden="true" />{enderecoEmLinha(pedido.endereco)}</p>
      )}
      <p className="mt-2 text-xs text-[var(--pp-text-muted)]">{(pedido.itens || []).map((i) => `${i.quantity}x ${i.name}`).join(" · ")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--pp-text-body)]">
        <span className="text-base font-semibold tabular-nums text-[var(--pp-text)]">{moeda(totalDoPedido(pedido))}</span>
        <span className="text-sm font-semibold text-[var(--pp-text)]">{pedido.statusPagamento === "pago" ? "Pago" : `Cobrar: ${pedido.pagamentoForma || "na entrega"}`}</span>
        {pedido.pagamentoTrocoPara ? <span>Troco para {moeda(pedido.pagamentoTrocoPara)}</span> : null}
        <span className="inline-flex items-center gap-1"><Clock size={12} aria-hidden="true" /> Saiu {hora(pedido.saiuEntregaEm)}</span>
        {entregue && <span>Rota: {minutosEntre(pedido.saiuEntregaEm, pedido.entregueClienteEm)} min</span>}
      </div>

      {!entregue && !bloqueado && (
        <div className="mt-3 flex gap-2">
          <input inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={codigo} aria-label={`Código de entrega do pedido ${numero}`}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Código"
            className="min-h-[48px] w-0 flex-1 rounded-xl border border-[var(--pp-border)] px-4 text-center text-lg font-semibold tracking-[0.3em] text-[var(--pp-text)] placeholder:text-sm placeholder:font-medium placeholder:tracking-normal outline-none focus:border-[#012E46]" />
          <PrimeButton onClick={confirmar} disabled={codigo.length !== 4} carregando={enviando} className="min-h-12 shrink-0">
            {enviando ? "Conferindo…" : "Confirmar entrega"}
          </PrimeButton>
        </div>
      )}
      {bloqueado && <p className="mt-3 rounded-xl bg-[var(--pp-danger-soft)] px-3 py-2 text-xs font-semibold text-[var(--pp-danger-text)]">Tentativas esgotadas. Fale com a loja.</p>}
      {aviso && <p role={aviso.ok ? "status" : "alert"} className={`mt-2 text-xs font-semibold ${aviso.ok ? "text-[var(--pp-success)]" : "text-[var(--pp-danger)]"}`}>{aviso.texto}</p>}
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
        <h2 className="flex items-center gap-2 text-lg font-semibold text-[var(--pp-text)]"><Bike size={20} className="text-[#012E46]" aria-hidden="true" /> Minhas entregas</h2>
        <BotaoIcone onClick={recarregar} aria-label="Atualizar"><RefreshCw size={16} aria-hidden="true" /></BotaoIcone>
      </div>
      {erro && <p role="alert" className="rounded-xl bg-[var(--pp-danger-soft)] px-3 py-2 text-xs font-semibold text-[var(--pp-danger-text)]">{erro}</p>}
      <AvisoGps status={gps} />
      {lista === null ? (
        <CarregandoTexto rotulo="Buscando suas entregas…" className="py-8" />
      ) : lista.length === 0 ? (
        <EmptyState
          icone={<Bike />}
          titulo="Nenhuma entrega para você nas últimas 24 horas."
          dica="Quando o caixa despachar um pedido com o seu nome, ele aparece aqui."
        />
      ) : (
        <>
          {emRota.map((p) => <CardEntrega key={p.id} pedido={p} onConfirmado={recarregar} />)}
          {entregues.length > 0 && (
            <div className="pt-2">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-[var(--pp-text-body)]"><CheckCircle2 size={16} className="text-[var(--pp-success)]" aria-hidden="true" /> Entregues hoje: {entregues.length}{media != null ? ` · média de rota ${media} min` : ""}</p>
              <div className="space-y-3">{entregues.map((p) => <CardEntrega key={p.id} pedido={p} />)}</div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
