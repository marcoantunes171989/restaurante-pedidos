import { useCallback, useEffect, useState } from "react";
import ModalCentral from "../ModalCentral";
import { FilterChip, PrimeButton } from "../Prime";
import { AvisoCrm, CRM_CAMPO as campo, CRM_ROTULO } from "./CrmUi";
import { agenteVendasApi } from "../../lib/agenteVendasApi";
import { SEGMENTO_POR_ID } from "../../lib/captacaoFria";
import { CarregandoTexto } from "../Estados.jsx";

// Leva contatos da Captação ativa para o agente de vendas e para o funil (migration 340).
// Só coloca na fila: quem decide se sai mensagem é o Agente de vendas.
export default function SincronizarCaptacao({ lojaId, api = agenteVendasApi, onFechar, onFeito }) {
  const [dados, setDados] = useState(null);
  const [escolhidos, setEscolhidos] = useState([]);
  const [limite, setLimite] = useState("30");
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try { setDados(await api.captacaoDisponiveis(lojaId)); }
    catch (e) { setAviso({ tipo: "erro", texto: e?.message || "Não foi possível abrir a captação." }); }
  }, [api, lojaId]);
  useEffect(() => { carregar(); }, [carregar]); // eslint-disable-line react-hooks/set-state-in-effect -- carga inicial

  const segmentos = dados?.segmentos || [];
  const disponiveis = segmentos.filter((s) => !escolhidos.length || escolhidos.includes(s.segmento)).reduce((n, s) => n + s.total, 0);
  const quantos = Math.min(disponiveis, Math.max(0, Math.min(200, Math.trunc(Number(limite)) || 0)));

  const executar = async (fn, ok) => {
    setOcupado(true); setAviso(null);
    try {
      const n = await fn();
      setAviso({ tipo: "ok", texto: ok(n) });
      await carregar();
      onFeito?.();
    } catch (e) { setAviso({ tipo: "erro", texto: e?.message || "Não foi possível concluir." }); }
    finally { setOcupado(false); }
  };
  const alternar = (id) => setEscolhidos((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));

  return (
    <ModalCentral titulo="Sincronizar captação" subtitulo="Leva os contatos para o funil “Agente de vendas”" tamanho="md" onFechar={onFechar}
      rodape={(
        <>
          {dados?.na_fila > 0 && <PrimeButton variante="ghost" className="mr-auto" disabled={ocupado} onClick={() => executar(() => api.captacaoRetirar(lojaId), (n) => `${n} contato(s) tirado(s) da fila.`)}>Tirar {dados.na_fila} da fila</PrimeButton>}
          <PrimeButton disabled={ocupado || !quantos} onClick={() => executar(() => api.captacaoSincronizar(lojaId, escolhidos, quantos), (n) => `${n} contato(s) no funil, aguardando o 1º contato.`)}>{ocupado ? "Aguarde…" : `Sincronizar ${quantos}`}</PrimeButton>
        </>
      )}>
      <div className="flex flex-col gap-3 p-1">
        <p className="rounded-xl bg-[rgba(243,133,37,0.1)] px-3 py-2 text-[13px] text-[var(--pp-text-body)]">
          Sincronizar <strong>não envia mensagem</strong>. O 1º contato só sai com a opção ligada em WhatsApp → Agente de vendas → Configuração.
        </p>
        {!dados && !aviso && <CarregandoTexto />}
        {dados && (segmentos.length === 0
          ? <p className="text-sm text-[var(--pp-text-muted)]">Não há contatos novos na captação. Importe mais em WhatsApp → Captação ativa.</p>
          : (
            <>
              <div>
                <span className={CRM_ROTULO}>Segmentos (nenhum marcado = todos)</span>
                <div className="mt-1 flex flex-wrap gap-2" role="group" aria-label="Segmentos">
                  {segmentos.map((s) => <FilterChip key={s.segmento} size="sm" selected={escolhidos.includes(s.segmento)} label={`${SEGMENTO_POR_ID[s.segmento]?.rotulo || s.segmento} (${s.total})`} onClick={() => alternar(s.segmento)} />)}
                </div>
              </div>
              <label className="flex flex-col gap-1">
                <span className={CRM_ROTULO}>Quantos agora (máximo 200)</span>
                <input className={campo} type="number" min={1} max={200} value={limite} onChange={(e) => setLimite(e.target.value)} />
              </label>
            </>
          ))}
        <AvisoCrm aviso={aviso} />
      </div>
    </ModalCentral>
  );
}
