import { rotuloDoCaixa } from "../../lib/caixaDoComputador.js";
import { useRef, useState } from "react";
import { Lock } from "lucide-react";
import { numeroParaMoeda, formatCurrency } from "./pdvHelpers";
import { Aviso, Cartao, Indicador, Janela, LinhaResumo, Tecla, Total } from "../../components/caixa/ui.jsx";
import { CAMPO, FOCO, ROTULO, botao, chip } from "../../components/caixa/estilos.js";

//  Sangria e suprimento (F11) — mockup da sangria do usuário, 05/12/2026.
//  Sangria retira dinheiro da gaveta (limitada ao que há nela); suprimento
//  reforça (sem limite). Os dois gravam no caixa aberto, entram no esperado
//  em dinheiro (resumoDoCaixa), pedem o PIN quando a loja exige e imprimem
//  comprovante em 2 vias — ver CashierPdv.jsx (autorizacaoPendente).
// ════════════════════════════════════════════════════════════════════════

const OUTRO = "Outro (descrever)";

const TIPOS = {
  sangria: {
    nome: "Sangria", titulo: "Sangria de caixa", rotuloValor: "Valor a retirar em dinheiro", hoje: "Sangrias de hoje", nesta: "Esta sangria", sinal: "–",
    motivos: ["Recolhimento para o cofre", "Pagamento a fornecedor", "Depósito bancário", OUTRO],
    exemplo: "Ex.: entregue ao gerente Paulo",
  },
  suprimento: {
    nome: "Suprimento", titulo: "Suprimento de caixa", rotuloValor: "Valor a colocar em dinheiro", hoje: "Suprimentos de hoje", nesta: "Este suprimento", sinal: "+",
    motivos: ["Reforço de troco", "Dinheiro trazido do cofre", "Aporte do proprietário", OUTRO],
    exemplo: "Ex.: notas de 2 e de 5 para troco",
  },
};

const PAGOU_FORNECEDOR = TIPOS.sangria.motivos[1];

const VALORES_RAPIDOS = [100, 200, 500];

