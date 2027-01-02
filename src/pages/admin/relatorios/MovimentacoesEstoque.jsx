import { useState } from "react";
import ModalCentral from "../../../components/ModalCentral.jsx";
import { AvisoErro, Carregando, Vazio } from "../../../components/graficos/Graficos.jsx";
import {
  TIPOS_MOVIMENTO, ajustarEstoque, buscarMovimentos, dataHora, intervaloIso, justificativaDoMovimento, mensagemDoHistorico, todasAsLinhas, variacaoDoMovimento,
} from "../../../lib/relatorios/historicos.js";
import { inteiro, quantidade } from "../../../components/painel/valores.js";
import { abrirPdf, baixarExcel } from "../../../components/painel/exportar.js";
import { plural } from "../../../components/painel/formatos.js";
import Pesquisa from "../../../components/painel/Pesquisa.jsx";
import { useConsulta } from "./useConsulta.js";
import { PrimeButton } from "../../../components/Prime.jsx";

const CAMPO = "h-11 w-full min-w-0 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] text-[var(--pp-text)] outline-none focus:border-[#012E46]";
const PRIMEIRAS = 20;
const A_CADA_VEZ = 40;
const tipoDoMovimento = (m) => TIPOS_MOVIMENTO[m.tipo] || m.tipo;

const COLUNAS = [
  { id: "produto", titulo: "Produto" }, { id: "quando", titulo: "Quando", de: (m) => dataHora(m.quando) }, { id: "tipo", titulo: "Tipo", de: tipoDoMovimento },
  { id: "movimento", titulo: "Quantidade", tipo: "sinal", de: variacaoDoMovimento, forte: true }, { id: "antes", titulo: "Antes", tipo: "quantidade", de: (m) => Number(m.antes) || 0, soExcel: true },
  { id: "depois", titulo: "Ficou com", tipo: "quantidade", de: (m) => Number(m.depois) || 0 }, { id: "motivo", titulo: "Motivo", de: justificativaDoMovimento, largo: true }, { id: "usuario", titulo: "Quem" },
];

/** Linha a linha do estoque: venda (com pedido e nota), ajuste e cadastro. `abas`: a troca para a situação do estoque. */
export default function MovimentacoesEstoque({ supabase, lojaId, lojaNome = "", products = [], periodo, ini, fim, datas = "", abas, onAjustado }) {
  const [produtoId, setProdutoId] = useState("");
  const [tipo, setTipo] = useState("");
  const [quantas, setQuantas] = useState(PRIMEIRAS);
  const [ajustando, setAjustando] = useState(false);

  const daLoja = products.filter((p) => p.lojaId == null || p.lojaId === lojaId).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const filtro = () => ({ lojaId, ...intervaloIso(periodo, ini, fim), produtoId: produtoId ? Number(produtoId) : null, tipo });
  const { dados, erro, carregando, atualizar } = useConsulta(
    () => (lojaId == null ? Promise.resolve(null) : buscarMovimentos(supabase, { ...filtro(), porPagina: quantas })),
    JSON.stringify([lojaId, periodo, ini, fim, produtoId, tipo, quantas]),
  );

  async function exportar(formato) {
    const linhas = await todasAsLinhas((p) => buscarMovimentos(supabase, { ...filtro(), ...p }));
    const produto = daLoja.find((p) => String(p.id) === String(produtoId));
    const pares = [["Período", datas], ...(produto ? [["Produto", produto.name]] : []), ...(tipo ? [["Tipo", TIPOS_MOVIMENTO[tipo]]] : []), ["Encontradas", plural(linhas.length, ["movimentação", "movimentações"])]];
    if (formato === "PDF") return abrirPdf({ titulo: "Movimentações de estoque", loja: lojaNome, pares, colunas: COLUNAS, linhas });
    return baixarExcel("Movimentações de estoque", [{ nome: "Movimentações", colunas: COLUNAS, linhas }], [["Empresa", lojaNome], ...pares]);
  }

  if (lojaId == null) return <Vazio titulo="Escolha uma empresa." dica="As movimentações são consultadas por estabelecimento." />;
  if (erro || dados?.ausente || !dados) {
    return (
      <section className="dp-cartao rs-pesquisa">
        <div className="rs-barra">{abas}</div>
        {erro ? <AvisoErro mensagem={mensagemDoHistorico(erro)} onTentar={atualizar} /> : dados ? <Vazio titulo="Movimentações ainda não disponíveis." dica="Elas aparecem depois da atualização do banco de dados." /> : <Carregando rotulo="Carregando as movimentações de estoque…" />}
      </section>
    );
  }

  const linhas = dados.linhas || [];
  const total = Number(dados.total) || 0;
  const filtrar = (mudar) => (v) => { mudar(v); setQuantas(PRIMEIRAS); };

  return (
    <>
      <Pesquisa titulo="Movimentações de estoque" apoio={`${plural(total, ["movimentação", "movimentações"])}: saíram ${quantidade(Number(dados.saidas) || 0)} e entraram ${quantidade(Number(dados.entradas) || 0)} unidades`}
        colunas={COLUNAS} linhas={linhas.map((m) => ({ ...m, usuario: m.usuario || "" }))} exportar={exportar} abas={abas} carregando={carregando}
        acoes={<button type="button" className="rs-bt" onClick={() => setAjustando(true)} disabled={daLoja.length === 0}>Ajustar estoque</button>}
        filtros={[
          { id: "produto", titulo: "Produto", todos: "todos", opcoes: daLoja.map((p) => [String(p.id), p.name]), valor: produtoId, mudar: filtrar(setProdutoId) },
          { id: "tipo", titulo: "Tipo", todos: "todos", opcoes: Object.entries(TIPOS_MOVIMENTO), valor: tipo, mudar: filtrar(setTipo) },
        ]}
        limpar={produtoId || tipo ? () => { setProdutoId(""); setTipo(""); setQuantas(PRIMEIRAS); } : undefined} vazio="Nenhuma movimentação neste filtro. Mude o período, o produto ou o tipo."
        noCelular={(m) => ({ detalhe: `${tipoDoMovimento(m)}, ${dataHora(m.quando)}` })}
        mostrando={`${linhas.length} de ${inteiro(total)}`} verMais={linhas.length < total ? () => setQuantas(quantas + A_CADA_VEZ) : undefined} />
      {ajustando && (
        <AjusteDeEstoque supabase={supabase} produtos={daLoja} produtoInicial={produtoId} onFechar={() => setAjustando(false)}
          onPronto={() => { setAjustando(false); setQuantas(PRIMEIRAS); atualizar(); onAjustado?.(); }} />
      )}
    </>
  );
}

