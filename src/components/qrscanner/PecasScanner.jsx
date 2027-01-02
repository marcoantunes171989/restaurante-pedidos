import { Camera, CircleCheck, KeyRound, RefreshCcw, TriangleAlert, X } from "lucide-react";

const CANTOS = [
  "absolute left-0 top-0 h-7 w-7 border-l-4 border-t-4 border-[var(--pp-destaque)] rounded-tl-xl",
  "absolute right-0 top-0 h-7 w-7 border-r-4 border-t-4 border-[var(--pp-destaque)] rounded-tr-xl",
  "absolute left-0 bottom-0 h-7 w-7 border-l-4 border-b-4 border-[var(--pp-destaque)] rounded-bl-xl",
  "absolute right-0 bottom-0 h-7 w-7 border-r-4 border-b-4 border-[var(--pp-destaque)] rounded-br-xl",
];

export function Cabecalho({ ehLogin, aoFechar }) {
  const [Icone, titulo, subtitulo] = ehLogin
    ? [KeyRound, "Entrar com QR Code", "Aponte para o seu QR Code de login"]
    : [Camera, "Ler comanda", "Aponte para o QR Code impresso na comanda"];
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[var(--pp-border)] px-5 py-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[rgba(1,46,70,0.08)] text-[var(--pp-petroleo)]">
          <Icone aria-hidden="true" size={18} />
        </span>
        <div>
          <h2 className="text-base font-semibold text-[var(--pp-text)]">{titulo}</h2>
          <p className="text-[13px] text-[var(--pp-text-muted)]">{subtitulo}</p>
        </div>
      </div>
      <button
        onClick={aoFechar}
        type="button"
        className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-petroleo)] transition hover:bg-[rgba(1,46,70,0.04)]"
      >
        <X aria-hidden="true" size={16} /> Cancelar
      </button>
    </div>
  );
}

const KEYFRAMES_DA_VARREDURA = `
  @keyframes scanLine {
    0%, 100% { top: 15%; }
    50% { top: 85%; }
  }
`;

function LinhaDeVarredura() {
  return (
    <div
      className="absolute left-3 right-3 h-0.5 bg-[var(--pp-destaque)] rounded-full"
      style={{ animation: "scanLine 2s ease-in-out infinite" }}
    />
  );
}

export function Mira() {
  return (
    <div
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
    >
      <div
        className="relative h-48 w-48"
      >
        {CANTOS.map((classe) => (
          <div key={classe} className={classe} />
        ))}
        <LinhaDeVarredura />
      </div>
      <style>{KEYFRAMES_DA_VARREDURA}</style>
    </div>
  );
}

function EstadoIniciando({ mensagem }) {
  return (
    <>
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-[var(--pp-border)] border-t-[var(--pp-petroleo)]" />
      <p
        className="text-sm text-[var(--pp-text)]"
      >{mensagem}</p>
    </>
  );
}

function EstadoSucesso({ ehLogin, codigo }) {
  return (
    <>
      <CircleCheck aria-hidden="true" size={56} className="text-[var(--pp-success)]" />
      <p className="text-lg font-semibold text-[var(--pp-success)]">{ehLogin ? "QR de login lido!" : "Comanda lida!"}</p>
      {!ehLogin && <p className="text-2xl font-semibold tabular-nums text-[var(--pp-text)]">{codigo}</p>}
      <p className="text-[13px] text-[var(--pp-text-muted)]">{ehLogin ? "Entrando no sistema..." : "Enviando pedido para a cozinha..."}</p>
    </>
  );
}

function EstadoErro({ mensagem, aoTentarDeNovo, aoFechar }) {
  return (
    <>
      <TriangleAlert aria-hidden="true" size={40} className="text-[var(--pp-danger)]" />
      <p
        className="text-sm text-[var(--pp-text)] leading-6 whitespace-pre-line"
      >{mensagem}</p>
      <div
        className="flex gap-2 mt-1"
      >
        <button
          onClick={aoTentarDeNovo}
          type="button"
          className="btn-petroleo flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-white transition">
          <RefreshCcw aria-hidden="true" size={16} /> Tentar novamente
        </button>
        <button
          onClick={aoFechar}
          type="button"
          className="min-h-11 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-sm font-semibold text-[var(--pp-petroleo)] transition hover:bg-[rgba(1,46,70,0.04)]"
        >
          Fechar
        </button>
      </div>
    </>
  );
}

export function PainelDeEstado({ status, mensagem, ehLogin, codigo, aoTentarDeNovo, aoFechar }) {
  let conteudo = null;
  if (status === "iniciando") conteudo = <EstadoIniciando mensagem={mensagem} />;
  else if (status === "sucesso") conteudo = <EstadoSucesso ehLogin={ehLogin} codigo={codigo} />;
  else if (status === "erro") conteudo = <EstadoErro mensagem={mensagem} aoTentarDeNovo={aoTentarDeNovo} aoFechar={aoFechar} />;
  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center bg-white"
    >
      {conteudo}
    </div>
  );
}

export function DigitacaoManual({ valor, erro, aoDigitar, aoConfirmar }) {
  return (
    <div className="border-t border-[var(--pp-border)] px-5 py-4">
      <p className="mb-2 text-[13px] font-medium text-[var(--pp-text)]">Ou digite o número da comanda</p>
      <div className="flex gap-2">
        <input
          aria-label="Código da comanda"
          value={valor}
          onChange={(e) => aoDigitar(e.target.value.toUpperCase())}
          onKeyDown={(e) => { if (e.key === "Enter") aoConfirmar(); }}
          inputMode="numeric"
          placeholder="Ex.: 1"
          className="w-full min-h-11 min-w-0 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-petroleo)] placeholder:font-normal placeholder:text-[#667085]"
        />
        <button
          onClick={aoConfirmar}
          type="button"
          className="btn-petroleo min-h-11 shrink-0 rounded-xl px-5 text-sm font-semibold text-white transition active:scale-95"
        >
          Confirmar</button>
      </div>
      {erro && <p className="mt-2 text-[13px] font-semibold text-[var(--pp-danger)]">{erro}</p>}
    </div>
  );
}

export function Rodape({ ehLogin, prefixoLoja, lendo }) {
  const dica = ehLogin
    ? <>Leia o <span className="font-semibold text-[var(--pp-text)]">QR de login</span> (gerado em Usuário × Acesso)</>
    : <>O número fica embaixo do QR Code, como em <span className="font-semibold text-[var(--pp-text)]">{prefixoLoja}-000001</span></>;
  return (
    <div className="border-t border-[var(--pp-border)] px-5 py-3 flex items-center justify-between">
      <p className="text-xs text-[var(--pp-text-muted)]">{dica}</p>
      {lendo && (
        <span
          className="flex items-center gap-1.5 text-xs text-[var(--pp-success)]"
        >
          <span
            className="h-2 w-2 rounded-full bg-[var(--pp-success)] animate-pulse"
          />
          Câmera ativa
        </span>
      )}
    </div>
  );
}
