import { useState } from "react";
import { Download } from "lucide-react";
import { textoDe, tipoDe, valorDe } from "./formatos.js";
import { naTela } from "./pesquisa.js";

const POPUP = "O navegador bloqueou a janela do PDF. Libere os pop-ups e tente de novo.";

/** "Excel" e "PDF". `exportar(formato)` devolve false quando o navegador bloqueia a janela. */
export function BotoesDeExportar({ exportar, desativado }) {
  const [estado, setEstado] = useState({ gerando: "", aviso: "" });
  async function gerar(formato) {
    setEstado({ gerando: formato, aviso: "" });
    let aviso = "";
    try { if ((await exportar(formato)) === false) aviso = POPUP; } catch { aviso = "Não foi possível gerar o arquivo. Tente de novo."; }
    setEstado({ gerando: "", aviso });
  }
  return (
    <div className="rs-exportar">
      {["Excel", "PDF"].map((f) => (
        <button key={f} type="button" className="rs-bt" disabled={desativado || !!estado.gerando} onClick={() => gerar(f)} aria-label={`Exportar em ${f}`}>
          <Download aria-hidden="true" size={16} />{estado.gerando === f ? "Gerando" : f}
        </button>
      ))}
      {estado.aviso && <p role="alert" className="dp-detalhe dp-ruim">{estado.aviso}</p>}
    </div>
  );
}

export function Alternar({ rotulo, opcoes, valor, mudar }) {
  return (
    <div role="group" aria-label={rotulo} className="rs-abas">
      {opcoes.map(([id, nome]) => <button key={id} type="button" aria-pressed={valor === id} onClick={() => mudar(id)}>{nome}</button>)}
    </div>
  );
}

/** Lista suspensa com cara de botão: a primeira opção é "sem filtro". */
export function Filtro({ titulo, todos, opcoes, valor, mudar }) {
  return (
    <select className="rs-filtro pp-controle-livre" aria-label={titulo} value={valor} onChange={(e) => mudar(e.target.value)}>
      <option value="">{titulo}: {todos}</option>
      {opcoes.map((o) => { const [v, nome] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{nome}</option>; })}
    </select>
  );
}

const nomeDaLinha = (colunas, linha) => textoDe(colunas[0], linha);

function Tabela({ colunas, linhas, total, ordem, ordenarPor, abrir, podeAbrir, aberta, idDe, prefixo }) {
  return (
    <div className="rs-rolar">
      <table className="rs-tabela">
        <thead><tr>{colunas.map((c) => {
          const numero = !!tipoDe(c).z;
          const sentido = ordem?.id === c.id ? ordem.sentido : 0;
          return (
            <th key={c.id} scope="col" className={numero ? "rs-n" : undefined} aria-sort={sentido ? (sentido > 0 ? "ascending" : "descending") : "none"}>
              {ordenarPor ? <button type="button" className={sentido ? "rs-ordem" : undefined} onClick={() => ordenarPor(c, numero)}>{c.titulo}{sentido ? (sentido > 0 ? " ↑" : " ↓") : ""}</button> : c.titulo}
            </th>
          );
        })}</tr></thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={idDe(l)} className={aberta != null && aberta === idDe(l) ? "rs-aberta" : undefined}>
              {colunas.map((c, i) => {
                if (!i) {
                  const nome = abrir && podeAbrir(l) ? <button type="button" className="rs-link" data-testid={prefixo && `${prefixo}${idDe(l)}`} onClick={() => abrir(l)}>{nomeDaLinha(colunas, l)}</button> : nomeDaLinha(colunas, l);
                  return <th key={c.id} scope="row" className={c.largo ? "rs-largo" : undefined}>{c.sub || c.foto ? <span className="rs-quem">{c.foto?.(l)}<span>{nome}<span className="dp-detalhe">{c.sub?.(l)}</span></span></span> : nome}</th>;
                }
                const { z, tom } = tipoDe(c);
                const classe = [z && "rs-n", c.forte && "rs-forte", !z && "rs-apoio", c.ruim?.(l) ? "dp-ruim" : tom?.(valorDe(c, l))].filter(Boolean).join(" ");
                return <td key={c.id} className={classe}>{textoDe(c, l)}</td>;
              })}
            </tr>
          ))}
        </tbody>
        {total && <tfoot><tr>{colunas.map((c, i) => (i ? <td key={c.id} className={tipoDe(c).z ? "rs-n" : undefined}>{total[c.id] == null ? "" : tipoDe(c).texto(total[c.id])}</td> : <th key={c.id} scope="row">Total</th>))}</tr></tfoot>}
      </table>
    </div>
  );
}