function AjusteDeEstoque({ supabase, produtos, produtoInicial = "", onFechar, onPronto }) {
  const [produtoId, setProdutoId] = useState(produtoInicial);
  const [quantidade, setQuantidade] = useState("");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState(false);
  const produto = produtos.find((p) => String(p.id) === String(produtoId));
  const pronto = !!produto && /^\d+$/.test(quantidade) && motivo.trim().length >= 3;

  async function confirmar() {
    if (!pronto || gravando) return;
    setGravando(true);
    setErro("");
    try {
      await ajustarEstoque(supabase, { produtoId: produto.id, novoEstoque: Number(quantidade), motivo: motivo.trim() });
      onPronto();
    } catch (e) {
      setErro(mensagemDoHistorico(e));
      setGravando(false);
    }
  }

  return (
    <ModalCentral ariaLabel="Ajustar estoque" titulo="Ajustar estoque" subtitulo="Fica registrado com o seu nome." tamanho="md" onFechar={onFechar}
      rodape={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <PrimeButton onClick={onFechar} variante="ghost">Cancelar</PrimeButton>
          <PrimeButton data-testid="ajuste-estoque-confirmar" onClick={confirmar} disabled={!pronto} carregando={gravando}
            >
            {gravando ? "Gravando…" : "Gravar ajuste"}
          </PrimeButton>
        </div>
      )}>
      <label className="block text-[13px] font-semibold text-[var(--pp-text-body)]">Produto
        <select aria-label="Produto do ajuste" value={produtoId} onChange={(e) => setProdutoId(e.target.value)} className={`${CAMPO} mt-1`}>
          <option value="">Escolha o produto</option>
          {produtos.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="block text-[13px] font-semibold text-[var(--pp-text-body)]">Quantidade em estoque agora
        <input aria-label="Nova quantidade" inputMode="numeric" value={quantidade} onChange={(e) => setQuantidade(e.target.value.replace(/\D/g, "").slice(0, 7))} className={`${CAMPO} mt-1`} />
        {produto && <span className="mt-1 block text-xs font-medium text-[var(--pp-text-muted)]">No sistema: {produto.estoque ?? 0}</span>}
      </label>
      <label className="block text-[13px] font-semibold text-[var(--pp-text-body)]">Justificativa
        <textarea aria-label="Justificativa" value={motivo} maxLength={200} rows={3} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: contagem do dia, perda, entrada de mercadoria"
          className="mt-1 w-full rounded-xl border border-[var(--pp-border)] bg-white p-3 text-[13px] text-[var(--pp-text)] outline-none focus:border-[#012E46]" />
      </label>
      {erro && <p role="alert" className="text-xs font-semibold text-[var(--pp-danger)]">{erro}</p>}
    </ModalCentral>
  );
}
