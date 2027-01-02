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

Hoje ficam dentro dos módulos. Serão levados para `src/components/`; até lá, importe de onde estão e não copie.

| Peça | O que é | Arquivo em `src/pages/admin/` |
|---|---|---|
| `Tela` | Moldura: título, troca de tela e ações | `operacao/Pecas.jsx` |
| `Faixas` | Números do topo que filtram | `operacao/Pecas.jsx` |
| `Quadro` | Quadro com busca, Excel e PDF | `operacao/Pecas.jsx` |
| `Linha` | Item de lista com situação e ações | `operacao/Pecas.jsx` |
| `Detalhe` | Detalhe ao lado da lista | `operacao/Pecas.jsx` |
| `Alerta` | Aviso com a ação que resolve | `operacao/Pecas.jsx` |
| `Campo`, `Chave`, `Escolhas` | Formulário | `operacao/Pecas.jsx` |
| `Excluir` | Confirmação de exclusão | `gestao/Pecas.jsx` |
| `Botao`, `Aviso` | Botão e retorno de ação | `whatsapp/Pagina.jsx` |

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
