// FAQ, dispositivos, benefícios, segmentos e métricas.
import { moldeCabecalho, moldeCartao, moldeDuvida } from "./moldes";

const CABECALHO_FAQ = moldeCabecalho(
  "Perguntas frequentes",
  "Tudo o que você precisa saber",
  "antes da apresentação.",
  "Se a sua dúvida não estiver aqui, fale com um consultor e conte como funciona a sua operação.",
);

export const FAQ = {
  ...CABECALHO_FAQ,
  itens: [
    moldeDuvida(
      "Para quais tipos de negócio o Pedido Prime é indicado?",
      "A plataforma atende operações gastronômicas como restaurantes, bares, hamburguerias, pizzarias e cafeterias. A configuração é definida conforme o modelo de atendimento, os setores e a rotina de cada negócio.",
    ),
    moldeDuvida(
      "O sistema funciona em celular, tablet e computador?",
      "Sim. O Pedido Prime é uma plataforma web em nuvem e pode ser acessado em smartphones, tablets e computadores compatíveis, permitindo conectar salão, produção, caixa e gestão.",
    ),
    moldeDuvida(
      "É possível trabalhar com mesas, comandas e balcão?",
      "Sim. A operação contempla pedidos por mesa, comanda e balcão, além de recursos de PDV, transferência de mesa, separação de itens e fechamento de conta.",
    ),
    moldeDuvida(
      "Os pedidos podem ser separados entre cozinha e bar?",
      "Sim. Produtos podem ser vinculados a setores de produção, permitindo organizar filas de cozinha e bar e direcionar impressões para cada setor configurado.",
    ),
    moldeDuvida(
      "O Pedido Prime possui cardápio digital e QR Code?",
      "Sim. O projeto inclui cardápio público, acesso por QR Code e experiências para tablet e smartphone, integradas ao fluxo de pedidos do estabelecimento.",
    ),
    moldeDuvida(
      "O Pedido Prime emite nota fiscal?",
      "O sistema tem módulo de NFC-e e NF-e, ativado por empresa depois da configuração fiscal (certificado digital, dados do emitente e testes em homologação). Com a emissão ativada, a nota sai a partir da venda. O módulo também inclui cancelamento, guarda dos XMLs e contingência da NFC-e se a SEFAZ estiver fora do ar. Nesta fase, a NF-e é voltada a estabelecimentos de São Paulo.",
    ),
    moldeDuvida(
      "Há integração com iFood?",
      "Está em desenvolvimento e chega em breve. Fale com um consultor para saber mais.",
    ),
    moldeDuvida(
      "O cliente vai poder pedir pelo WhatsApp?",
      "Sim, em breve. Estamos lançando um atendente com IA no WhatsApp do estabelecimento: o cliente conversa, tira dúvidas sobre o cardápio e faz o pedido, que é conferido pelo sistema e enviado para a operação. Ele também recebe avisos do andamento do pedido.",
    ),
    moldeDuvida(
      "Há recursos para relacionamento e fidelização?",
      "Sim. A plataforma reúne cadastro e histórico de clientes, CRM, promoções, cupons e programa de fidelidade com regras de pontos e recompensas.",
    ),
    moldeDuvida(
      "Como funcionam implantação, suporte e valores?",
      "A equipe realiza uma apresentação inicial para entender estrutura, quantidade de pontos de atendimento, setores e recursos necessários. A partir desse diagnóstico, orienta a configuração, implantação e proposta comercial mais adequadas.",
    ),
  ],
};
// Dispositivos em que a operação roda: cabeçalho da seção e a lista.
const CABECALHO_DISPOSITIVOS = moldeCabecalho(
  "Acesso em qualquer dispositivo",
  "Do salão ao escritório,",
  "tudo conectado.",
  "O Pedido Prime roda no navegador, em nuvem. A mesma operação aparece no computador do caixa, no tablet da cozinha e no celular do cliente.",
);

export const DISPOSITIVOS = {
  ...CABECALHO_DISPOSITIVOS,
  itens: [
    { label: "Smartphone", icon: "smartphone", detalhe: "Cardápio do cliente e operação" },
    { label: "Tablet", icon: "tablet", detalhe: "Pedido na mesa e cozinha" },
    { label: "Computador", icon: "laptop", detalhe: "Venda PDV e gestão" },
    { label: "Painel de cozinha", icon: "chefHat", detalhe: "Fila por setor em tempo real" },
  ],
};

const SELO_DOS_BENEFICIOS = "Gestão com informação real";
// Aqui o selo se chama `eyebrow`, e não `badge`: é o nome que o componente lê.
export const BENEFICIOS = {
  desc: "Cada pedido alimenta o caixa, o estoque e os indicadores. O dashboard mostra o que está pendente agora e o resultado do período.",
  eyebrow: SELO_DOS_BENEFICIOS,
  titulo: "Menos rotina,",
  tituloAccent: "mais controle.",
  itens: [
    moldeCartao("zap", "Pedido no setor certo", "Cada item vai para a cozinha ou para o bar assim que o pedido é feito."),
    moldeCartao("trendingDown", "Estoque sob controle", "A baixa acontece na venda e o sistema avisa quando um produto fica abaixo do mínimo."),
    moldeCartao(
      "trendingUp",
      "Caixa sem retrabalho",
      "Conta da mesa, divisão de pagamento, taxa de serviço, cupons e fechamento do turno no mesmo lugar.",
    ),
    moldeCartao("lineChart", "Decisões com dados", "Faturamento, ticket médio, produtos que mais vendem e prioridades do dia no dashboard."),
  ],
};

export const SEGMENTOS = moldeCabecalho(
  "Feito para quem vive a gastronomia",
  "Restaurantes, bares,",
  "cafeterias e pizzarias.",
  "Do cardápio que o cliente abre no celular até a fila da cozinha, tudo é a mesma plataforma.",
);

// Só o que existe de fato no código; nada de números comerciais.
const ITENS_DAS_METRICAS = [
    moldeCartao("store", "Mesa, comanda e balcão", "Pedidos por QR Code, tablet, PDV e cardápio externo."),
    moldeCartao("receipt", "Produção por setor", "Fila de cozinha e de bar, com impressão por setor."),
    moldeCartao("activity", "Tempo real", "Novos pedidos e status aparecem sem atualizar a tela."),
    moldeCartao("headset", "Atendimento consultivo", "Pelo WhatsApp, de segunda a sexta, das 9h às 18h."),
];
export const METRICAS = { itens: ITENS_DAS_METRICAS };

