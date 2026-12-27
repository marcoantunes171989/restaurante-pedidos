import { useContext, useState } from "react";
import ModalCentral from "../ModalCentral.jsx";
import { AvisoErro, Carregando } from "../graficos/Graficos.jsx";
import { MOTIVO_ESTORNO_MINIMO, buscarPreviaDoEstorno, efeitosDoEstorno, estornarVenda, mensagemDoEstorno, textoDoBloqueio } from "../../lib/relatorios/historicos.js";
import { ContextoCaixaDoComputador } from "../../lib/caixaDoComputador.js";
import { useConsulta } from "../../pages/admin/relatorios/useConsulta.js";
import { formatCurrency } from "../../pages/pdv/pdvHelpers.js";

/** Estorno de uma venda: mostra o que vai acontecer, pede a justificativa e confirma. Quem decide é o banco. */
export default function EstornoDeVenda({ supabase, vendaId, motivoInicial = "", onFechar, onEstornado }) {
  // Vários caixas abertos (migration 394): o dinheiro sai do caixa deste computador; sem um, a gestão escolhe aqui.
  const { caixaId: caixaDaqui, abertos } = useContext(ContextoCaixaDoComputador);
  const varios = abertos.length > 1;
  const escolheAqui = varios && caixaDaqui == null;
  const [caixaEscolhido, setCaixaEscolhido] = useState("");
  const caixaId = varios ? caixaDaqui ?? (caixaEscolhido ? Number(caixaEscolhido) : null) : null;
  const nomeDoCaixa = varios ? abertos.find((c) => c.id === caixaId)?.nome || "" : "";
  const { dados: plano, erro, atualizar } = useConsulta(() => buscarPreviaDoEstorno(supabase, vendaId, caixaId), `${vendaId}|${caixaId ?? ""}`);
  const [motivo, setMotivo] = useState(motivoInicial.slice(0, 255));
  const [confirmando, setConfirmando] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [falha, setFalha] = useState("");
  const [feito, setFeito] = useState(false);

  const ausente = plano?.ausente;
  const bloqueios = plano?.bloqueios || [];
  const faltam = MOTIVO_ESTORNO_MINIMO - motivo.trim().length;
  const podeEstornar = !!plano && !ausente && bloqueios.length === 0;

  async function confirmar() {
    if (gravando || faltam > 0) return;
    setGravando(true);
    setFalha("");
    try {
      await estornarVenda(supabase, { vendaId, motivo: motivo.trim(), caixaId });
      setFeito(true);
      onEstornado?.();
    } catch (e) {
      setFalha(mensagemDoEstorno(e));
      setConfirmando(false);
      atualizar();
    }
    setGravando(false);
  }

  const secundario = "h-11 rounded-xl border border-[var(--pp-border)] px-6 text-sm font-semibold text-[#344054] disabled:opacity-40";
  const principal = "h-11 rounded-xl bg-[#012E46] px-6 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <ModalCentral ariaLabel="Estornar venda" titulo="Estornar venda" subtitulo={plano?.total != null ? formatCurrency(plano.total) : null} tamanho="md" onFechar={onFechar}
      rodape={(
        <div className="space-y-2">
          {/* No rodapé fixo: em tela baixa o aviso ficava escondido abaixo da rolagem. */}
          {confirmando && !feito && <p role="status" data-testid="estorno-aviso" className="text-[13px] font-semibold text-[var(--pp-laranja)] sm:text-right">O estorno não pode ser desfeito. Confirmar?</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {feito ? <button type="button" className={principal} onClick={onFechar}>Concluir</button> : (
              <>
                <button type="button" className={secundario} disabled={gravando} onClick={confirmando ? () => setConfirmando(false) : onFechar}>{confirmando ? "Revisar" : "Não estornar"}</button>
                {podeEstornar && (confirmando
                  ? <button type="button" data-testid="estorno-confirmar" className={principal} disabled={gravando || faltam > 0} onClick={confirmar}>{gravando ? "Estornando…" : "Sim, estornar"}</button>
                  : <button type="button" data-testid="estorno-continuar" className={principal} disabled={faltam > 0} onClick={() => setConfirmando(true)}>Estornar venda</button>)}
              </>
            )}
          </div>
        </div>
      )}>
      {feito ? (
        <p role="status" data-testid="estorno-feito" className="rounded-xl bg-[#E8F5EC] px-3 py-3 text-[13px] font-semibold text-[#1F7A3D]">Venda estornada. O registro original foi mantido no histórico.</p>
      ) : erro ? <AvisoErro mensagem={mensagemDoEstorno(erro)} onTentar={atualizar} /> : !plano ? <Carregando rotulo="Conferindo a venda…" /> : ausente ? (
        <p className="text-[13px] text-[#667085]">O estorno fica disponível depois da atualização do banco de dados.</p>
      ) : (
        <>
          {escolheAqui && (
            <label className="block text-[13px] font-semibold text-[#344054]">O dinheiro sai de qual caixa?
              <select value={caixaEscolhido} disabled={confirmando} onChange={(e) => setCaixaEscolhido(e.target.value)} data-testid="estorno-caixa"
                className="mt-1 h-11 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 text-[13px] text-[#1F2933] outline-none focus:border-[#012E46]">
                <option value="">Escolha o caixa</option>
                {abertos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </label>
          )}
          {bloqueios.length > 0 ? (
            <ul className="space-y-2" data-testid="estorno-bloqueios">
              {bloqueios.filter((b) => b.codigo !== "escolha_o_caixa_do_estorno" || !escolheAqui).map((b) => <li key={b.codigo} role="alert" className="rounded-xl bg-[#FEF3E2] px-3 py-3 text-[13px] font-semibold text-[var(--pp-laranja)]">{textoDoBloqueio(b)}</li>)}
            </ul>
          ) : (
            <>
              <dl className="space-y-3" data-testid="estorno-efeitos">
                {efeitosDoEstorno(plano, nomeDoCaixa).map((e) => (
                  <div key={e.titulo}>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-[#667085]">{e.titulo}</dt>
                    {e.linhas.map((l) => <dd key={l} className="mt-0.5 text-[13px] text-[#1F2933]">{l}</dd>)}
                  </div>
                ))}
              </dl>
              <label className="block text-[13px] font-semibold text-[#344054]">Justificativa do estorno
                <textarea aria-label="Justificativa do estorno" value={motivo} maxLength={255} rows={3} disabled={confirmando}
                  onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: cliente desistiu da compra"
                  className="mt-1 w-full rounded-xl border border-[var(--pp-border)] bg-white p-3 text-[13px] text-[#1F2933] outline-none focus:border-[#012E46] disabled:bg-[#F7F9FA]" />
                {faltam > 0 && <span className="mt-1 block text-xs font-medium text-[#667085]">Faltam {faltam} letra(s).</span>}
              </label>
            </>
          )}
          {falha && <p role="alert" className="text-xs font-semibold text-[#C81E4A]">{falha}</p>}
        </>
      )}
    </ModalCentral>
  );
}
