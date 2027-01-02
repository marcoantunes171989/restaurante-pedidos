// Textos da página, na ordem em que aparecem.
import { moldeDuvida, moldeItem } from "./moldes";

export const NOME_SISTEMA = "Pedido Prime";

export const FOTO_DO_TOPO = "/img/landing/hero-mockup-operacao.webp";

// Cada id aponta para a seção de mesmo id.
export const MENU = [
  { id: "sistema", label: "Como funciona" },
  { id: "recursos", label: "Recursos" },
  { id: "novidades", label: "Novidades" },
  { id: "nota-fiscal", label: "Nota fiscal" },
  { id: "planos", label: "Planos" },
  { id: "duvidas", label: "Dúvidas" },
];

export const TOPO = {
  titulo: "Seu restaurante inteiro em um só sistema",
  desc: "Cardápio, pedidos, cozinha, caixa e gestão trabalhando juntos, do primeiro pedido ao fechamento do dia.",
  apoio: "Funciona em celular, tablet e computador, sem instalar nada.",
};

// Capturas reais das telas, com dados fictícios. `aparelho` escolhe a moldura no landing.css.
const tela = (arquivo, alt, aparelho) => ({ src: `/img/landing/telas/${arquivo}.webp`, alt, aparelho });

export const PASSOS = [
  {
    titulo: "O cliente pede",
    curto: "Cliente",
    texto: "O cardápio abre no celular dele pelo QR Code da mesa, com foto, preço e observação. Também dá para pedir no tablet ou no cardápio externo.",
    tela: tela("cardapio-celular", "Cardápio digital no celular", "celular"),
  },
  {
    titulo: "A cozinha recebe",
    curto: "Cozinha",
    texto: "Cada item vai para o setor certo, cozinha ou bar. A fila mostra o que é novo, o que está em preparo e o que já ficou pronto.",
    tela: tela("cozinha-tablet", "Fila da cozinha no tablet", "tablet"),
  },
  {
    titulo: "O caixa fecha a conta",
    curto: "Caixa",
    texto: "Mesa, comanda, balcão e delivery na mesma tela. Divida a conta, aplique o cupom e receba.",
    tela: tela("pdv-desktop", "Venda PDV no computador", "computador"),
  },
  {
    titulo: "Você acompanha o resultado",
    curto: "Gestão",
    texto: "Quanto vendeu, o que mais saiu e o que precisa de atenção hoje, no computador ou no celular.",
    tela: tela("dashboard-desktop", "Dashboard com as vendas do período", "computador"),
  },
];

// O caminho do pedido: por onde entra, um exemplo fictício e quem recebe.
export const CANAIS = {
  entradas: [
    { nome: "QR Code da mesa" },
    { nome: "Tablet na mesa" },
    { nome: "Cardápio externo" },
    { nome: "WhatsApp com IA" },
    { nome: "Balcão, mesa e comanda" },
    { nome: "iFood", selo: "Em breve" },
  ],
  exemplo: {
    mesa: "Mesa 07",
    itens: [
      { item: "2 Filé ao molho madeira", setor: "Cozinha" },
      { item: "1 Batata rústica", setor: "Cozinha" },
      { item: "2 Suco de laranja", setor: "Bar" },
    ],
    nota: "Cada item é impresso e aparece na fila do próprio setor.",
  },
  saidas: [{ nome: "Cozinha" }, { nome: "Bar" }, { nome: "Painel de pedidos na TV" }, { nome: "Caixa" }, { nome: "Dashboard e relatórios" }],
};

export const RECURSOS = [
  { titulo: "Atendimento", itens: ["Cardápio digital com QR Code", "Pedido por tablet na mesa", "Mesas e comandas com QR Code", "Chamado do garçom pela mesa", "Pedido de conta pelo cliente"] },
  { titulo: "Cozinha e bar", itens: ["Fila separada por setor", "Novo, em preparo e pronto", "Impressão automática por setor", "Painel de pedidos na TV", "Cliente acompanha o pedido"] },
  { titulo: "Caixa", itens: ["Mesa, comanda, balcão e delivery", "Divisão de conta e pagamento parcial", "Juntar e transferir mesas", "Cupons e taxa de serviço", "Sangria, suprimento e fechamento"] },
  { titulo: "Clientes e delivery", itens: ["Cardápio externo com link próprio", "Entrega, retirada e entregadores", "Histórico e segmentos de clientes", "Promoções e cupons", "Fidelidade com pontos"] },
  { titulo: "Gestão", itens: ["Dashboard e análise gerencial", "Relatórios de todas as áreas", "Estoque com aviso de mínimo", "Acesso por função", "Copiloto de gestão, a partir do Profissional"] },
  { titulo: "Financeiro", itens: ["Contas a pagar e a receber", "Fornecedores", "Convênio com empresas", "Histórico de caixa", "Auditoria de recebimentos"] },
];

// `selo` é "Novo" ou "Em breve": mude aqui quando o recurso for liberado para os clientes.
export const NOVIDADE_EM_DESTAQUE = {
  selo: "Novo",
  titulo: "Atendente com IA no WhatsApp",
  desc: "O cliente conversa, tira dúvidas do cardápio e faz o pedido no número da sua loja.",
  itens: ["Pedido montado a partir do seu cardápio", "Preço, horário e opções conferidos pelo sistema", "Avisos do andamento para o cliente", "Sua equipe assume a conversa quando quiser"],
};

// Exemplo fictício, só para mostrar como é a conversa.
export const CONVERSA_DE_EXEMPLO = [
  { de: "cliente", texto: "Oi! Quero um X-Burger da casa e uma batata frita média." },
  { de: "loja", texto: "Anotado: 1 X-Burger da casa com bacon e queijo e 1 batata frita média. É entrega ou retirada?" },
  { de: "cliente", texto: "Retirada. Pode tirar o bacon?" },
  { de: "loja", texto: "Sem bacon, certo. Seu pedido foi para a cozinha e eu aviso quando ficar pronto." },
];

