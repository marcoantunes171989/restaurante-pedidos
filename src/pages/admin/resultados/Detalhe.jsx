import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { duracao } from "../../../components/painel/valores.js";

/** O detalhe de uma linha: ao lado da tabela em tela larga; no lugar dela no tablet e no celular. */
export default function Detalhe({ dados: d, acoes, fechar }) {
  const quadro = useRef(null);
  useEffect(() => { quadro.current?.focus({ preventScroll: true }); }, [d.titulo]);
  return (
    <aside ref={quadro} tabIndex={-1} className="dp-cartao rs-detalhe" aria-label={d.titulo} onKeyDown={(e) => { if (e.key === "Escape") fechar(); }}>
      <div className="rs-detalhe-topo">
        <div><h2 className="pp-titulo-item">{d.titulo}</h2><p className="dp-detalhe">{d.apoio}</p></div>
        <button type="button" className="rs-fechar" onClick={fechar} aria-label="Fechar detalhe"><X size={18} aria-hidden="true" /></button>
      </div>
      {d.partes.map((p) => (
        <div key={p.nome} className="rs-parte">
          <p className="dp-detalhe">{p.nome}</p>
          <dl>{p.itens.map(([nome, valor], i) => <div key={`${nome}-${i}`}><dt>{nome}</dt><dd>{p.minutos ? duracao(valor) : valor.replace("R$ ", "R$\u00a0")}</dd></div>)}</dl>
        </div>
      ))}
      <div className="rs-detalhe-acoes">{acoes.map(([nome, aoClicar], i) => <button key={nome} type="button" className={`rs-bt${i ? "" : " rs-principal"}`} onClick={aoClicar}>{nome}</button>)}</div>
    </aside>
  );
}
