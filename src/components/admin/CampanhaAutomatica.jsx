// Envio automático da campanha do CRM pelo WhatsApp da loja. A fila, os limites
// e quem pode receber são do servidor (whatsapp-evolution/campanha.js, migration 336).
import { useCallback, useEffect, useState } from "react";
import { PrimeButton } from "../Prime";
import { whatsappAutomaticoApi } from "../../lib/whatsappAutomatico";
import { LIMITES, textoFinal, validarMensagem } from "../../../supabase/functions/whatsapp-evolution/campanha.js";

const CAIXA = "mt-2 rounded-2xl border border-[var(--pp-border)] p-3";
const APOIO = "text-xs leading-5 text-[#667085]";
const AVISO = "mt-2 rounded-xl border border-[rgba(243,133,37,0.45)] bg-[var(--pp-destaque-soft)] px-3 py-2 text-xs font-semibold leading-5 text-[#012E46]";
const ROTULOS = { ativa: "Enviando", pausada: "Pausada", concluida: "Concluída", cancelada: "Cancelada" };
const INDISPONIVEL = /Ação inválida|atualização 336/;

export default function CampanhaAutomatica({ lojaId, mensagem, telefones, segmento, nomeExemplo, api = whatsappAutomaticoApi, intervaloMs = 15000 }) {
  const [dados, setDados] = useState(null); // { conectado, campanha } | { falha }
  const [previa, setPrevia] = useState(null); // { chave, ...números }
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [cancelar, setCancelar] = useState(false);
  const chave = `${mensagem}|${telefones.join(",")}`;

  const carregar = useCallback(async () => {
    try {
      const campanha = await api.campanhaSituacao(lojaId);
      const status = await api.status(lojaId);
      setDados({ campanha, conectado: status?.config?.status === "conectado" });
    } catch (e) {
      setDados({ falha: INDISPONIVEL.test(e.message) ? "O envio automático ainda não está disponível neste ambiente." : `Envio automático indisponível agora: ${e.message}` });
    }
  }, [api, lojaId]);

  useEffect(() => { if (lojaId) Promise.resolve().then(carregar); }, [lojaId, carregar]);
  const campanha = dados?.campanha || null;
  const aberta = campanha?.status === "ativa" || campanha?.status === "pausada";
  const enviando = campanha?.status === "ativa";
  useEffect(() => {
    if (!enviando) return undefined;
    const t = setInterval(() => { if (!document.hidden) carregar(); }, intervaloMs);
    return () => clearInterval(t);
  }, [enviando, carregar, intervaloMs]);

  async function executar(fn) {
    setOcupado(true); setErro("");
    try { await fn(); } catch (e) { setErro(e.message || "Não foi possível concluir."); }
    finally { setOcupado(false); }
  }
  const conferir = () => executar(async () => setPrevia({ chave, ...(await api.campanhaPrevia(lojaId, telefones)) }));
  const enviar = () => executar(async () => {
    await api.campanhaCriar(lojaId, { mensagem, telefones, segmento });
    setPrevia(null); await carregar();
  });
  const operar = (operacao) => executar(async () => {
    setCancelar(false);
    await api.campanhaAcao(lojaId, campanha.id, operacao);
    await carregar();
  });

  const titulo = <h3 className="text-sm font-semibold text-[#012E46]">2. Enviar pelo WhatsApp da loja</h3>;
  const caixa = (filhos) => <section aria-label="Envio automático">{titulo}<div className={CAIXA}>{filhos}</div></section>;

  if (!lojaId) return caixa(<p className={APOIO}>Escolha uma empresa para usar o envio automático.</p>);
  if (!dados) return caixa(<p className={APOIO}>Conferindo a conexão…</p>);
  if (dados.falha) return caixa(<p className={APOIO}>{dados.falha}</p>);

  if (aberta) {
    const total = campanha.enviados + campanha.pendentes + campanha.falhas + campanha.ignorados;
    return caixa(
      <>
        <p className="text-sm font-semibold text-[#1F2933]" aria-live="polite">{ROTULOS[campanha.status]}: {campanha.enviados} de {total} enviados</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[rgba(1,46,70,0.08)]" aria-hidden="true">
          <div className="h-full rounded-full bg-[#012E46]" style={{ width: `${total ? Math.round(((total - campanha.pendentes) / total) * 100) : 0}%` }} />
        </div>
        <p className={`mt-2 ${APOIO}`}>{campanha.pendentes} na fila · {campanha.falhas} com falha · {campanha.ignorados} pulados · hoje {campanha.enviados_hoje} de {campanha.limite_dia}</p>
        <p className={APOIO}>{enviando ? "Sai uma a cada 1 a 3 minutos, das 9h às 20h. Pode fechar a tela." : campanha.motivo}</p>
        {erro && <p role="alert" className={AVISO}>{erro}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {enviando
            ? <PrimeButton variante="ghost" disabled={ocupado} onClick={() => operar("pausar")}>Pausar</PrimeButton>
            : <PrimeButton disabled={ocupado} onClick={() => operar("retomar")}>Retomar</PrimeButton>}
          <PrimeButton variante="ghost" disabled={ocupado} onClick={() => (cancelar ? operar("cancelar") : setCancelar(true))}>
            {cancelar ? "Confirmar cancelamento" : "Cancelar campanha"}
          </PrimeButton>
        </div>
      </>,
    );
  }

  const ultima = campanha && <p className={APOIO}>Última campanha ({ROTULOS[campanha.status].toLowerCase()}): {campanha.enviados} enviados, {campanha.falhas} com falha, {campanha.ignorados} pulados.</p>;
  if (!dados.conectado) {
    return caixa(<><p className={APOIO}>O WhatsApp da loja não está conectado. Conecte em <b className="font-semibold text-[#1F2933]">WhatsApp › Configurações</b> ou envie um por um abaixo.</p>{ultima}</>);
  }

  const p = previa?.chave === chave ? previa : null;
  const invalida = validarMensagem(mensagem);
  const fora = p ? [
    [p.sem_compra, "sem compra nesta loja nos últimos 12 meses"], [p.nao_contatar, "pediram para não receber"],
    [p.recente, `campanha há menos de ${LIMITES.repetirClienteDias} dias`], [p.sem_celular, "sem celular válido"],
  ].filter(([n]) => n > 0) : [];

  return caixa(
    <>
      <p className={APOIO}>Só recebe quem comprou nesta loja nos últimos 12 meses. O envio é aos poucos, para proteger o número.</p>
      {ultima}
      {!p && (
        <PrimeButton className="mt-2" disabled={ocupado || !!invalida || telefones.length === 0} onClick={conferir}>
          {ocupado ? "Conferindo…" : "Conferir quem recebe"}
        </PrimeButton>
      )}
      {!p && invalida && <p className={`mt-1 ${APOIO}`}>{invalida}</p>}
      {p && (
        <div className="mt-2">
          <p className="text-sm font-semibold text-[#012E46]">{p.elegiveis} cliente(s) vão receber</p>
          {fora.length > 0 && <p className={APOIO}>Ficam de fora — {fora.map(([n, t]) => `${t}: ${n}`).join("; ")}.</p>}
          {p.elegiveis > 0 && (
            <>
              <p className={APOIO}>Até {p.limite_dia} por dia: termina em cerca de {p.dias} dia(s).</p>
              {p.dias > 1 && <p className={AVISO}>Parte dos clientes só recebe nos próximos dias: evite “só hoje” no texto.</p>}
              <p className={`mt-2 ${APOIO}`}>Como chega para o cliente:</p>
              <p className="whitespace-pre-line rounded-xl border border-[var(--pp-border)] bg-[#F7F9FA] p-3 text-[13px] leading-5 text-[#475467]">{textoFinal(mensagem, nomeExemplo)}</p>
              <p className={`mt-2 ${APOIO}`}>A conexão não é oficial: há risco de o WhatsApp bloquear o número da loja, o mesmo que atende os pedidos.</p>
              <PrimeButton className="mt-2" disabled={ocupado} onClick={enviar}>{ocupado ? "Criando…" : `Enviar para ${p.elegiveis} cliente(s)`}</PrimeButton>
            </>
          )}
        </div>
      )}
      {erro && <p role="alert" className={AVISO}>{erro}</p>}
    </>,
  );
}
