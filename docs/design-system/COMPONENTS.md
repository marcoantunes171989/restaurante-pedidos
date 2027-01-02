# Componentes

Procure aqui antes de criar. Se não existir, proponha o componente comum em vez de resolver só na tela.

## Comuns

| Necessidade | Componente | Arquivo |
|---|---|---|
| Botão | `PrimeButton` (`blue`, `destaque`, `ghost`, `danger`) | `components/Prime.jsx` |
| Botão só com ícone | `BotaoIcone`, com `aria-label` | `components/Prime.jsx` |
| Campo, lista, dinheiro | `CampoTexto`, `CampoSelect`, `CampoMoeda`, `CampoRotulado` | `components/Prime.jsx` |
| CPF e CNPJ | `CampoDocumentoFiscal` | `components/CampoDocumentoFiscal.jsx` |
| Escolha única curta | `Segmentado` | `components/Prime.jsx` |
| Ligar e desligar | `ChaveSituacao`, `CampoSimNao` | `components/admin/` |
| Cabeçalho de página | `PageHeader` | `components/Prime.jsx` |
| Busca e filtros de lista | `BarraDaLista`, `CampoBusca`, `FiltroContado`, `MaisFiltros` | `components/Lista.jsx` |
| Período | `FiltroPeriodo` | `components/FiltroPeriodo.jsx` |
| Linha, situação e ação | `CLASSE_LISTA`, `CLASSE_LINHA`, `Situacao`, `AcaoDaLinha` | `components/Lista.jsx` |
| Tabela | `<table className="pp-tabela">` dentro de `overflow-x-auto` | `index.css` |
| Páginas | `Paginacao`, `Paginador` | `components/Paginacao.jsx`, `graficos/Graficos.jsx` |
| Cartão e indicador | `Cartao`, `Indicador`, `GradeIndicadores` | `components/graficos/Graficos.jsx` |
| Gráfico | `GraficoColunas`, `Ranking`, `Minigrafico` | `components/graficos/Graficos.jsx` |
| Janela | `ModalCentral`; formulário e confirmação: `PrimeModal` | `components/ModalCentral.jsx`, `Prime.jsx` |
| Vazio e espera | `EmptyState`, `CarregandoTexto`, `Carregando` | `components/Estados.jsx`, `graficos/Graficos.jsx` |
| Erro | `AvisoErro` | `components/graficos/Graficos.jsx` |
| Ícone | `lucide-react`, contorno, 16 px ao lado de texto | |

## Visual de referência

Ficam em `src/components/painel/`. Toda tela redesenhada usa estas peças.

| Peça | O que é | Arquivo |
|---|---|---|
| `Tela` | Moldura: título, troca de tela e ações | `Pecas.jsx` |
| `Faixas` | Números do topo que filtram | `Pecas.jsx` |
| `Quadro` | Quadro com busca, Excel e PDF | `Pecas.jsx` |
| `Linha`, `Itens`, `Pares`, `VerMais` | Lista e seus detalhes | `Pecas.jsx` |
| `Detalhe` | Detalhe ao lado da lista | `Pecas.jsx` |
| `Alerta` | Aviso com a ação que resolve | `Pecas.jsx` |
| `Campo`, `Chave`, `Escolhas` | Formulário | `Pecas.jsx` |
| `CampoReais`, `Excluir`, `AvisoGeral`, `Foto` | Cadastro | `PecasDeCadastro.jsx` |
| `Pagina`, `Botao`, `Aviso` | Moldura simples, botão e retorno de ação | `Pagina.jsx` |
| `Cartao`, `Mudanca`, `ListaDeBarras` | Quadro de número e comparação | `Cartao.jsx` |
| `GraficoBarras` | Barras com destaque na escolhida | `GraficoBarras.jsx` |
| `Pesquisa`, `Alternar`, `Filtro`, `BotoesDeExportar` | Tabela com busca, filtro, ordem e exportação | `Pesquisa.jsx` |
| `exportarLista`, `useAosPoucos` | Exportar e mostrar aos poucos | `lista.js` |
| Dinheiro, percentual, datas e duração | Textos dos números | `valores.js`, `formatos.js` |

Estilos em `painel/estilos/`, nesta ordem: `base` (`dp-`), `pesquisa` (`rs-`), `formulario` (`wz-`), `quadro` (`op-`) e
`cadastro` (`ge-`). O que serve a uma tela só fica no CSS dela.

## Regras

**Botões.** Uma ação principal por tela, em petróleo. Secundária em `ghost`. Vermelho só para excluir, cancelar ou
suspender. Durante a gravação, `carregando`, que também evita clique duplo.

**Formulários.** Rótulo acima do campo, obrigatório identificado, erro junto do campo, campos agrupados por assunto,
Cancelar e Salvar no rodapé.

**Tabelas e listas.** Dinheiro à direita, em reais (`R$ 1.234,56`); data em `dd/mm/aaaa`. No celular, a linha vira cartão ou
quebra; nenhuma informação importante some.

**Cartões.** Título, número principal e um apoio curto. Sem repetir a mesma informação na tela.

**Janelas e detalhe ao lado.**

| Situação | Usar |
|---|---|
| Consultar um item sem perder a lista | Detalhe ao lado |
| Cadastrar, editar, confirmar | `PrimeModal` |
| Conteúdo longo ou com várias seções | `ModalCentral` amplo; tela cheia no celular |

Toda janela tem título, fechar, Esc, foco preso e ações no rodapé. Ação sem volta pede confirmação. Operação complexa não
cabe em janela pequena.

**Ícones.** Lucide em contorno, na cor do texto. Sem emoji e sem outra biblioteca. O menu lateral não leva ícones.
