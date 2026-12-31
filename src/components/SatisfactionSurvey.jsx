// ════════════════════════════════════════════════════════════
//  Avaliação do pedido (pesquisa de satisfação) — cardápio do cliente,
//  visual "Premium" (escopo .cx). Aparece quando o pedido é concluído.
//  A nota principal é a experiência geral; as outras perguntas continuam
//  disponíveis em "Avaliar em detalhes". As chaves espelham as colunas de
//  tab_pesquisa_satisfacao — nada mudou no que é gravado.
// ════════════════════════════════════════════════════════════
import { useState } from "react";
import { useScrollLock } from "../lib/scrollLock";
import { CxCabecalhoInterno } from "./cardapio/CxBase.jsx";
import { CkIconEstrela, CkIconChevron } from "./cardapio/CkIcons.jsx";
import { ETIQUETAS_AVALIACAO } from "../lib/etiquetasAvaliacao";
import "../styles/cardapio-premium.css";

// eslint-disable-next-line react-refresh/only-export-components -- exportado junto do componente e importado por outros arquivos; só afeta a recarga a quente no DEV
export const PERGUNTAS_SATISFACAO = [
  { key: "exp_geral",     label: "Como você avalia sua experiência geral com o pedido?" },
  { key: "facilidade",    label: "Como você avalia a facilidade para fazer o pedido pelo celular/tablet?", curto: "Facilidade para pedir" },
  { key: "tempo",         label: "Como você avalia o tempo de atendimento?", curto: "Tempo de atendimento" },
  { key: "qualidade",     label: "Como você avalia a qualidade dos produtos recebidos?", curto: "Qualidade dos produtos" },
  { key: "cardapio",      label: "Como você avalia a organização e clareza do cardápio?", curto: "Clareza do cardápio" },
  { key: "atendimento",   label: "Como você avalia o atendimento da equipe?", curto: "Atendimento da equipe" },
  { key: "status_pedido", label: "Como você avalia a comunicação sobre o status do pedido?", curto: "Avisos sobre o pedido" },
  { key: "recomendacao",  label: "Você recomendaria este estabelecimento para outras pessoas?", curto: "Recomendaria a outras pessoas" },
];
const ESCALA = ["", "Muito ruim", "Ruim", "Regular", "Bom", "Excelente"];

// 1 a 5 estrelas; toque, clique ou setas do teclado.
export function StarRating({ value = 0, onChange, label, grande = false }) {
  const [hover, setHover] = useState(0);
  const ativo = hover || value;
  return (
    <div role="radiogroup" aria-label={label} className={`cx-estrelas ${grande ? "cx-estrelas--g" : ""}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n} type="button" role="radio" aria-checked={value === n}
          aria-label={`${n} ${n === 1 ? "estrela" : "estrelas"} — ${ESCALA[n]}`}
          className={n <= ativo ? "cx-on" : ""}
          onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)}
          onClick={() => onChange(n)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); onChange(Math.min(5, (value || 0) + 1)); }
            if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); onChange(Math.max(1, (value || 0) - 1)); }
          }}>
          <CkIconEstrela width={grande ? 34 : 26} height={grande ? 34 : 26} fill={n <= ativo ? "currentColor" : "none"} />
        </button>
      ))}
    </div>
  );
}

// onEnviar({ notas, comentario }) e onPular() devem finalizar o fluxo.
export default function SatisfactionSurvey({ onEnviar, onPular, loja = "" }) {
  useScrollLock();
  const [notas, setNotas] = useState({});
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [detalhes, setDetalhes] = useState(false);
  const [etiquetas, setEtiquetas] = useState([]);
  const alternarEtiqueta = (k) => setEtiquetas((e) => (e.includes(k) ? e.filter((x) => x !== k) : [...e, k]));
  const set = (k, v) => setNotas((s) => ({ ...s, [k]: v }));
  const acaoEnviar = async () => { if (enviando) return; setEnviando(true); try { await onEnviar({ notas: etiquetas.length > 0 ? { ...notas, etiquetas } : notas, comentario }); } finally { setEnviando(false); } };
  const acaoPular = async () => { if (enviando) return; setEnviando(true); try { await onPular(); } finally { setEnviando(false); } };
  const [principal, ...demais] = PERGUNTAS_SATISFACAO;
  const geral = notas[principal.key] || 0;

  return (
    <div className="cx cx-tela cx-tela--sobre cx-tela--avaliar" role="dialog" aria-modal="true" aria-label="Avaliar pedido">
      <CxCabecalhoInterno loja={loja} titulo="Avaliar pedido" onVoltar={acaoPular} rotuloVoltar="Fechar sem avaliar" />
      <div className="cx-tela-rolo">
        <div className="cx-corpo cx-corpo--ck">
          <section className="cx-card cx-av-geral">
            <h2 className="cx-display cx-h2">Como foi sua experiência?</h2>
            <StarRating grande value={geral} onChange={(v) => set(principal.key, v)} label={principal.label} />
            <p className="cx-av-rotulo" aria-live="polite">{geral > 0 ? ESCALA[geral] : "Toque nas estrelas para avaliar"}</p>
          </section>

          <section className="cx-card cx-ck-bloco cx-av-gostou">
            <h2 className="cx-display cx-h2 cx-h2--menor">O que você mais gostou?</h2>
            <div className="cx-av-etiquetas" role="group" aria-label="O que você mais gostou?">
              {ETIQUETAS_AVALIACAO.map((e) => (
                <button key={e.key} type="button" aria-pressed={etiquetas.includes(e.key)} className={etiquetas.includes(e.key) ? "cx-on" : ""} onClick={() => alternarEtiqueta(e.key)}>{e.label}</button>
              ))}
            </div>
          </section>

          <section className="cx-card cx-ck-bloco">
            <button type="button" className="cx-av-abrir" aria-expanded={detalhes} onClick={() => setDetalhes((d) => !d)}>
              <span className="cx-display cx-h2 cx-h2--menor">Avaliar em detalhes</span>
              <span className="cx-ck-ajuda">Opcional</span>
              <CkIconChevron width={18} height={18} style={{ transform: detalhes ? "rotate(180deg)" : "none" }} />
            </button>
            {detalhes && demais.map((p) => (
              <div key={p.key} className="cx-av-linha">
                <p>{p.curto}</p>
                <StarRating value={notas[p.key] || 0} onChange={(v) => set(p.key, v)} label={p.label} />
              </div>
            ))}
          </section>

          <section className="cx-card">
            <label className="cx-lbl">Comentário (opcional)
              <textarea className="cx-in cx-av-coment" value={comentario} maxLength={300} onChange={(e) => setComentario(e.target.value.slice(0, 300))} placeholder="Conte como foi" />
            </label>
          </section>
          <p className="cx-nota">Sua avaliação é anônima e ajuda a melhorar nosso atendimento.</p>
        </div>
      </div>
      <div className="cx-rodape">
        <button type="button" className="cx-cta" onClick={acaoEnviar} disabled={enviando}>{enviando ? "Enviando…" : "Enviar avaliação"}</button>
        <button type="button" className="cx-ck-link" onClick={acaoPular} disabled={enviando}>Agora não</button>
      </div>
    </div>
  );
}
