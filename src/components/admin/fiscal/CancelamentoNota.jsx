import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { postarApiFiscal as postarNaApiFiscal } from "../../../lib/fiscal/emissaoPdv";
import { buscarEmitenteFiscal as buscarEmitente } from "../../../lib/fiscal/fiscalApi";
import PerguntaEstornoDaNota from "../PerguntaEstornoDaNota.jsx";
import PdvSenhaSupervisor from "../../../pages/pdv/PdvSenhaSupervisor.jsx";
import { useExigirPinSupervisor } from "../../../hooks/useExigirPinSupervisor";

/*
 * Tela de cancelamento (NFC-e e NF-e): lista SOMENTE as notas que ainda podem ser canceladas, com a contagem
 * regressiva. Passou do prazo, a nota sai da lista sozinha. As regras de cada modelo vêm em `regras`
 * (CancelamentoNfce.jsx e CancelamentoNfe.jsx).
 */

const ESTILO_BASE_BOTAO = "inline-flex min-h-9 items-center justify-center rounded-xl px-3 py-1.5 text-[12px] font-semibold transition";
const CLASSE_BOTAO_PRINCIPAL = `${ESTILO_BASE_BOTAO} bg-[#012E46] text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45`;
const CLASSE_BOTAO_LEVE = `${ESTILO_BASE_BOTAO} border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:border-[#012E46] disabled:opacity-45`;
const CLASSE_TEXTO_MUDO = "text-[var(--pp-text-muted)]";
const CLASSE_LARANJA = "text-[var(--pp-laranja)]";
const CLASSE_LINHA_CHECKBOX = "flex items-start gap-2 text-[12px] text-[var(--pp-text-body)]";

// A justificativa do cancelamento precisa ter entre 15 e 255 caracteres (regra da SEFAZ).
const JUSTIFICATIVA_MINIMA = 15;
const JUSTIFICATIVA_MAXIMA = 255;

const formatarMoeda = (valor) => Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Cor do tempo restante e da barra: vermelho quando está acabando, laranja fora do prazo regular, verde no resto.
function coresDoPrazo({ urgente, extemporaneo }) {
  if (urgente) return { texto: "text-[#C81E4A]", fundo: "bg-[#C81E4A]" };
  if (extemporaneo) return { texto: CLASSE_LARANJA, fundo: "bg-[var(--pp-laranja)]" };
  return { texto: "text-[#1F7A3D]", fundo: "bg-[#1F7A3D]" };
}

