import { useId } from "react";

/** Liga e desliga, com o nome e uma linha de explicação. */
export function Chave({ ligada, alternar, nome, children, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={!!ligada} className="wz-chave" onClick={alternar} disabled={disabled}>
      <span><b>{nome}</b>{children && <span className="dp-detalhe">{children}</span>}</span><i aria-hidden="true" />
    </button>
  );
}

/** Escolha de uma opção só. `opcoes`: [[valor, nome]]. */
export function Opcoes({ nome, apoio, opcoes, valor, escolher, disabled, testid }) {
  return (
    <fieldset data-testid={testid}>
      <legend><b>{nome}</b></legend>
      {apoio && <p className="dp-detalhe">{apoio}</p>}
      <div role="radiogroup" aria-label={nome} className="wz-opcoes">
        {opcoes.map(([v, rotulo]) => <button key={v} type="button" role="radio" aria-checked={valor === v} disabled={disabled} onClick={() => escolher(v)} data-testid={testid && `${testid}-${v}`}>{rotulo}</button>)}
      </div>
    </fieldset>
  );
}

/** Campo com nome em cima. `linhas` vira texto longo; `opcoes` ([[valor, nome]]) vira lista. */
export function Campo({ id, nome, apoio, erro, linhas, opcoes, mudar, ...props }) {
  const gerado = useId();
  const Tag = linhas ? "textarea" : opcoes ? "select" : "input";
  return (
    <div>
      <label className="wz-rotulo" htmlFor={id || gerado}>{nome}</label>
      <Tag id={id || gerado} className="wz-campo pp-controle-livre" rows={linhas} onChange={(e) => mudar(e.target.value)} {...props}>{opcoes?.map(([v, rotulo]) => <option key={v} value={v}>{rotulo}</option>)}</Tag>
      {erro ? <p role="alert" className="dp-detalhe dp-ruim">{erro}</p> : apoio && <p className="dp-detalhe">{apoio}</p>}
    </div>
  );
}

/** A mensagem como o cliente recebe. */
export function ComoRecebe({ texto, testid }) {
  return <div><p className="dp-detalhe">Como o cliente recebe</p><div className="wz-balao wz-nosso wz-previa-msg" data-testid={testid}>{texto || "Sem mensagem"}</div></div>;
}

export const Titulo = ({ children, apoio }) => <div><h2 className="pp-titulo-item">{children}</h2>{apoio && <p className="dp-apoio">{apoio}</p>}</div>;
