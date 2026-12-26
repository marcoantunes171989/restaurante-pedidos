const CANTOS = [
  "absolute left-0 top-0 h-7 w-7 border-l-4 border-t-4 border-gold-400 rounded-tl-xl",
  "absolute right-0 top-0 h-7 w-7 border-r-4 border-t-4 border-gold-400 rounded-tr-xl",
  "absolute left-0 bottom-0 h-7 w-7 border-l-4 border-b-4 border-gold-400 rounded-bl-xl",
  "absolute right-0 bottom-0 h-7 w-7 border-r-4 border-b-4 border-gold-400 rounded-br-xl",
];

export function Cabecalho({ ehLogin, aoFechar }) {
  const [icone, titulo, subtitulo] = ehLogin
    ? ["🔐", "Entrar com QR Code", "Aponte para o seu QR Code de login"]
    : ["📷", "Escanear Comanda", "Aponte para o QR Code impresso na comanda"];
  return (
    <div className="flex items-center justify-between gap-3 border-b border-gold-400/15 px-5 py-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold-400/30 bg-gold-400/10 text-gold-300">
          {icone}
        </span>
        <div>
          <h2 className="font-display text-base font-semibold tracking-tight text-white">{titulo}</h2>
          <p className="text-xs text-slate-400">{subtitulo}</p>
        </div>
      </div>
      <button
        onClick={aoFechar}
        className="shrink-0 rounded-2xl bg-red-500/15 border border-red-400/30 px-4 py-2.5 text-sm font-semibold text-red-300 hover:bg-red-500/30 transition active:scale-95"
      >
        ✕ Cancelar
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
      className="absolute left-3 right-3 h-0.5 bg-gold-400/80 shadow shadow-gold-500 rounded-full"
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
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-gold-400/30 border-t-gold-400" />
      <p
        className="text-sm text-slate-300"
      >{mensagem}</p>
    </>
  );
}

function EstadoSucesso({ ehLogin, codigo }) {
  return (
    <>
      <span
        className="text-6xl"
      >✅</span>
      <p className="text-lg font-semibold text-emerald-400">{ehLogin ? "QR de login lido!" : "Comanda lida!"}</p>
      {!ehLogin && <p className="font-mono text-2xl font-semibold text-white tracking-widest">{codigo}</p>}
      <p className="text-xs text-slate-400">{ehLogin ? "Entrando no sistema..." : "Enviando pedido para a cozinha..."}</p>
    </>
  );
}

function EstadoErro({ mensagem, aoTentarDeNovo, aoFechar }) {
  return (
    <>
      <span
        className="text-5xl"
      >{"⚠️"}</span>
      <p
        className="text-sm text-red-300 leading-6 whitespace-pre-line"
      >{mensagem}</p>
      <div
        className="flex gap-2 mt-1"
      >
        <button
          onClick={aoTentarDeNovo}
          className="rounded-2xl bg-gold-400/15 border border-gold-400/40 px-4 py-2 text-xs font-semibold text-gold-200 hover:bg-gold-400/25 transition">
          🔄 Tentar novamente
        </button>
        <button
          onClick={aoFechar}
          className="rounded-2xl bg-red-500/20 border border-red-400/30 px-4 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/30 transition"
        >
          ✕ Fechar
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
      className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center bg-slate-950/90"
    >
      {conteudo}
    </div>
  );
}

export function DigitacaoManual({ prefixoLoja, valor, erro, aoDigitar, aoConfirmar }) {
  return (
    <div className="border-t border-gold-400/15 px-5 py-4">
      <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-slate-500">Ou digite a comanda</p>
      <div className="flex gap-2">
        <input
          aria-label="Código da comanda"
          value={valor}
          onChange={(e) => aoDigitar(e.target.value.toUpperCase())}
          onKeyDown={(e) => { if (e.key === "Enter") aoConfirmar(); }}
          placeholder={`Ex.: ${prefixoLoja}-000001`}
          className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 font-mono text-sm font-semibold tracking-widest text-white outline-none focus:border-gold-400/60 placeholder:text-slate-600"
        />
        <button
          onClick={aoConfirmar}
          className="font-display shrink-0 rounded-2xl bg-gold-400 px-5 py-3 text-sm font-semibold text-blue-950 hover:bg-gold-300 transition active:scale-95"
        >
          Confirmar</button>
      </div>
      {erro && <p className="mt-2 text-xs font-semibold text-red-300">{erro}</p>}
    </div>
  );
}

export function Rodape({ ehLogin, prefixoLoja, lendo }) {
  const dica = ehLogin
    ? <>Leia o <span className="font-semibold text-slate-300">QR de login</span> (gerado em Usuário × Acesso)</>
    : <>Padrão aceito: <span className="font-mono font-semibold text-slate-300">{prefixoLoja}-000001</span></>;
  return (
    <div className="border-t border-gold-400/15 px-5 py-3 flex items-center justify-between">
      <p className="text-xs text-slate-500">{dica}</p>
      {lendo && (
        <span
          className="flex items-center gap-1.5 text-xs text-emerald-400"
        >
          <span
            className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"
          />
          Câmera ativa
        </span>
      )}
    </div>
  );
}
