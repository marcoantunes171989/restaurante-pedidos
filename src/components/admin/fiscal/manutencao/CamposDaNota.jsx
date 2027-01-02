import {
  CLASSE_COR_ERRO,
  CLASSE_ROTULO_MINUSCULO,
  CLASSE_TITULO_DE_COLUNA,
  DICA_CAMPO_TRAVADO,
  GRUPOS_DISPENSAM_PREFIXO,
  SECOES_EM_TABELA,
  tituloDaColuna,
  valorMostrado,
  valorTravadoLegivel,
} from "./apoioManutencao";

// Uma célula: campo editável ou, quando travada, só o valor em cinza.
function CelulaDeCampo({ cel, valor, erro, mudou, onMudar }) {
  const largura = cel.tipo === "xProd" ? "min-w-[200px]" : "min-w-[84px]";
  const base = `w-full ${largura} rounded-md border px-2 py-1 text-xs outline-none`;

  if (!cel.editavel) {
    return (
      <div className={`${base} border-transparent bg-[var(--pp-bg)] text-[var(--pp-text-muted)]`} title={DICA_CAMPO_TRAVADO} data-travado="true">
        {valorTravadoLegivel(cel)}
      </div>
    );
  }

  let cores = "border-[var(--pp-border)] bg-white focus:border-[#012E46]";
  if (mudou) cores = "border-[#F38525] bg-[#FEF3E2]";
  if (erro) cores = "border-[var(--pp-danger)] bg-[var(--pp-danger-soft)]";

  const atributos = {
    value: valor,
    onChange: (e) => onMudar(cel.caminho, e.target.value),
    "aria-label": `${cel.grupo} ${cel.rotulo}`,
    "data-caminho": cel.caminho,
    title: erro || cel.rotulo,
    className: `${base} ${cores}`,
  };

  if (!cel.opcoes) return <input type="text" {...atributos} />;

  // Valor atual fora da lista (ex.: CSOSN vazio): mostra "— escolher —" em vez de fingir que a 1ª opção já está gravada.
  const foraDaLista = !cel.opcoes.includes(valor);
  return (
    <select {...atributos}>
      {foraDaLista && <option value={valor}>{valor === "" ? "— escolher —" : valor}</option>}
      {cel.opcoes.map((opcao) => <option key={opcao} value={opcao}>{opcao}</option>)}
    </select>
  );
}

function celulaDoEstado(cel, { edicoes, erros, alteradas, onMudar }) {
  return <CelulaDeCampo cel={cel} valor={valorMostrado(cel, edicoes)} erro={erros[cel.caminho]} mudou={alteradas.has(cel.caminho)} onMudar={onMudar} />;
}

const CLASSE_MOLDURA_DA_TABELA = "overflow-x-auto rounded-lg border border-[var(--pp-border)] bg-white";

// Itens e Pagamentos: uma linha por grupo, uma coluna por rótulo.
function TabelaDaSecao({ secao, celulas, ...estado }) {
  const daSecao = celulas.filter((c) => c.secao === secao);
  const linhas = [...new Set(daSecao.map((c) => c.grupo))];
  const colunas = [...new Set(daSecao.map(tituloDaColuna))];
  return (
    <div className={CLASSE_MOLDURA_DA_TABELA}>
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="bg-[var(--pp-bg)]">
            <th className={CLASSE_TITULO_DE_COLUNA}>{secao === "Itens" ? "Item" : "Pagamento"}</th>
            {colunas.map((coluna) => <th key={coluna} className={CLASSE_TITULO_DE_COLUNA}>{coluna}</th>)}
          </tr>
        </thead>
        <tbody>
          {linhas.map((grupo) => (
            <tr key={grupo} className="border-t border-[var(--pp-border)] align-top">
              <td className="whitespace-nowrap px-2 py-1 font-semibold text-[var(--pp-text)]">{grupo}</td>
              {colunas.map((coluna) => {
                const cel = daSecao.find((c) => c.grupo === grupo && tituloDaColuna(c) === coluna);
                return <td key={coluna} className="px-1 py-1">{cel ? celulaDoEstado(cel, estado) : null}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Empresa, Nota, Cliente, Totais...: lista de campos com rótulo.
function ListaDaSecao({ secao, celulas: todasAsCelulas, ...estado }) {
  const daSecao = todasAsCelulas.filter((c) => c.secao === secao);
  return (
    <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
      {daSecao.map((cel) => {
        const prefixo = GRUPOS_DISPENSAM_PREFIXO.includes(cel.grupo) ? "" : `${cel.grupo} · `;
        const mensagemDeErro = estado.erros[cel.caminho];
        return (
          <label key={cel.caminho} className="block min-w-0">
            <span className={CLASSE_ROTULO_MINUSCULO}>{prefixo}{cel.rotulo}</span>
            {celulaDoEstado(cel, estado)}
            {mensagemDeErro && <span className={`mt-0.5 block text-xs font-semibold ${CLASSE_COR_ERRO}`}>{mensagemDeErro}</span>}
          </label>
        );
      })}
    </div>
  );
}

export function AbaDeCampos(props) {
  const secoes = Array.from(new Set(props.celulas.map((celula) => celula.secao)));
  return (
    <div className="mt-2 space-y-3" data-testid="manutencao-campos">
      {secoes.map((secao) => (
        <section key={secao}>
          <p className={`mb-1 ${CLASSE_ROTULO_MINUSCULO}`}>{secao}</p>
          {SECOES_EM_TABELA.includes(secao) ? <TabelaDaSecao secao={secao} {...props} /> : <ListaDaSecao secao={secao} {...props} />}
        </section>
      ))}
    </div>
  );
}
