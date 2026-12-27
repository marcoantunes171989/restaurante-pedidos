// ════════════════════════════════════════════════════════════
//  Tela "Como funciona" do grupo Fiscal — conteúdo em dados, para manter em dia.
//  Cada passo aponta para uma TELA do menu (`tela` = id). O teste confere que todo `tela`
//  existe no menu (ADMIN_FISCAL_ITENS ou nas telas gerais citadas); se uma tela mudar de
//  nome ou sumir, o teste quebra em vez de a ajuda ficar errada. Os rótulos mostrados vêm
//  do próprio menu (rotuloDaTela), nunca digitados aqui.
// ════════════════════════════════════════════════════════════

import { ADMIN_FISCAL_ITENS } from "../adminCozinhaNav.js";

// Telas fora do grupo Fiscal que a ajuda cita.
const TELAS_GERAIS = { products: "Produtos" };

/** Rótulo de uma tela, tirado do menu (fonte única). null se a tela não existir. */
export function rotuloDaTela(id) {
  const f = ADMIN_FISCAL_ITENS.find((i) => i.id === id);
  if (f) return f.label;
  return TELAS_GERAIS[id] || null;
}

/** Ids de tela que a ajuda pode citar (para o teste). */
export const TELAS_CITAVEIS = [...ADMIN_FISCAL_ITENS.map((i) => i.id), ...Object.keys(TELAS_GERAIS)];

