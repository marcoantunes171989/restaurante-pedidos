import { useState } from "react";
import { CampoMoeda, CampoSelect, PrimeModal } from "../Prime";
import CredenciaisOperador from "../admin/CredenciaisOperador";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { controlaFinanceiroCaixa, operadorPorCodigo, pdvPadraoDaLoja, pdvsLivres } from "../../lib/caixaControle.js";

// Abertura do caixa em 3 telas, uma informação por vez: Operador → PDV → Valor de abertura.
// Controle financeiro SIM (migration 360): operador por código + senha e PDV obrigatórios.
// Só recolhe os dados; quem grava, imprime e leva ao PDV é o AberturaDoCaixa.

const PASSOS = ["Operador", "PDV", "Valor de abertura"];

const BTN_PRIMARIO = "inline-flex min-h-11 items-center justify-center rounded-xl border border-[#012E46] bg-[#012E46] px-5 py-2.5 text-[13px] font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F38525]";
const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center rounded-xl border border-[#DDE4E8] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46]/40 hover:bg-[#F7F9FA]";

export default function AssistenteAberturaCaixa({ operadores = [], pdvs = [], caixas = [], lojaId = null, politica = null, usuarioNome = "", onConfirmar, onFechar }) {
  const controla = controlaFinanceiroCaixa(politica);
  const livres = pdvsLivres(pdvs, caixas, lojaId);
  const ativos = operadores.filter((o) => o.ativo !== false);

  const [passo, setPasso] = useState(0);
  const [operadorId, setOperadorId] = useState("");
  const [cred, setCred] = useState({ codigo: "", senha: "" });
  const [pdvEscolhido, setPdvEscolhido] = useState("");
  const [valor, setValor] = useState(null);
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState(false);

  const operador = controla ? operadorPorCodigo(operadores, cred.codigo) : ativos.find((o) => String(o.id) === operadorId) || null;
  const pdvId = pdvEscolhido || String((pdvPadraoDaLoja(livres)?.id ?? livres[0]?.id) ?? "");
  const pdv = livres.find((p) => String(p.id) === pdvId) || null;
  const rotuloEuMesmo = usuarioNome ? `Eu mesmo (${usuarioNome})` : "Eu mesmo";
  const nomeOperador = operador?.nome || usuarioNome || "Eu mesmo";

  function motivoDoPasso() {
    if (passo === 0 && controla) {
      if (!operador) return "Código do operador não encontrado.";
      if (!cred.senha) return "Informe a senha do operador.";
    }
    if (passo === 1 && controla && !pdv) return "Não há PDV livre: cadastre um PDV ou feche o caixa que está aberto nele.";
    return "";
  }

  const voltar = () => { setErro(""); setPasso((p) => p - 1); };

  async function avancar(evento) {
    evento.preventDefault();
    if (gravando) return;
    const motivo = motivoDoPasso();
    if (motivo) { setErro(motivo); return; }
    setErro("");
    if (passo < PASSOS.length - 1) { setPasso(passo + 1); return; }
    setGravando(true);
    const ok = await onConfirmar({ valor: valor || 0, operador, pdv, senha: controla ? cred.senha : null });
    if (!ok) { setGravando(false); setErro("O caixa não foi aberto. Confira os dados e tente de novo."); }
  }

  return (
    <PrimeModal
      titulo="Abrir caixa"
      subtitulo={`Passo ${passo + 1} de ${PASSOS.length} · ${PASSOS[passo]}`}
      maxWidth="max-w-sm"
      onFechar={gravando ? () => {} : onFechar}
    >
      <form onSubmit={avancar} data-testid="assistente-abertura" noValidate>
        <div aria-hidden="true" className="mb-4 flex gap-1.5">
          {PASSOS.map((nome, i) => <span key={nome} className={`h-1.5 flex-1 rounded-full ${i <= passo ? "bg-[#012E46]" : "bg-[#E5E7EB]"}`} />)}
        </div>

        {passo === 0 && (controla ? (
          <CredenciaisOperador operadores={operadores} valor={cred} onChange={setCred} rotulo="Operador" autoFocus />
        ) : (
          <CampoSelect rotulo="Quem está abrindo o caixa" value={operadorId} autoFocus onChange={(e) => setOperadorId(e.target.value)}>
            <option value="">{rotuloEuMesmo}</option>
            {ativos.map((o) => <option key={o.id} value={o.id}>{o.nome} ({o.codigo})</option>)}
          </CampoSelect>
        ))}

        {passo === 1 && (livres.length ? (
          <CampoSelect rotulo={controla ? "PDV *" : "PDV"} value={pdvId} autoFocus onChange={(e) => setPdvEscolhido(e.target.value)}>
            {livres.map((p) => <option key={p.id} value={p.id}>{p.codigo} — {p.nome}</option>)}
          </CampoSelect>
        ) : (
          <p className="rounded-xl bg-[#F9FAFB] px-3 py-3 text-[13px] text-[#667085]">
            {controla ? "Nenhum PDV livre. Cadastre um PDV ou feche o caixa que está aberto nele." : "Nenhum PDV cadastrado: o caixa abre sem PDV. Avance para continuar."}
          </p>
        ))}

        {passo === 2 && (
          <div className="space-y-3">
            <dl className="rounded-xl bg-[#F9FAFB] px-3 py-2.5 text-[13px]" data-testid="resumo-abertura">
              <div className="flex justify-between gap-3"><dt className="text-[#667085]">Operador</dt><dd className="text-right font-semibold text-[#012E46]">{nomeOperador}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#667085]">PDV</dt><dd className="text-right font-semibold text-[#012E46]">{pdv ? `${pdv.codigo} — ${pdv.nome}` : "—"}</dd></div>
            </dl>
            <CampoMoeda modo="reais" rotulo="Valor de abertura (fundo de troco)" value={valor} onChange={setValor} autoFocus />
            <p className="text-[12px] text-[#667085]">O caixa abre com {formatCurrency(valor || 0)} e o comprovante de abertura aparece em seguida para imprimir.</p>
          </div>
        )}

        {erro && <p role="alert" className="mt-3 text-[13px] font-semibold text-[#C81E4A]">{erro}</p>}

        <div className="mt-5 flex justify-between gap-2">
          {passo === 0
            ? <button type="button" onClick={onFechar} className={BTN_SECUNDARIO}>Cancelar</button>
            : <button type="button" onClick={voltar} disabled={gravando} className={BTN_SECUNDARIO}>Voltar</button>}
          <button type="submit" disabled={gravando} className={BTN_PRIMARIO}>
            {passo < PASSOS.length - 1 ? "Avançar" : gravando ? "Abrindo…" : "Abrir caixa"}
          </button>
        </div>
      </form>
    </PrimeModal>
  );
}