function LinhaCancelamento({ regras, nota, restanteMs, limite, prazoMin, extemporaneo, ocupado, aberto, onAbrir, onConfirmar, onFechar, resultado }) {
  const [texto, setTexto] = useState(() => "");
  const [saiu, setSaiu] = useState(() => false);
  const [ciente, setCiente] = useState(() => false);
  const [confirmando, setConfirmando] = useState(() => false);

  const tamanho = texto.trim().length;
  const erroDoTexto = tamanho < JUSTIFICATIVA_MINIMA ? `A justificativa precisa de ${JUSTIFICATIVA_MINIMA} letras ou mais (faltam ${JUSTIFICATIVA_MINIMA - tamanho}).` : "";
  const urgente = restanteMs < regras.urgenteMs;
  const percentualRestante = Math.max(0, Math.min(100, (restanteMs / (prazoMin * 60000)) * 100));
  const faltaConfirmar = !!erroDoTexto || !saiu || (extemporaneo && !ciente);
  const cores = coresDoPrazo({ urgente, extemporaneo });

  return (
    <li
      className="rounded-xl border border-[var(--pp-border)] bg-white p-3"
      data-testid="linha-cancelamento"
      data-nota={nota.id}
    >
      <div
        className="flex flex-wrap items-start justify-between gap-2"
      >
        <div
          className="min-w-0"
        >
          <p className="text-[13px] font-semibold text-[var(--pp-text)]">{regras.sigla} nº {nota.numero} · série {nota.serie} · {formatarMoeda(nota.valorTotal)}</p>
          <p className={`text-[12px] ${CLASSE_TEXTO_MUDO}`}>Autorizada {regras.quando(nota.dhAutorizacao)} · limite para cancelar: {regras.ateQuando(limite)} · protocolo {nota.protocolo}</p>
          {nota.ambiente === "homologacao" && <p className={`text-[11px] ${CLASSE_TEXTO_MUDO}`}>Homologação (teste, sem valor fiscal)</p>}
          {extemporaneo && <p className={`text-[11px] font-semibold ${CLASSE_LARANJA}`} data-testid="canc-extemporaneo">{regras.avisoExtemporaneo}</p>}
        </div>
        <div className="text-right">
          <p className={`text-[18px] font-semibold tabular-nums ${cores.texto}`} data-testid="contagem" aria-label="Tempo restante para cancelar">{regras.contagem(restanteMs)}</p>
          <p className={`text-[11px] ${CLASSE_TEXTO_MUDO}`}>restantes</p>
        </div>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--pp-bg)]" aria-hidden="true"><div className={`h-full ${cores.fundo}`} style={{ width: `${percentualRestante}%` }} /></div>

      {aberto ? (
        <div className="mt-3 space-y-2" role="region" aria-label={`Cancelar ${regras.sigla} ${nota.numero}`}>
          <label className="block">
            <span className={`text-[11px] font-semibold uppercase tracking-wide ${CLASSE_TEXTO_MUDO}`}>Motivo do cancelamento ({JUSTIFICATIVA_MINIMA} a {JUSTIFICATIVA_MAXIMA} letras)</span>
            <textarea rows={2} maxLength={JUSTIFICATIVA_MAXIMA} value={texto} onChange={(e) => setTexto(e.target.value)} data-testid="justificativa"
              placeholder={regras.exemploMotivo}
              className="mt-0.5 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[13px] text-[var(--pp-text)] outline-none focus:border-[#012E46]"
            />
          </label>
          {tamanho > 0 && erroDoTexto && <p className={`text-[12px] ${CLASSE_LARANJA}`}>{erroDoTexto}</p>}
          <label className={CLASSE_LINHA_CHECKBOX}>
            <input
              type="checkbox"
              checked={saiu}
              onChange={(e) => setSaiu(e.target.checked)}
              data-testid="mercadoria-nao-saiu"
              className="mt-0.5"
            />
            <span>{regras.condicao}</span>
          </label>
          {extemporaneo && (
            <label className={CLASSE_LINHA_CHECKBOX}>
              <input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.target.checked)} data-testid="ciente-fora-do-prazo" className="mt-0.5" />
              <span>{regras.condicaoExtemporaneo}</span>
            </label>
          )}
          <div
            className="flex flex-wrap items-center gap-2"
          >
            {confirmando ? (
              <>
                <span className={`text-[12px] font-semibold ${CLASSE_LARANJA}`}>O cancelamento não pode ser desfeito. Confirmar?</span>
                <button type="button" className={CLASSE_BOTAO_PRINCIPAL} disabled={ocupado || faltaConfirmar} onClick={() => onConfirmar(texto.trim())} data-testid="btn-confirmar-cancelamento">{ocupado ? "Cancelando…" : "Sim, cancelar"}</button>
                <button type="button" className={CLASSE_BOTAO_LEVE} disabled={ocupado} onClick={() => setConfirmando(false)}>Voltar</button>
              </>
            ) : (
              <button type="button" className={CLASSE_BOTAO_PRINCIPAL} disabled={faltaConfirmar || ocupado} onClick={() => setConfirmando(true)} data-testid="btn-cancelar-nota">Cancelar {regras.sigla}</button>
            )}
            <button type="button" className={CLASSE_BOTAO_LEVE} disabled={ocupado} onClick={onFechar}>Fechar</button>
          </div>
        </div>
      ) : (
        <div className="mt-2"><button type="button" className={CLASSE_BOTAO_PRINCIPAL} onClick={onAbrir} data-testid="btn-abrir-cancelamento">Cancelar esta {regras.sigla}</button></div>
      )}
      {resultado && (
        <p
          role="status"
          data-testid="resultado-cancelamento"
          className={`mt-2 text-[12px] font-semibold ${resultado.ok ? "text-[#1F7A3D]" : "text-[#C81E4A]"}`}
        >{resultado.texto}</p>
      )}
    </li>
  );
}

