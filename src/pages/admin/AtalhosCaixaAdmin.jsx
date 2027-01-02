import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader, PrimeButton } from "../../components/Prime";
import { CLASSE_LISTA } from "../../components/Lista.jsx";
import {
  ACOES_ATALHO_PDV, ACOES_ATALHO_CTRL, ATALHOS_FIXOS_REFERENCIA, TECLAS_ATALHO_PDV,
  lerAtalhosPersonalizadosPdv, salvarAtalhosPersonalizadosPdv,
  lerAtalhosCtrlPersonalizados, salvarAtalhosCtrlPersonalizados,
  mapaAtalhosAtual, acaoDaTecla, aplicarRemapeamento,
  mapaAtalhosCtrlAtual, acaoDaTeclaCtrl, aplicarRemapeamentoCtrl, teclaCtrlValida, rotuloTeclaCtrl,
  ACOES_ATALHO_NOTA, lerAtalhosNotaPersonalizados, salvarAtalhosNotaPersonalizados,
  mapaAtalhosNotaAtual, aplicarRemapeamentoNota,
} from "../../lib/pdvAtalhosLayout";

const PETROLEO = "#012E46";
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
      className={`relative flex ${largura} min-h-10 shrink-0 flex-col items-center justify-center rounded-lg border text-xs font-semibold transition
        ${ativa ? "border-[var(--pp-primary-text,#012E46)]" : "border-[var(--pp-border)]"}
        ${destaque ? "" : ""}
        ${clicavel ? "cursor-pointer hover:-translate-y-0.5" : "cursor-default"}
        ${disabled ? "opacity-40" : ""}`}
      style={ativa ? { background: PETROLEO, color: "#fff", borderColor: PETROLEO } : { background: "#F9FAFB", color: "#111111" }}
    >
      <span>{children}</span>
      {legenda && <span className="mt-0.5 max-w-full pp-cabe px-0.5 text-[10px] font-semibold leading-none" style={{ color: ativa ? "#FFFFFF" : "#4B5563" }}>{legenda}</span>}
    </Tag>
  );
}

