import { useState } from "react";
import { CampoMoeda, CampoSelect } from "../Prime";
import { Aviso, Janela } from "./ui.jsx";
import { botao } from "./estilos.js";
import CredenciaisOperador from "../admin/CredenciaisOperador";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { controlaFinanceiroCaixa, operadorPorCodigo, pdvPadraoDaLoja, pdvsLivres } from "../../lib/caixaControle.js";

// Abertura do caixa em 3 telas, uma informação por vez: Operador → PDV → Valor de abertura.
// Controle financeiro SIM (migration 360): operador por código + senha e PDV obrigatórios.
// Só recolhe os dados; quem grava, imprime e leva ao PDV é o AberturaDoCaixa.

const PASSOS = ["Operador", "PDV", "Valor de abertura"];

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
    <Janela
      titulo="Abrir caixa"
      badges={<span className="text-xs font-semibold text-[var(--pp-text-muted)]">Passo {passo + 1} de {PASSOS.length} · {PASSOS[passo]}</span>}
      onFechar={gravando ? () => {} : onFechar}
      rodape={(
        <div className="flex justify-between gap-2">
          {passo === 0
            ? <button type="button" onClick={onFechar} className={botao("secundario")}>Cancelar</button>
            : <button type="button" onClick={voltar} disabled={gravando} className={botao("secundario")}>Voltar</button>}
          <button type="submit" form="form-abertura" disabled={gravando} className={botao("primario", "medio", "min-w-[9rem]")}>
            {passo < PASSOS.length - 1 ? "Avançar" : gravando ? "Abrindo…" : "Abrir caixa"}
          </button>
        </div>
      )}
    >
      <form id="form-abertura" onSubmit={avancar} data-testid="assistente-abertura" noValidate>
        <ol aria-hidden="true" className="mb-4 grid grid-cols-3 gap-1.5">
          {PASSOS.map((nome, i) => (
            <li key={nome} className={`border-t-4 pt-1 text-xs font-semibold ${i <= passo ? "border-[#012E46] text-[#012E46]" : "border-[#E5E7EB] text-[var(--pp-text-muted)]"}`}>{i + 1}</li>
          ))}
        </ol>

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
          <Aviso>{controla ? "Nenhum PDV livre. Cadastre um PDV ou feche o caixa que está aberto nele." : "Nenhum PDV cadastrado: o caixa abre sem PDV. Avance para continuar."}</Aviso>
        ))}

        {passo === 2 && (
          <div className="space-y-3">
            <dl className="grid grid-cols-2 gap-2" data-testid="resumo-abertura">
              <div className="rounded-xl bg-[#F7F9FA] px-3 py-2"><dt className="text-xs text-[var(--pp-text-muted)]">Operador</dt><dd className="pp-cabe text-sm font-semibold text-[#012E46]">{nomeOperador}</dd></div>
              <div className="rounded-xl bg-[#F7F9FA] px-3 py-2"><dt className="text-xs text-[var(--pp-text-muted)]">PDV</dt><dd className="pp-cabe text-sm font-semibold text-[#012E46]">{pdv ? `${pdv.codigo} — ${pdv.nome}` : "—"}</dd></div>
            </dl>
            <CampoMoeda modo="reais" rotulo="Valor de abertura (fundo de troco)" value={valor} onChange={setValor} autoFocus />
            <p className="text-xs text-[var(--pp-text-muted)]">O caixa abre com {formatCurrency(valor || 0)} e o comprovante de abertura aparece em seguida para imprimir.</p>
          </div>
        )}

        {erro && <Aviso tipo="erro" role="alert" className="mt-3">{erro}</Aviso>}
      </form>
    </Janela>
  );
}
