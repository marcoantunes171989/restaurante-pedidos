import { useCallback, useEffect, useMemo, useState } from "react";
import { Keyboard, RotateCcw, Info, CheckCircle2 } from "lucide-react";
import { PageHeader, StatusBadge } from "../../components/Prime";
import {
  ACOES_ATALHO_PDV, ACOES_ATALHO_CTRL, ATALHOS_FIXOS_REFERENCIA, TECLAS_ATALHO_PDV,
  lerAtalhosPersonalizadosPdv, salvarAtalhosPersonalizadosPdv,
  lerAtalhosCtrlPersonalizados, salvarAtalhosCtrlPersonalizados,
  mapaAtalhosAtual, acaoDaTecla, aplicarRemapeamento,
  mapaAtalhosCtrlAtual, acaoDaTeclaCtrl, aplicarRemapeamentoCtrl, teclaCtrlValida, rotuloTeclaCtrl,
} from "../../lib/pdvAtalhosLayout";

const PETROLEO = "#012E46";
const LARANJA = "#F38525";
const BORDA = "#D1D5DB";

// Teclado "tipo PC", em linhas — só pra dar a referência visual real do
// teclado físico. F2–F12 remapeiam ações do caixa; as letras (QWERTY/ASDF/
// ZXCV) remapeiam Ctrl+<letra> quando uma ação desse tipo está selecionada
// — "K" fica de fora (Ctrl+K é a paleta de funções, sempre fixa). O resto
// (Alt, Espaço) é só decorativo.
const LINHA_FUNCAO = ["Esc", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"];
const LINHA_NUMEROS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
const LINHA_QWERTY = ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"];
const LINHA_ASDF = ["A", "S", "D", "F", "G", "H", "J", "K", "L"];
const LINHA_ZXCV = ["Z", "X", "C", "V", "B", "N", "M"];

function legendaAlt(tecla) {
  return ATALHOS_FIXOS_REFERENCIA.find((a) => a.tecla.toUpperCase() === `ALT+${tecla}`);
}

function Tecla({ children, largura = "w-10", ativa, destaque, legenda, onClick, disabled, titulo }) {
  const clicavel = typeof onClick === "function" && !disabled;
  const Tag = clicavel ? "button" : "div";
  return (
    <Tag
      type={clicavel ? "button" : undefined}
      onClick={clicavel ? onClick : undefined}
      title={titulo}
      disabled={disabled}
      className={`relative flex ${largura} h-10 shrink-0 flex-col items-center justify-center rounded-lg border text-[11px] font-bold transition
        ${ativa ? "border-[var(--pp-primary-text,#012E46)]" : "border-[#D1D5DB]"}
        ${destaque ? "shadow-[0_2px_0_rgba(1,46,70,0.25)]" : ""}
        ${clicavel ? "cursor-pointer hover:-translate-y-0.5 hover:shadow-md" : "cursor-default"}
        ${disabled ? "opacity-40" : ""}`}
      style={ativa ? { background: PETROLEO, color: "#fff", borderColor: PETROLEO } : { background: "#F9FAFB", color: "#111111" }}
    >
      <span>{children}</span>
      {legenda && <span className="mt-0.5 max-w-full truncate px-0.5 text-[8px] font-semibold leading-none" style={{ color: ativa ? "#F38525" : "#6B7280" }}>{legenda}</span>}
    </Tag>
  );
}

function TecladoVisual({ mapa, mapaCtrl, selecao, onEscolherTecla, onEscolherLetraCtrl }) {
  const capturandoFkey = selecao?.tipo === "fkey";
  const capturandoCtrl = selecao?.tipo === "ctrl";

  function linhaDeLetras(letras, indent) {
    return (
      <div className={`flex gap-1.5 ${indent}`}>
        {letras.map((letra) => {
          const l = letra.toLowerCase();
          const ctrlCombo = `ctrl+${l}`;
          const acaoCtrlId = teclaCtrlValida(ctrlCombo) ? acaoDaTeclaCtrl(ctrlCombo, mapaCtrl) : null;
          const acaoCtrl = acaoCtrlId ? ACOES_ATALHO_CTRL.find((a) => a.id === acaoCtrlId) : null;
          const alt = legendaAlt(letra);
          const podeEscolher = capturandoCtrl && teclaCtrlValida(ctrlCombo);
          const emCaptura = podeEscolher && acaoCtrlId !== selecao.id;
          return (
            <Tecla
              key={letra}
              ativa={capturandoCtrl && acaoCtrlId === selecao.id}
              destaque={!!acaoCtrl}
              legenda={acaoCtrl ? `Ctrl+${letra}` : alt ? alt.tecla : null}
              disabled={!podeEscolher}
              titulo={acaoCtrl ? `Ctrl+${letra} · ${acaoCtrl.label}` : alt ? `${alt.tecla} · ${alt.label} (fixo)` : undefined}
              onClick={podeEscolher ? () => onEscolherLetraCtrl(ctrlCombo) : undefined}
            >
              {emCaptura ? <span style={{ color: LARANJA }}>?</span> : letra}
            </Tecla>
          );
        })}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border p-4" style={{ borderColor: BORDA, background: "#FFFFFF" }}>
      <div className="inline-flex min-w-max flex-col gap-1.5">
        <div className="flex gap-1.5">
          {LINHA_FUNCAO.map((tecla) => {
            const acaoId = TECLAS_ATALHO_PDV.includes(tecla) ? acaoDaTecla(tecla, mapa) : null;
            const acao = acaoId ? ACOES_ATALHO_PDV.find((a) => a.id === acaoId) : null;
            const remapeavel = TECLAS_ATALHO_PDV.includes(tecla);
            const emCaptura = capturandoFkey && remapeavel && acaoId !== selecao.id;
            return (
              <Tecla
                key={tecla}
                largura="w-14"
                ativa={capturandoFkey && acaoId === selecao.id}
                destaque={remapeavel}
                legenda={remapeavel ? acao?.label : tecla === "Esc" ? "Voltar" : tecla === "F1" ? "Ajuda" : null}
                disabled={!remapeavel && tecla !== "Esc" && tecla !== "F1"}
                titulo={remapeavel ? `${tecla} · ${acao?.label}` : tecla === "Esc" ? "Esc · Voltar (fixo)" : tecla === "F1" ? "F1 · Ajuda (fixo)" : undefined}
                onClick={remapeavel ? () => onEscolherTecla(tecla) : undefined}
              >
                {emCaptura ? <span style={{ color: LARANJA }}>?</span> : tecla}
              </Tecla>
            );
          })}
        </div>
        <div className="flex gap-1.5 pl-4">
          {LINHA_NUMEROS.map((t) => <Tecla key={t} disabled>{t}</Tecla>)}
        </div>
        {linhaDeLetras(LINHA_QWERTY, "pl-6")}
        {linhaDeLetras(LINHA_ASDF, "pl-8")}
        {linhaDeLetras(LINHA_ZXCV, "pl-10")}
        <div className="flex gap-1.5">
          <Tecla largura="w-16" disabled>Ctrl</Tecla>
          <Tecla largura="w-14" disabled>Alt</Tecla>
          <Tecla largura="w-40" disabled>Espaço</Tecla>
          <Tecla largura="w-14" disabled>Alt</Tecla>
          <Tecla largura="w-16" disabled>Ctrl</Tecla>
        </div>
      </div>
    </div>
  );
}

/**
 * Tela "Atalhos do Caixa" (Configurações → Financeiro): mostra o teclado
 * padrão do PDV e permite remapear as teclas fixas (F2–F12) e as combinações
 * Ctrl+<letra> de Estornar pagamento / Taxa de serviço. Nunca duplica —
 * escolher uma tecla/combinação já usada TROCA as duas automaticamente (ver
 * aplicarRemapeamento/aplicarRemapeamentoCtrl em pdvAtalhosLayout.js).
 */
export default function AtalhosCaixaAdmin({ lojaInfo }) {
  const lojaId = lojaInfo?.id ?? null;
  const [personalizados, setPersonalizados] = useState(() => lerAtalhosPersonalizadosPdv(lojaId));
  const [personalizadosCtrl, setPersonalizadosCtrl] = useState(() => lerAtalhosCtrlPersonalizados(lojaId));
  const [selecao, setSelecao] = useState(null); // { tipo: 'fkey'|'ctrl', id } | null
  const [aviso, setAviso] = useState(null);
  const [erro, setErro] = useState(null);

  const mapa = useMemo(() => mapaAtalhosAtual(personalizados), [personalizados]);
  const mapaCtrl = useMemo(() => mapaAtalhosCtrlAtual(personalizadosCtrl), [personalizadosCtrl]);
  const temPersonalizacao = Object.keys(personalizados).length > 0 || Object.keys(personalizadosCtrl).length > 0;

  const selecionar = (tipo, id) => setSelecao((cur) => (cur?.tipo === tipo && cur?.id === id ? null : { tipo, id }));

  const escolherTecla = useCallback((tecla) => {
    if (selecao?.tipo !== "fkey") return;
    setErro(null);
    const r = aplicarRemapeamento(selecao.id, tecla, personalizados);
    if (!r.ok) { setErro(r.motivo); return; }
    setPersonalizados(r.mapa);
    salvarAtalhosPersonalizadosPdv(lojaId, r.mapa);
    setAviso(r.trocouCom
      ? `${tecla} definida para esta ação — trocou de lugar com "${r.trocouCom.label}", que passou a usar ${r.trocouCom.teclaRecebida}.`
      : null);
    setSelecao(null);
  }, [selecao, personalizados, lojaId]);

  const escolherLetraCtrl = useCallback((combinacao) => {
    if (selecao?.tipo !== "ctrl") return;
    setErro(null);
    const r = aplicarRemapeamentoCtrl(selecao.id, combinacao, personalizadosCtrl);
    if (!r.ok) { setErro(r.motivo); return; }
    setPersonalizadosCtrl(r.mapa);
    salvarAtalhosCtrlPersonalizados(lojaId, r.mapa);
    setAviso(r.trocouCom
      ? `${rotuloTeclaCtrl(combinacao)} definida para esta ação — trocou de lugar com "${r.trocouCom.label}", que passou a usar ${rotuloTeclaCtrl(r.trocouCom.teclaRecebida)}.`
      : `${rotuloTeclaCtrl(combinacao)} definida para esta ação.`);
    setSelecao(null);
  }, [selecao, personalizadosCtrl, lojaId]);

  function restaurarPadrao() {
    setPersonalizados({});
    setPersonalizadosCtrl({});
    salvarAtalhosPersonalizadosPdv(lojaId, {});
    salvarAtalhosCtrlPersonalizados(lojaId, {});
    setSelecao(null);
    setAviso("Atalhos restaurados para o padrão.");
    setErro(null);
  }

  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  const acaoSelecionadaLabel = selecao?.tipo === "fkey"
    ? ACOES_ATALHO_PDV.find((a) => a.id === selecao.id)?.label
    : selecao?.tipo === "ctrl"
      ? ACOES_ATALHO_CTRL.find((a) => a.id === selecao.id)?.label
      : null;

  return (
    <div className="space-y-4">
      <PageHeader
        icone={<Keyboard />}
        titulo="Atalhos do Caixa"
        descricao="Veja e, se precisar, altere as teclas de atalho fixas do caixa (F2 a F12) e as combinações Ctrl+letra de Estornar/Taxa de serviço. F1, Esc e as combinações com Alt continuam fixas."
      />

      <div className="rounded-xl border px-4 py-3 text-xs text-[#6B7280]" style={{ borderColor: BORDA, background: "#F9FAFB" }}>
        <Info className="mr-1 inline h-3.5 w-3.5 align-text-bottom" />
        Clique numa ação na lista, depois na tecla desejada no teclado. Se a tecla já pertencer a outra ação, as duas trocam de lugar — nunca fica
        tecla repetida. O rodapé de atalhos do caixa (clicável por toque) continua mostrando sempre a mesma ação por tecla; só o toque físico do
        teclado muda.
      </div>

      {erro && <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{erro}</div>}
      {aviso && !erro && (
        <div className="flex items-center gap-2 rounded-xl border border-green-300 bg-green-50 px-4 py-3 text-sm font-semibold text-green-700" role="status">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {aviso}
        </div>
      )}

      <TecladoVisual mapa={mapa} mapaCtrl={personalizadosCtrl} selecao={selecao} onEscolherTecla={escolherTecla} onEscolherLetraCtrl={escolherLetraCtrl} />

      {selecao && (
        <div className="rounded-xl border px-4 py-3 text-sm font-semibold" style={{ borderColor: LARANJA, background: "#FFF7ED", color: "#F38525" }}>
          Escolha a nova tecla no teclado acima para "{acaoSelecionadaLabel}" (ou clique nela de novo para cancelar).
        </div>
      )}

      <div className="rounded-2xl border bg-white" style={{ borderColor: BORDA }}>
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: BORDA }}>
          <h3 className="text-sm font-bold text-[#012E46]">Ações e teclas (F2–F12)</h3>
          <button type="button" onClick={restaurarPadrao} disabled={!temPersonalizacao}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold text-[#111111] hover:bg-[#F3F4F6] disabled:cursor-not-allowed disabled:opacity-40"
            style={{ borderColor: BORDA }}>
            <RotateCcw className="h-3.5 w-3.5" /> Restaurar padrão
          </button>
        </div>
        <ul className="divide-y" style={{ borderColor: BORDA }}>
          {ACOES_ATALHO_PDV.map((acao) => {
            const teclaAtual = mapa[acao.id];
            const alterada = teclaAtual !== acao.teclaPadrao;
            const sel = selecao?.tipo === "fkey" && selecao.id === acao.id;
            return (
              <li key={acao.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111111]">{acao.label}</p>
                  <p className="truncate text-xs text-[#6B7280]">{acao.descricao}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {alterada && <span className="text-[11px] text-[#9CA3AF] line-through">{acao.teclaPadrao}</span>}
                  <button type="button" onClick={() => selecionar("fkey", acao.id)}
                    className="min-w-14 rounded-lg border px-3 py-1.5 text-center text-sm font-black tabular-nums transition"
                    style={sel ? { background: LARANJA, borderColor: LARANJA, color: PETROLEO } : { borderColor: BORDA, color: PETROLEO, background: "#F9FAFB" }}>
                    {teclaAtual}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rounded-2xl border bg-white" style={{ borderColor: BORDA }}>
        <div className="border-b px-4 py-3" style={{ borderColor: BORDA }}>
          <h3 className="text-sm font-bold text-[#012E46]">Ações e teclas (Ctrl + letra)</h3>
        </div>
        <ul className="divide-y" style={{ borderColor: BORDA }}>
          {ACOES_ATALHO_CTRL.map((acao) => {
            const teclaAtual = mapaCtrl[acao.id];
            const alterada = teclaAtual !== acao.teclaPadrao;
            const sel = selecao?.tipo === "ctrl" && selecao.id === acao.id;
            return (
              <li key={acao.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111111]">{acao.label}</p>
                  <p className="truncate text-xs text-[#6B7280]">{acao.descricao}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {alterada && <span className="text-[11px] text-[#9CA3AF] line-through">{rotuloTeclaCtrl(acao.teclaPadrao)}</span>}
                  <button type="button" onClick={() => selecionar("ctrl", acao.id)}
                    className="min-w-20 rounded-lg border px-3 py-1.5 text-center text-sm font-black tabular-nums transition"
                    style={sel ? { background: LARANJA, borderColor: LARANJA, color: PETROLEO } : { borderColor: BORDA, color: PETROLEO, background: "#F9FAFB" }}>
                    {rotuloTeclaCtrl(teclaAtual)}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rounded-2xl border bg-white p-4" style={{ borderColor: BORDA }}>
        <h3 className="mb-2 text-sm font-bold text-[#012E46]">Combinações fixas (referência)</h3>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
          {ATALHOS_FIXOS_REFERENCIA.map((a) => (
            <div key={a.tecla} className="flex items-center gap-2">
              <StatusBadge tipo="neutro">{a.tecla}</StatusBadge>
              <span className="truncate text-[#374151]">{a.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