function ListaNoCelular({ colunas, linhas, total, abrir, podeAbrir, noCelular, idDe }) {
  const forte = colunas.find((c) => c.forte);
  return (
    <>
      <ul className="rs-cartoes">
        {linhas.map((l) => {
          const x = noCelular(l);
          const Linha = abrir && podeAbrir(l) ? "button" : "div";
          return (
            <li key={idDe(l)}>
              <Linha {...(Linha === "button" && { type: "button", onClick: () => abrir(l) })} className="rs-cartao">
                {x.foto}<span><span className="rs-nome">{x.nome || nomeDaLinha(colunas, l)}</span><span className={`dp-detalhe${x.ruim ? " dp-ruim" : ""}`}>{x.detalhe}</span></span>
                <b>{x.valor || (forte && textoDe(forte, l))}</b>
              </Linha>
            </li>
          );
        })}
      </ul>
      {total && forte && total[forte.id] != null && <p className="rs-total"><span>Total</span><b>{tipoDe(forte).texto(total[forte.id])}</b></p>}
    </>
  );
}

/**
 * O quadro de pesquisa das telas de Resultados: busca, filtros, tabela (lista no celular) e exportação do que foi pesquisado.
 * Serve para tabela já carregada e para a que o banco pagina: quem chama entrega as linhas visíveis e as ações.
 */
export default function Pesquisa({
  titulo, apoio, colunas: todas, linhas, total, exportar, abas, busca, buscar, dicaDaBusca, rotuloDaBusca = dicaDaBusca, filtros = [], limpar, ordem, ordenarPor,
  abrir, podeAbrir = () => true, aberta, noCelular, vazio = "Nada encontrado. Mude a busca ou o filtro.", mostrando, verMais, acoes, idDe = (l) => l.id, carregando, prefixoDeTeste: prefixo,
}) {
  const colunas = naTela(todas);
  const comum = { colunas, linhas, total, abrir, podeAbrir, idDe, prefixo };
  return (
    <section className="dp-cartao rs-pesquisa" aria-busy={carregando || undefined} aria-label={titulo}>
      <div className="rs-topo">
        <div><h2 className="pp-titulo-item">{titulo}</h2>{apoio && <p className="dp-detalhe">{apoio}</p>}</div>
        <div className="rs-acoes">{acoes}<BotoesDeExportar exportar={exportar} desativado={!linhas.length} /></div>
      </div>
      <div className="rs-barra">
        {abas}
        {buscar && <input type="search" className="rs-busca pp-controle-livre" aria-label={rotuloDaBusca} placeholder={dicaDaBusca} value={busca} onChange={(e) => buscar(e.target.value)} />}
        {filtros.map((f) => <Filtro key={f.id} {...f} />)}
        {limpar && <button type="button" className="rs-limpar" onClick={limpar}>Limpar</button>}
      </div>
      {linhas.length ? <><Tabela {...comum} ordem={ordem} ordenarPor={ordenarPor} aberta={aberta} /><ListaNoCelular {...comum} noCelular={noCelular} /></> : <p className="dp-vazio">{vazio}</p>}
      {verMais && <div className="rs-mais"><span className="dp-detalhe">{mostrando}</span><button type="button" className="rs-bt" onClick={verMais}>Ver mais</button></div>}
    </section>
  );
}