function TecladoVisual({ mapa, mapaNota, mapaCtrl, selecao, onEscolherTecla, onEscolherLetraCtrl }) {
  // Escolhendo a tecla de um tipo de nota, o teclado mostra o que cada F faz no fechamento.
  const capturandoNota = selecao?.tipo === "nota";
  const capturandoFkey = selecao?.tipo === "fkey" || capturandoNota;
  const acoesDasTeclas = capturandoNota ? ACOES_ATALHO_NOTA : ACOES_ATALHO_PDV;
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
              {emCaptura ? <span>?</span> : letra}
            </Tecla>
          );
        })}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border p-4" style={{ borderColor: BORDA, background: "#FFFFFF" }}>
      <div className="inline-flex min-w-max flex-col gap-1.5">
        <div className="flex gap-1.5">
          {LINHA_FUNCAO.map((tecla) => {
            const acaoId = !TECLAS_ATALHO_PDV.includes(tecla) ? null
              : capturandoNota ? ACOES_ATALHO_NOTA.find((a) => mapaNota[a.id] === tecla)?.id
                : acaoDaTecla(tecla, mapa);
            const acao = acaoId ? acoesDasTeclas.find((a) => a.id === acaoId) : null;
            const remapeavel = TECLAS_ATALHO_PDV.includes(tecla);
            const emCaptura = capturandoFkey && remapeavel && acaoId !== selecao.id;
            return (
              <Tecla
                key={tecla}
                largura="w-[74px]"
                ativa={capturandoFkey && acaoId === selecao.id}
                destaque={remapeavel}
                legenda={remapeavel ? acao?.label : tecla === "Esc" ? "Voltar" : tecla === "F1" ? "Ajuda" : null}
                disabled={!remapeavel && tecla !== "Esc" && tecla !== "F1"}
                titulo={remapeavel ? `${tecla} · ${acao?.label || "livre"}` : tecla === "Esc" ? "Esc · Voltar (fixo)" : tecla === "F1" ? "F1 · Ajuda (fixo)" : undefined}
                onClick={remapeavel ? () => onEscolherTecla(tecla) : undefined}
              >
                {emCaptura ? <span>?</span> : tecla}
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

function ListaDeAcoes({ titulo, acoes, mapa, rotulo, selecionada, onSelecionar }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-[#012E46]">{titulo}</h2>
      <ul className={CLASSE_LISTA}>
        {acoes.map((acao) => {
          const tecla = mapa[acao.id], marcada = selecionada === acao.id;
          return (
            <li key={acao.id} className="flex items-center justify-between gap-3 px-4 py-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--pp-text)]">{acao.label}</p>
                <p className="hidden text-[13px] text-[var(--pp-text-muted)] sm:block">{acao.descricao}{tecla !== acao.teclaPadrao && ` · padrão ${rotulo(acao.teclaPadrao)}`}</p>
              </div>
              <PrimeButton variante={marcada ? "blue" : "ghost"} compacto aria-pressed={marcada} aria-label={`Trocar a tecla de ${acao.label}, hoje ${rotulo(tecla)}`} onClick={() => onSelecionar(acao.id)}>{rotulo(tecla)}</PrimeButton>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Tela "Atalhos do Caixa" (Parâmetros → Atalhos do caixa): mostra o teclado
 * padrão do PDV e permite remapear as teclas fixas (F2–F12) e as combinações
 * Ctrl+<letra> de Estornar pagamento / Taxa de serviço. Nunca duplica —
 * escolher uma tecla/combinação já usada TROCA as duas automaticamente (ver
 * aplicarRemapeamento/aplicarRemapeamentoCtrl em pdvAtalhosLayout.js).
 */
export default function AtalhosCaixaAdmin({ lojaInfo }) {
  const lojaId = lojaInfo?.id ?? null;
  const [personalizados, setPersonalizados] = useState(() => lerAtalhosPersonalizadosPdv(lojaId));
  const [personalizadosCtrl, setPersonalizadosCtrl] = useState(() => lerAtalhosCtrlPersonalizados(lojaId));
  const [personalizadosNota, setPersonalizadosNota] = useState(() => lerAtalhosNotaPersonalizados(lojaId));
  const [selecao, setSelecao] = useState(null); // { tipo: 'fkey'|'nota'|'ctrl', id } | null
  const [aviso, setAviso] = useState(null);
  const [erro, setErro] = useState(null);

  const mapa = useMemo(() => mapaAtalhosAtual(personalizados), [personalizados]);
  const mapaCtrl = useMemo(() => mapaAtalhosCtrlAtual(personalizadosCtrl), [personalizadosCtrl]);
  const teclaConcluir = mapa.pagar;
  const mapaNota = useMemo(() => mapaAtalhosNotaAtual(personalizadosNota, teclaConcluir), [personalizadosNota, teclaConcluir]);
  const temPersonalizacao = [personalizados, personalizadosCtrl, personalizadosNota].some((p) => Object.keys(p).length > 0);

  const selecionar = (tipo, id) => setSelecao((cur) => (cur?.tipo === tipo && cur?.id === id ? null : { tipo, id }));

  const escolherTeclaDaNota = useCallback((tecla) => {
    setErro(null);
    const r = aplicarRemapeamentoNota(selecao.id, tecla, personalizadosNota, teclaConcluir);
    if (!r.ok) { setErro(r.motivo); return; }
    setPersonalizadosNota(r.mapa);
    salvarAtalhosNotaPersonalizados(lojaId, r.mapa);
    setAviso(r.trocouCom
      ? `${tecla} definida para esta ação — trocou de lugar com "${r.trocouCom.label}", que passou a usar ${r.trocouCom.teclaRecebida}.`
      : `${tecla} definida para esta ação.`);
    setSelecao(null);
  }, [selecao, personalizadosNota, teclaConcluir, lojaId]);

  const escolherTecla = useCallback((tecla) => {
    if (selecao?.tipo === "nota") { escolherTeclaDaNota(tecla); return; }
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
  }, [selecao, personalizados, lojaId, escolherTeclaDaNota]);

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
    setPersonalizadosNota({});
    salvarAtalhosNotaPersonalizados(lojaId, {});
    setSelecao(null);
    setAviso("Atalhos restaurados para o padrão.");
    setErro(null);
  }

  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  const catalogoSelecionado = { fkey: ACOES_ATALHO_PDV, nota: ACOES_ATALHO_NOTA, ctrl: ACOES_ATALHO_CTRL }[selecao?.tipo];
  const acaoSelecionadaLabel = catalogoSelecionado?.find((a) => a.id === selecao.id)?.label ?? null;

  return (
    <div className="space-y-5">
      <PageHeader
        titulo="Atalhos do Caixa"
        descricao="Clique numa ação e depois na tecla desejada; se já for de outra ação, as duas trocam. F1, Esc e Alt+letra são fixas. O rodapé do caixa continua mostrando as teclas padrão."
        acao={<PrimeButton onClick={restaurarPadrao} disabled={!temPersonalizacao} variante="ghost">Restaurar padrão</PrimeButton>}
      />

      {erro && <p className="text-sm font-semibold text-[var(--pp-danger)]" role="alert">{erro}</p>}
      {aviso && !erro && <p className="text-sm font-semibold text-[var(--pp-success)]" role="status">{aviso}</p>}
      <p className="text-sm text-[var(--pp-text)]" aria-live="polite">
        {selecao ? <>Escolha no teclado a nova tecla para <b className="font-semibold">{acaoSelecionadaLabel}</b>. Clique de novo na ação para cancelar.</> : "Para trocar, clique na tecla de uma ação da lista e depois na nova tecla."}
      </p>

      <TecladoVisual mapa={mapa} mapaNota={mapaNota} mapaCtrl={personalizadosCtrl} selecao={selecao} onEscolherTecla={escolherTecla} onEscolherLetraCtrl={escolherLetraCtrl} />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ListaDeAcoes titulo="Teclas F2 a F12" acoes={ACOES_ATALHO_PDV} mapa={mapa} rotulo={(t) => t} selecionada={selecao?.tipo === "fkey" ? selecao.id : null} onSelecionar={(id) => selecionar("fkey", id)} />
        <div className="space-y-6">
          <div className="space-y-2">
            <ListaDeAcoes titulo="Fechamento da venda" acoes={ACOES_ATALHO_NOTA} mapa={mapaNota} rotulo={(t) => t} selecionada={selecao?.tipo === "nota" ? selecao.id : null} onSelecionar={(id) => selecionar("nota", id)} />
            <p className="text-[13px] text-[var(--pp-text-muted)]">Escolhem a nota só na tela de fechamento; fora dela a tecla mantém a função de sempre. {teclaConcluir} conclui a venda.</p>
          </div>
          <ListaDeAcoes titulo="Ctrl + letra" acoes={ACOES_ATALHO_CTRL} mapa={mapaCtrl} rotulo={rotuloTeclaCtrl} selecionada={selecao?.tipo === "ctrl" ? selecao.id : null} onSelecionar={(id) => selecionar("ctrl", id)} />
          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-[#012E46]">Fixas</h2>
            <dl className="grid grid-cols-[4.5rem_1fr] gap-x-4 gap-y-1.5 text-sm">
              {ATALHOS_FIXOS_REFERENCIA.map((a) => (
                <div key={a.tecla} className="contents"><dt className="font-semibold text-[#012E46]">{a.tecla}</dt><dd className="text-[var(--pp-text)]">{a.label}</dd></div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