export const BLOCOS = [
  {
    id: "preparar", numero: 1, titulo: "Preparar a loja", quem: "Administrador da empresa",
    resumo: "Faça uma vez, na ordem. O Painel Fiscal mostra o que ainda falta.",
    passos: [
      { id: "dados", titulo: "Dados da Empresa", texto: "Digite o CNPJ e o sistema busca na Receita a razão social, o endereço e o contato. Complete o que ficou em branco (a Inscrição Estadual vem da SEFAZ do seu estado), confira o regime (CRT) e marque NFC-e e/ou NF-e como habilitadas. Os selos NFC-e e NF-e indicam o que é obrigatório para emitir.", tela: "dados-fiscais-empresa" },
      { id: "tributacao", titulo: "Regras fiscais", texto: "Importe as regras da Biblioteca Fiscal Prime e vincule cada produto a uma regra (NCM, CFOP, CSOSN ou CST, PIS e COFINS).", tela: "config-fiscal" },
      { id: "produtos", titulo: "Cadastro do produto", texto: "No produto, aba Fiscal: origem da mercadoria, unidade e, se o CSOSN for 101, o Crédito do Simples (%).", tela: "products" },
      { id: "emissao", titulo: "Certificado, CSC e séries", texto: "Envie o certificado digital A1, cadastre o CSC e as séries e informe o código fiscal de cada forma de pagamento.", tela: "emissao-fiscal" },
      { id: "ibpt", titulo: "Tributos (IBPT)", texto: "Marque Sim em Integração com a tabela IBPT e informe o token da loja: os tributos aproximados do cupom (Lei 12.741) ficam sempre atualizados.", tela: "tributos-ibpt" },
      { id: "testes", titulo: "Testar sem enviar", texto: "Monte uma nota com uma venda real e veja o que falta, sem enviar nada à SEFAZ.", tela: "testes-fiscais" },
      { id: "ligar", titulo: "Ligar em homologação", texto: "Em Emissão, teste a conexão com a SEFAZ e ligue a emissão em homologação (notas de teste, sem valor fiscal).", tela: "emissao-fiscal" },
    ],
  },
  {
    id: "diario", numero: 2, titulo: "No dia a dia", quem: "Caixa e gerente",
    resumo: "Com a emissão ligada, a venda finalizada no caixa gera a nota sozinha.",
    passos: [
      { id: "painel", titulo: "Acompanhe pelo Painel", texto: "Status geral, notas de hoje, notas com problema e alertas (certificado, contingência, IBPT).", tela: "painel-fiscal" },
      { id: "notas", titulo: "Notas Emitidas", texto: "Imprima, consulte na SEFAZ, corrija e reenvie notas rejeitadas, cancele, envie a carta de correção (NF-e) e transmita as de contingência.", tela: "notas-fiscais" },
      { id: "lista-notas", titulo: "Filtrar e paginar a lista", texto: "Em Notas Emitidas escolha o ambiente (Todos, Produção ou Homologação), o tipo e quantas notas por página (10 a 50). Cada nota abre pelo sinal de + com chave, protocolo e ações. Em XMLs Fiscais, o campo Notas canceladas define se elas entram na lista e no ZIP.", tela: "notas-fiscais" },
      { id: "chave-sefaz", titulo: "Chave de acesso e consulta pública", texto: "Cada nota mostra a chave de acesso em blocos de 4, com Copiar chave e Abrir na SEFAZ. Na NFC-e abre a mesma página do QR Code do cupom; na NF-e abre o Portal Nacional com a chave já preenchida (é só marcar \"Sou humano\" e continuar). A consulta só existe para nota autorizada ou cancelada; em homologação ela mostra nota de teste.", tela: "notas-fiscais" },
      { id: "vendas-sem-nota", titulo: "Venda Balcão (paga sem nota)", texto: "No fechamento, o caixa escolhe Venda Balcão, NFC-e ou NF-e. A venda sem nota (por escolha ou porque a emissão falhou) fica em Fiscal › Venda Balcão: toque em Ver venda para conferir os produtos e em Emitir nota para gerar a NFC-e ou a NF-e. Itens, valores e forma de pagamento são os do caixa e não podem ser alterados. Não duplica: pedido que já tem nota nem aparece. A lei exige documento fiscal na venda: confirme com o contador antes de deixar sem emitir.", tela: "vendas-sem-nota" },
      {
        id: "cancelar-nfce",
        titulo: "Cancelar uma NFC-e",
        texto: "A NFC-e só pode ser cancelada em até 30 minutos da autorização (Ajuste SINIEF 19/16), com a mercadoria ainda não entregue. A tela mostra só as notas que ainda estão no prazo, com a contagem regressiva.",
        tela: "cancelamento-nfce",
      },
      { id: "cancelar-nfe", titulo: "Cancelar uma NF-e", texto: "A NF-e pode ser cancelada em até 24 horas da autorização, se a mercadoria não circulou (Ajuste SINIEF 07/05). Em SP o pedido ainda é aceito até 480 horas, como cancelamento fora do prazo: confirme com o contador. A tela mostra a contagem regressiva.", tela: "cancelamento-nfe" },
      {
        id: "xmls",
        titulo: "Baixar os XMLs",
        texto: "Pesquise os XMLs por período, chave de acesso ou qualquer campo do XML, selecione várias notas e exporte em um ZIP (um arquivo por nota) para o contador.",
        tela: "xmls-fiscais",
      },
      { id: "monitor", titulo: "Monitor SEFAZ", texto: "Mostra NFC-e, NF-e e CT-e de todos os estados (operando, instável ou indisponível), a contingência ativa e o que fazer na UF da sua loja.", tela: "monitor-sefaz" },
      { id: "atualizacoes", titulo: "Atualizações fiscais", texto: "Mostra as mudanças oficiais já conferidas e diz se afetam a sua loja, pelo regime, pelo documento e pelo estado. Nada muda sozinho no sistema.", tela: "atualizacoes-fiscais" },
      { id: "contingencia", titulo: "Se a SEFAZ cair", texto: "A NFC-e entra em contingência e o caixa reenvia sozinho; confira o prazo em Notas Emitidas.", tela: "notas-fiscais" },
    ],
  },
  {
    id: "producao", numero: 3, titulo: "Produção (valor fiscal)", quem: "Administrador, com o contador",
    resumo: "Só depois de a homologação funcionar. O banco confere as condições; nenhum caminho burla.",
    passos: [
      { id: "requisitos", titulo: "O que é exigido", texto: "Certificado válido no cofre, pelo menos uma nota autorizada em homologação para cada documento habilitado, série de produção e, na NFC-e, o CSC de produção.", tela: "emissao-fiscal" },
      { id: "alternar-ambiente", titulo: "Alternar homologação e produção", texto: "No topo de Emissão, o cartão Ambiente de emissão mostra onde as notas saem e troca entre homologação e produção. A troca só acontece depois de você digitar HOMOLOGAÇÃO ou PRODUÇÃO. Para ir à produção o banco ainda exige o que o passo 9 lista; voltar à homologação é sempre livre. Cada ambiente tem a sua numeração.", tela: "emissao-fiscal" },
      { id: "prontidao", titulo: "Conferir a prontidão", texto: "Em Emissão, o cartão Prontidão para PRODUÇÃO lista o que falta (cadastro, certificado, série e CSC de produção, pagamentos, produtos para MEI) e o botão Testar conexão (produção) consulta só o status da SEFAZ de produção.", tela: "emissao-fiscal" },
      { id: "primeira-nota", titulo: "Primeira nota real", texto: "A primeira NFC-e de produção de cada loja tem teto de valor (R$ 30 por padrão): em SP número queimado não se recupera. Venda acima disso continua paga e aparece em Venda Balcão; faça antes uma venda de valor baixo.", tela: "vendas-sem-nota" },
      { id: "ligar-prod", titulo: "Ligar em produção", texto: "Em Emissão, confirme digitando PRODUÇÃO. A partir daí as notas têm valor fiscal: combine antes com o contador.", tela: "emissao-fiscal" },
    ],
  },
  {
    id: "plataforma", numero: 4, titulo: "Central Fiscal (plataforma)", quem: "Super administrador",
    resumo: "Quem administra a plataforma publica as regras e versões que as lojas importam.",
    passos: [
      { id: "central", titulo: "Regras globais", texto: "A Central Fiscal (menu Plataforma) mantém catálogos, regras, versões e modelos por segmento. As lojas só importam: nada que a loja ajusta altera a Central." },
      { id: "cadastros", titulo: "Cadastros de consulta", texto: "NCM, CFOP, ICMS, PIS, COFINS, IPI e CEST usados nas regras.", tela: "fiscal" },
    ],
  },
];

export const GLOSSARIO = [
  { termo: "Homologação", texto: "Ambiente de testes da SEFAZ. As notas não têm valor fiscal." },
  { termo: "CRT", texto: "Regime tributário da empresa: 1 Simples Nacional, 2 Simples com excesso de sublimite, 3 Regime Normal, 4 MEI." },
  { termo: "CSOSN / CST", texto: "Código da tributação do ICMS do produto. CSOSN é do Simples Nacional; CST é do Regime Normal." },
  { termo: "NCM / CFOP", texto: "NCM classifica a mercadoria (8 dígitos). CFOP identifica a operação (ex.: 5102 venda de mercadoria)." },
  { termo: "CSC", texto: "Código de segurança do contribuinte, fornecido pela SEFAZ, usado no QR Code da NFC-e." },
  { termo: "Certificado A1", texto: "Arquivo digital (.pfx) do CNPJ que assina as notas. Tem validade e senha." },
  { termo: "Contingência", texto: "Modo usado quando a SEFAZ está fora do ar: a nota é emitida e enviada depois, dentro do prazo." },
  { termo: "DANFE", texto: "Versão impressa da NF-e (A4). A NFC-e usa o cupom de 80 mm." },
];