export default function PdvSangria({
  administrador = false, // só ele vê quanto há na gaveta: para os outros, a contagem do fechamento é às cegas
  exigePin = true, // parâmetro "Exigir PIN de supervisor" (migration 357)
  caixaNumero = "",
  operadorNome = "",
  dinheiroNaGaveta = 0,
  fundoCaixa = 0,
  sangriasHojeQtd = 0,
  sangriasHojeTotal = 0,
  sangriasHojeUltimaHora = "",
  suprimentosHojeQtd = 0,
  suprimentosHojeTotal = 0,
  suprimentosHojeUltimaHora = "",
  processando = false,
  onConfirmar,
  onFechar,
}) {
  const [tipo, setTipo] = useState("sangria");
  const t = TIPOS[tipo];
  const ehSangria = tipo === "sangria";
  const [digitos, setDigitos] = useState("");
  const [motivo, setMotivo] = useState(TIPOS.sangria.motivos[0]);
  const [motivoCustom, setMotivoCustom] = useState("");
  const [observacao, setObservacao] = useState("");
  const inputRef = useRef(null);

  const valor = Number(digitos || 0) / 100;
  const motivoFinal = motivo === OUTRO ? motivoCustom.trim() : motivo;
  const faltaMotivo = motivoFinal.length < 3;
  const passouGaveta = ehSangria && valor > dinheiroNaGaveta + 0.0001;
  // Para quem não vê a gaveta, quem recusa o valor maior é o servidor, ao gravar: o aviso aqui diria, por tentativa, quanto há nela.
  const mostraLimite = passouGaveta && administrador;
  const pode = valor > 0 && !mostraLimite && !faltaMotivo;
  const ficaNaGaveta = Math.max(0, Math.round((dinheiroNaGaveta + (ehSangria ? -valor : valor)) * 100) / 100);
  const hoje = ehSangria
    ? { qtd: sangriasHojeQtd, total: sangriasHojeTotal, hora: sangriasHojeUltimaHora }
    : { qtd: suprimentosHojeQtd, total: suprimentosHojeTotal, hora: suprimentosHojeUltimaHora };

  // Trocar de tipo zera o que foi preenchido: o valor de uma sangria não vira suprimento por engano.
  function trocarTipo(novo) {
    if (novo === tipo) return;
    setTipo(novo);
    setDigitos("");
    setMotivo(TIPOS[novo].motivos[0]);
    setMotivoCustom("");
    setObservacao("");
    inputRef.current?.focus();
  }

  function aplicarValorRapido(v) {
    setDigitos(String(Math.round(v * 100)));
  }
  function deixarSoFundo() {
    const retirar = Math.max(0, Math.round((dinheiroNaGaveta - fundoCaixa) * 100) / 100);
    setDigitos(String(Math.round(retirar * 100)));
  }

  function confirmar(e) {
    e?.preventDefault();
    if (!pode || processando) return;
    onConfirmar?.(valor, motivoFinal, observacao.trim(), tipo);
  }

  return (
    <div onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}>
      <Janela
        fecharNoFundo={false}
        titulo={t.titulo}
        tecla="F11"
        onFechar={onFechar}
        subtitulo={[rotuloDoCaixa(caixaNumero) || null, operadorNome ? `Operador ${operadorNome}` : null].filter(Boolean).join(" · ")}
        rodape={(
          <div className="space-y-2">
            {administrador
              ? <Total rotulo="Fica na gaveta" valor={formatCurrency(ficaNaGaveta)} data-testid="sangria-fica" />
              : <Total rotulo={t.nesta} valor={formatCurrency(valor)} data-testid="sangria-valor-final" />}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onFechar} className={botao("secundario")}>
                Cancelar <Tecla className="hidden sm:inline">Esc</Tecla>
              </button>
              <button type="submit" form="form-sangria" disabled={!pode || processando} data-testid="sangria-confirmar"
                className={botao("primario", "medio", "flex-wrap")}>
                {processando ? "Confirmando…" : `Confirmar ${t.nome.toLowerCase()}`} <Tecla clara className="hidden sm:inline">Enter</Tecla>
              </button>
            </div>
          </div>
        )}
      >
        <form id="form-sangria" onSubmit={confirmar} className="space-y-3" data-testid="modal-sangria">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F7F9FA] p-1" role="group" aria-label="Tipo de movimento">
            {Object.entries(TIPOS).map(([id, opcao]) => (
              <button key={id} type="button" aria-pressed={tipo === id} onClick={() => trocarTipo(id)} data-testid={`movimento-${id}`}
                className={`min-h-11 rounded-lg text-sm font-semibold ${FOCO} ${tipo === id ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)]"}`}>
                {opcao.nome}
              </button>
            ))}
          </div>

          <Cartao titulo={t.rotuloValor} apoio="só em dinheiro">
            <input autoFocus ref={inputRef} value={digitos === "" ? "" : numeroParaMoeda(valor)} onChange={(e) => setDigitos(e.target.value.replace(/\D/g, "").slice(0, 9))}
              inputMode="numeric" placeholder="0,00" aria-label={t.rotuloValor} data-testid="sangria-valor"
              className="w-full rounded-xl border-2 border-[#012E46] px-3 py-2 text-right text-3xl font-semibold tabular-nums text-[#012E46] outline-none focus:ring-2 focus:ring-[#012E46]/20" />
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {VALORES_RAPIDOS.map((v) => (
                <button key={v} type="button" onClick={() => aplicarValorRapido(v)} className={botao("secundario", "medio", "px-1")}>R$ {v}</button>
              ))}
              {ehSangria && administrador && (
                <button type="button" onClick={deixarSoFundo} data-testid="sangria-so-fundo" className={botao("secundario", "medio", "col-span-3 px-1 sm:col-span-1")}>
                  Deixar só o fundo
                </button>
              )}
            </div>
            {mostraLimite && (
              <Aviso tipo="erro" role="alert" className="mt-2">Valor maior do que o dinheiro na gaveta ({formatCurrency(dinheiroNaGaveta)}).</Aviso>
            )}
          </Cartao>

          <Cartao titulo="Motivo" apoio="obrigatório, sai no relatório do caixa">
            <div className="flex flex-wrap gap-2">
              {t.motivos.map((m) => (
                <button key={m} type="button" aria-pressed={motivo === m} onClick={() => setMotivo(m)} className={chip(motivo === m)}>{m}</button>
              ))}
            </div>
            {ehSangria && motivo === PAGOU_FORNECEDOR && (
              <Aviso tipo="alerta" role="status" className="mt-2" data-testid="sangria-fornecedor">Esta sangria não lança a despesa. Avise a gestão para registrar o pagamento em Contas a Pagar.</Aviso>
            )}
            {motivo === OUTRO && (
              <input value={motivoCustom} onChange={(e) => setMotivoCustom(e.target.value.slice(0, 120))} placeholder="Descreva o motivo" autoComplete="off"
                aria-label="Descreva o motivo" className={`mt-2 ${CAMPO}`} />
            )}
            <label className="mt-3 block">
              <span className={ROTULO}>Observação (opcional)</span>
              <input value={observacao} onChange={(e) => setObservacao(e.target.value.slice(0, 160))} placeholder={t.exemplo} autoComplete="off"
                aria-label="Observação (opcional)" className={CAMPO} />
            </label>
          </Cartao>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {administrador && <Indicador rotulo="Dinheiro na gaveta agora" valor={formatCurrency(dinheiroNaGaveta)} apoio="fundo + vendas + suprimentos – sangrias" />}
            <Indicador rotulo={t.hoje} valor={`${hoje.qtd} · ${formatCurrency(hoje.total)}`}
              apoio={hoje.hora ? `${ehSangria ? "última" : "último"} às ${hoje.hora}` : ehSangria ? "nenhuma ainda" : "nenhum ainda"} />
          </div>
          {administrador && <LinhaResumo rotulo={t.nesta} valor={valor > 0 ? `${t.sinal} ${formatCurrency(valor)}` : "—"} destaque />}

          <Aviso tipo="alerta" icone={<Lock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}>
            {ehSangria ? "Não é possível retirar mais do que há na gaveta. " : "O suprimento soma no dinheiro esperado do fechamento. "}{t.nome} {exigePin ? <>pede a <b>senha do supervisor</b> e </> : ""}imprime o comprovante em 2 vias para assinatura.
          </Aviso>
        </form>
      </Janela>
    </div>
  );
}