export default function CancelamentoNota({ supabase, lojaInfo, regras, onCancelada }) {
  const [pinPendente, setPinPendente] = useState(null); // { nota, xJust, erro } — só quando regras.pedirPinSupervisor
  const lojaId = lojaInfo?.id ?? null;
  // Parâmetro "Exigir PIN de supervisor" (357, padrão desmarcado): só pede o PIN no caixa quando a loja marcou.
  const pinExigido = useExigirPinSupervisor(supabase, lojaId);
  const [estado, setEstado] = useState({ carregando: true, erro: "", notas: [], uf: "", parcial: false });
  const [agora, setAgora] = useState(() => new Date(Date.now()));
  const [aberto, setAberto] = useState(() => null);
  const [ocupado, setOcupado] = useState(() => null);
  const [resultados, setResultados] = useState(() => ({}));
  const [pergunta, setPergunta] = useState(() => null); // após cancelar: perguntar se estorna a venda
  const ufDoEmitente = useRef("");

  const recarregarNotas = useCallback(async () => {
    if (lojaId == null) return;
    try {
      if (!ufDoEmitente.current) {
        try {
          ufDoEmitente.current = (await buscarEmitente(supabase, lojaId))?.uf || "";
        } catch { /* sem UF: vale o prazo geral */ }
      }
      const { notas, parcial = false } = await regras.listar(supabase, lojaId, { uf: ufDoEmitente.current });
      setEstado({ carregando: false, erro: "", notas, uf: ufDoEmitente.current, parcial });
    } catch (e) {
      setEstado((s) => ({ ...s, carregando: false, erro: e.message || "Não foi possível carregar as notas." }));
    }
  }, [supabase, lojaId, regras]);

  // Recarrega a lista no intervalo do modelo; o relógio (1 s) mantém as contagens regressivas andando.
  useEffect(() => {
    recarregarNotas();
    const temporizador = setInterval(() => { if (!document.hidden) recarregarNotas(); }, regras.atualizaMs);
    return () => clearInterval(temporizador);
  }, [recarregarNotas, regras]);
  useEffect(() => {
    const temporizador = setInterval(() => setAgora(new Date()), 1000);
    return () => clearInterval(temporizador);
  }, []);

  const { elegiveis, foraDoPrazo } = useMemo(() => {
    const contexto = { uf: estado.uf, agora };
    const dentroDoPrazo = estado.notas
      .filter((nota) => regras.pode(nota, contexto))
      .map((nota) => ({ nota, ...regras.janela({ dhAutorizacao: nota.dhAutorizacao, uf: estado.uf, agora }) }))
      // Primeiro as que estão no prazo regular; dentro de cada grupo, a que vence antes.
      .sort((a, b) => Number(!!a.extemporaneo) - Number(!!b.extemporaneo) || a.restanteMs - b.restanteMs);
    return { elegiveis: dentroDoPrazo, foraDoPrazo: estado.notas.filter((nota) => regras.fora(nota, contexto)).length };
  }, [estado.notas, estado.uf, agora, regras]);

  const guardarResultado = (notaId, resultado) => setResultados((atual) => ({ ...atual, [notaId]: resultado }));

  async function cancelar(nota, xJust, pinSupervisor = null) {
    // Caixa (migration 304): antes de enviar, pede o PIN do supervisor / fiscal de caixa (o servidor confere).
    if (regras.pedirPinSupervisor && pinExigido && !pinSupervisor) {
      setPinPendente({ nota, xJust, erro: "" });
      return;
    }
    setOcupado(nota.id);
    try {
      const r = await postarNaApiFiscal(supabase, { acao: "cancelar", documentoId: nota.id, xJust, ...(pinSupervisor ? { pinSupervisor } : {}) });
      if (r?.code === "PIN_INVALIDO") {
        setPinPendente({ nota, xJust, erro: r.erro || "PIN do supervisor incorreto." });
        return;
      }
      setPinPendente(null);
      if (!r?.ok) {
        guardarResultado(nota.id, { ok: false, texto: r?.erro || r?.xMotivo || "Não foi possível cancelar." });
        return;
      }
      const autorizador = r.autorizadoPor?.nome ? ` Autorizado por ${r.autorizadoPor.nome}.` : "";
      guardarResultado(nota.id, { ok: true, texto: `${regras.sigla} nº ${nota.numero} cancelada na SEFAZ. Protocolo ${r.protocolo || "—"}.${autorizador}` });
      setAberto(null);
      // O estorno da venda é da tela do administrador; no caixa, avisa quem chamou (auditoria/atualização da tela).
      if (regras.pedirPinSupervisor) onCancelada?.({ nota, motivo: xJust, protocolo: r.protocolo || null, autorizadoPor: r.autorizadoPor || null });
      else setPergunta({ documentoId: nota.id, motivo: xJust });
      recarregarNotas();
    } catch {
      setPinPendente(null);
      guardarResultado(nota.id, { ok: false, texto: "Não foi possível cancelar agora. Tente novamente." });
    } finally {
      setOcupado(null);
    }
  }

  if (lojaId == null) return <p className={`text-[13px] ${CLASSE_TEXTO_MUDO}`}>Selecione uma empresa.</p>;
  const idsNaLista = new Set(elegiveis.map((e) => e.nota.id));
  const concluidas = Object.entries(resultados).filter(([id, r]) => r.ok && !idsNaLista.has(id));
  const { carregando: buscando, erro: falhaNaBusca } = estado;
  const avisosConcluidos = concluidas.map(([id, r]) => <p key={id} role="status" className="mt-3 rounded-lg bg-[#E8F5EC] px-3 py-2 text-[12px] font-semibold text-[#1F7A3D]" data-testid="canc-concluido">{r.texto}</p>);

  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]" aria-label={`Cancelar ${regras.sigla}`} data-testid={regras.id}>
      <p className={`text-[12px] ${CLASSE_TEXTO_MUDO}`} data-testid="canc-regra">{regras.regra(estado.uf)}</p>
      {buscando && <p className={`mt-3 text-[13px] ${CLASSE_TEXTO_MUDO}`}>Carregando…</p>}
      {falhaNaBusca && <p className="mt-3 text-[13px] font-semibold text-[#C81E4A]" data-testid="canc-erro">{falhaNaBusca}</p>}
      {!buscando && !falhaNaBusca && (
        <Fragment>
          {avisosConcluidos}
          {elegiveis.length === 0 ? (
            <div
              className="mt-3 rounded-xl border border-dashed border-[var(--pp-border)] p-4 text-center"
              data-testid="canc-vazio"
            >
              <p className="text-[13px] font-semibold text-[var(--pp-text)]">Nenhuma {regras.sigla} dentro do prazo de cancelamento.</p>
              <p className={`mt-1 text-[12px] ${CLASSE_TEXTO_MUDO}`}>{regras.vazio(estado.uf)}</p>
            </div>
          ) : (
            <ul
              className="mt-3 space-y-2"
              data-testid="canc-lista"
            >
              {elegiveis.map(({ nota, restanteMs, limite, prazoMin, extemporaneo }) => (
                // A chave inclui a janela: quando a nota passa das 24 h, as confirmações são pedidas de novo.
                <LinhaCancelamento key={`${nota.id}-${extemporaneo ? "fora" : "no"}`} regras={regras} nota={nota} restanteMs={restanteMs} limite={limite} prazoMin={prazoMin} extemporaneo={!!extemporaneo} ocupado={ocupado === nota.id}
                  aberto={aberto === nota.id} onAbrir={() => setAberto(nota.id)} onFechar={() => setAberto(null)} onConfirmar={(justificativa) => cancelar(nota, justificativa)} resultado={resultados[nota.id]} />
              ))}
            </ul>
          )}
          {foraDoPrazo > 0 && <p className={`mt-3 text-[12px] ${CLASSE_TEXTO_MUDO}`} data-testid="canc-fora">{regras.avisoFora(foraDoPrazo, estado.uf)}</p>}
          {estado.parcial && <p className={`mt-2 text-[12px] ${CLASSE_TEXTO_MUDO}`} data-testid="canc-parcial">A busca parou nas notas mais recentes. Uma nota mais antiga pode ser cancelada em Notas emitidas.</p>}
        </Fragment>
      )}
      {pergunta && <PerguntaEstornoDaNota supabase={supabase} documentoId={pergunta.documentoId} motivo={pergunta.motivo} onFechar={() => setPergunta(null)} />}
      {pinPendente && (
        <PdvSenhaSupervisor
          titulo="Autorização do supervisor"
          descricao={`Cancelar a ${regras.sigla} nº ${pinPendente.nota.numero} (${formatarMoeda(pinPendente.nota.valorTotal)}) exige o PIN de um supervisor ou fiscal de caixa.`}
          erro={pinPendente.erro}
          processando={ocupado === pinPendente.nota.id}
          onConfirmar={(pin) => cancelar(pinPendente.nota, pinPendente.xJust, pin)}
          onFechar={() => setPinPendente(null)}
        />
      )}
    </section>
  );
}