export const NOVIDADES = [
  { selo: "Em breve", ...moldeItem("Pedidos do iFood", "Aceite no próprio caixa e acompanhe junto com os pedidos da loja.") },
  { selo: "Novo", ...moldeItem("Clientes de volta", "Veja quem parou de comprar e envie uma mensagem pronta pelo WhatsApp.") },
  { selo: "Novo", ...moldeItem("Comida por quilo", "O peso da balança Toledo Prix entra direto na comanda, sem digitar.") },
  { selo: "Novo", ...moldeItem("Convênio com empresas", "Limite por empresa e por funcionário, com cobrança em um só fechamento.") },
];

export const NOTA_FISCAL = {
  etapas: [
    moldeItem("Venda recebida", "O pagamento é registrado no PDV: mesa, comanda, balcão ou delivery."),
    moldeItem("Nota emitida", "NFC-e ou NF-e, com contingência da NFC-e se a SEFAZ sair do ar."),
    moldeItem("DANFE e XML guardados", "Imprima, consulte, cancele e baixe os arquivos quando precisar."),
  ],
  itens: ["Cancelamento de NFC-e e NF-e", "Contingência da NFC-e", "Monitor da SEFAZ por estado", "XMLs prontos para o contador", "Tributos aproximados (IBPT)", "Cadastros tributários no sistema"],
  observacao:
    "O módulo é ativado por empresa, depois da configuração fiscal: certificado digital, dados do emitente e testes em homologação. Nesta fase, a NF-e é voltada a estabelecimentos de São Paulo.",
};

export const NEGOCIOS = [
  moldeItem("Restaurante", "Mesas, comandas e conta dividida do jeito que o cliente pedir."),
  moldeItem("Bar", "Comanda para cada cliente e uma fila só para as bebidas."),
  moldeItem("Hamburgueria", "O cliente retira ingredientes e deixa observação em cada item."),
  moldeItem("Pizzaria", "Salão, entrega e retirada no mesmo caixa."),
  moldeItem("Cafeteria", "Venda rápida no balcão e cardápio com foto no celular."),
  moldeItem("Comida por quilo", "Peso da balança direto na comanda e conta fechada na hora."),
];

// Resumo dos planos de src/config/pricing.js (mesmos ids e nomes), sem preço.
export const RESUMO_DOS_PLANOS = {
  start: { desc: "Para começar a digitalizar o atendimento.", itens: ["Cardápio digital online", "QR Code de acesso", "Recebimento de pedidos", "Cadastro de produtos com foto", "Painel administrativo", "Suporte básico"] },
  profissional: { desc: "Para agilizar as mesas e reduzir erros nos pedidos.", itens: ["Tudo do Start", "Pedido por tablet na mesa", "Mesas e comandas com QR Code", "Painel da cozinha", "Copiloto de gestão", "Suporte prioritário"] },
  prime: { desc: "Para ter mais controle e visão da gestão.", itens: ["Tudo do Profissional", "Dashboard e relatórios", "CRM de clientes", "Promoções e destaques", "Controle de permissões", "Treinamento inicial da equipe"] },
  personalizado: { desc: "Para redes, franquias e operações maiores.", itens: ["Multiunidade", "Funções sob medida", "Integrações personalizadas", "Consultoria de implantação", "Treinamento dedicado", "Suporte estratégico"] },
};

export const COMECO = [
  moldeItem("Apresentação", "Você conta como funciona a sua operação e vê o sistema com exemplos do seu tipo de casa."),
  moldeItem("Configuração", "Mesas, setores, produtos, usuários e permissões ficam prontos de acordo com a sua estrutura."),
  moldeItem("Acompanhamento", "A equipe recebe orientação para começar e suporte durante o uso."),
];

// O index.html repete quatro destas perguntas para o Google: ao mudar aqui, mude lá.
export const DUVIDAS = [
  moldeDuvida("Para quais negócios ele serve?", "Restaurantes, bares, hamburguerias, pizzarias e cafeterias. A configuração segue o seu modelo de atendimento, os setores e a rotina."),
  moldeDuvida("Preciso comprar equipamento?", "O sistema roda no navegador de celulares, tablets e computadores compatíveis. O tablet da mesa, se você quiser usar, é comprado pela loja."),
  moldeDuvida("Funciona com mesa, comanda e balcão?", "Sim. Você usa os três ao mesmo tempo, com transferência de mesa, divisão de itens e fechamento de conta."),
  moldeDuvida("Dá para separar pedidos de cozinha e bar?", "Sim. Cada produto pertence a um setor, com fila e impressão próprias."),
  moldeDuvida("Ele emite nota fiscal?", "Sim, com o módulo de NFC-e e NF-e, ativado depois da configuração fiscal da empresa. Nesta fase, a NF-e é voltada a São Paulo."),
  moldeDuvida("O cliente pode pedir pelo WhatsApp?", "Sim. O atendente com IA monta o pedido pelo seu cardápio, e o sistema confere tudo antes de enviar para a cozinha."),
  moldeDuvida("Tem programa de fidelidade?", "Sim. Há cadastro e histórico de clientes, promoções, cupons e pontos com recompensas."),
  moldeDuvida("Tem integração com iFood?", "Está em desenvolvimento e chega em breve."),
  moldeDuvida("Como funcionam implantação, suporte e valores?", "Na apresentação, entendemos a sua estrutura e indicamos a configuração, a implantação e a proposta mais adequadas."),
];
