// Dados de exemplo e catálogos fixos do app: valem só quando o Supabase está
// fora do ar (modo offline) ou como sugestão inicial nas telas de cadastro.
// Em produção, pedidos, mesas, formas de pagamento e clientes vêm do banco.

// ── Modo offline: catálogo, pedidos, acessos, cargos e usuários de exemplo ──
export const PRODUTOS_EXEMPLO = [
  {
    id: 1,
    name: "Risoto de Filé Mignon",
    category: "Pratos principais",
    price: 58.9,
    cost: 31.2,
    active: true,
    time: "25-35 min",
    description: "Arroz arbóreo, filé em tiras, parmesão e toque de vinho branco.",
    badge: "Mais pedido",
    imageUrl: "https://images.unsplash.com/photo-1476124369491-e7addf5db371?auto=format&fit=crop&w=900&q=80",
    ingredients: ["Arroz arbóreo", "Filé mignon", "Parmesão", "Vinho branco", "Manteiga", "Caldo especial"],
  },
  {
    id: 2,
    name: "Parmegiana Executivo",
    category: "Pratos principais",
    price: 46.5,
    cost: 24.8,
    active: true,
    time: "20-30 min",
    description: "Filé empanado, molho artesanal, queijo gratinado, arroz e fritas.",
    badge: "Clássico",
    imageUrl: "https://images.unsplash.com/photo-1632778149955-e80f8ceca2e8?auto=format&fit=crop&w=900&q=80",
    ingredients: ["Filé empanado", "Molho de tomate", "Muçarela", "Arroz", "Batata frita", "Orégano"],
  },
  {
    id: 3,
    name: "Burger Artesanal",
    category: "Lanches",
    price: 34.9,
    cost: 17.6,
    active: true,
    time: "15-25 min",
    description: "Blend bovino, cheddar, bacon, cebola caramelizada e molho da casa.",
    badge: "Novo",
    imageUrl: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80",
    ingredients: ["Pão brioche", "Blend bovino", "Cheddar", "Bacon", "Cebola caramelizada", "Molho da casa"],
  },
  {
    id: 4,
    name: "Salada Mediterrânea",
    category: "Entradas",
    price: 29.9,
    cost: 12.4,
    active: true,
    time: "10-15 min",
    description: "Mix de folhas, tomate cereja, queijo branco, azeitonas e azeite especial.",
    badge: "Leve",
    imageUrl: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=80",
    ingredients: ["Alface", "Rúcula", "Tomate cereja", "Queijo branco", "Azeitonas", "Azeite especial"],
  },
  {
    id: 5,
    name: "Suco Natural 500ml",
    category: "Bebidas",
    price: 12.9,
    cost: 4.1,
    active: true,
    time: "5-10 min",
    description: "Laranja, limão, abacaxi, maracujá ou morango.",
    badge: "Natural",
    imageUrl: "https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=900&q=80",
    ingredients: ["Fruta natural", "Água filtrada", "Gelo", "Açúcar opcional"],
  },
  {
    id: 6,
    name: "Pudim da Casa",
    category: "Sobremesas",
    price: 17.9,
    cost: 6.7,
    active: true,
    time: "5-10 min",
    description: "Pudim cremoso com calda de caramelo artesanal.",
    badge: "Especial",
    imageUrl: "https://images.unsplash.com/photo-1551024506-0bccd828d307?auto=format&fit=crop&w=900&q=80",
    ingredients: ["Leite condensado", "Leite", "Ovos", "Calda de caramelo"],
  },
];

export const PEDIDOS_EXEMPLO = [
  {
    id: "PED-1024",
    table: "Mesa 07",
    command: "CMD-000245",
    status: "preparing",
    paymentStatus: "open",
    createdAt: "14:12",
    items: [
      {
        name: "Parmegiana Executivo",
        quantity: 1,
        price: 46.5,
        selectedIngredients: ["Filé empanado", "Molho de tomate", "Muçarela", "Arroz", "Batata frita"],
        removedIngredients: ["Orégano"],
        extraIngredients: [],
        observation: "Sem cebola",
      },
      {
        name: "Suco Natural 500ml",
        quantity: 2,
        price: 12.9,
        selectedIngredients: ["Fruta natural", "Água filtrada", "Gelo"],
        removedIngredients: ["Açúcar opcional"],
        extraIngredients: [],
        observation: "Laranja",
      },
    ],
  },
  {
    id: "PED-1025",
    table: "Mesa 03",
    command: "CMD-000188",
    status: "received",
    paymentStatus: "open",
    createdAt: "14:16",
    items: [
      {
        name: "Burger Artesanal",
        quantity: 1,
        price: 34.9,
        selectedIngredients: ["Pão brioche", "Blend bovino", "Cheddar", "Bacon", "Cebola caramelizada", "Molho da casa"],
        removedIngredients: [],
        extraIngredients: [],
        observation: "Ao ponto",
      },
    ],
  },
  {
    id: "PED-1026",
    table: "Mesa 12",
    command: "CMD-000301",
    status: "ready",
    paymentStatus: "open",
    createdAt: "14:04",
    items: [
      {
        name: "Risoto de Filé Mignon",
        quantity: 1,
        price: 58.9,
        selectedIngredients: ["Arroz arbóreo", "Filé mignon", "Parmesão"],
        removedIngredients: [],
        extraIngredients: [],
        observation: "",
      },
      {
        name: "Pudim da Casa",
        quantity: 1,
        price: 17.9,
        selectedIngredients: ["Leite condensado", "Leite", "Ovos", "Calda de caramelo"],
        removedIngredients: [],
        extraIngredients: [],
        observation: "",
      },
    ],
  },
];

export const CATEGORIAS_PADRAO = ["Entradas", "Pratos principais", "Lanches", "Bebidas", "Sobremesas"];

export const ACESSOS_PADRAO = [
  {
    id: "tablet",
    label: "Tablet do cliente",
    desc: "Pedido, comanda e solicitação de conta",
    type: "Operacional",
    active: true,
  },
  {
    id: "kitchen",
    label: "Cozinha",
    desc: "Pedidos recebidos, preparo e finalização",
    type: "Operacional",
    active: true,
  },
  {
    id: "panel",
    label: "Painel público",
    desc: "Acompanhamento dos pedidos",
    type: "Visualização",
    active: true,
  },
  {
    id: "cashier",
    label: "Pagamento",
    desc: "Conta da mesa e fechamento",
    type: "Financeiro",
    active: true,
  },
  {
    id: "admin",
    label: "Administrativo",
    desc: "Produtos, preços, usuários e permissões",
    type: "Gestão",
    active: true,
  },
];

export const CARGOS_INICIAIS = [
  { id: 1, nome: "Gestor", descricao: "Administração geral da empresa", active: true },
  { id: 2, nome: "Operador", descricao: "Operação geral do sistema", active: true },
  { id: 3, nome: "Caixa", descricao: "Financeiro e fechamento de contas", active: true },
  { id: 4, nome: "Cozinha", descricao: "Produção e preparo dos pedidos", active: true },
  { id: 5, nome: "Garçom", descricao: "Atendimento e comandas das mesas", active: true },
  { id: 6, nome: "Painel", descricao: "Exibição do painel de pedidos", active: true },
  { id: 7, nome: "Cliente", descricao: "Acesso ao tablet/cardápio", active: true },
];

export const USUARIOS_INICIAIS = [
  {
    id: 1,
    name: "Administrador",
    email: "admin@restaurante.com",
    password: "123456",
    role: "Gestor",
    active: true,
    accessIds: ["tablet", "kitchen", "panel", "cashier", "admin"],
    superAdmin: true,
  },
  {
    id: 2,
    name: "Tablet Mesa",
    email: "tablet@restaurante.com",
    password: "123456",
    role: "Cliente",
    active: true,
    accessIds: ["tablet", "panel"],
  },
  {
    id: 3,
    name: "Equipe Cozinha",
    email: "cozinha@restaurante.com",
    password: "123456",
    role: "Produção",
    active: true,
    accessIds: ["kitchen"],
  },
  {
    id: 4,
    name: "Painel TV",
    email: "painel@restaurante.com",
    password: "123456",
    role: "Painel",
    active: true,
    accessIds: ["panel"],
  },
  {
    id: 5,
    name: "Caixa",
    email: "caixa@restaurante.com",
    password: "123456",
    role: "Financeiro",
    active: true,
    accessIds: ["cashier"],
  },
];

// ── Cadastro de produtos ──

// Tempos de preparo padronizados: aparecem iguais em todas as telas (tablet, cozinha etc.).
export const TEMPOS_PREPARO = ["5-10 min", "10-15 min", "15-20 min", "20-30 min", "25-35 min", "35-45 min", "45-60 min", "Mais de 60 min"];

// Tipos de produto da aba "Opções" (personalização inteligente).
export const TIPOS_PRODUTO = [
  { id: "lanche", nome: "Lanche" },
  { id: "pizza", nome: "Pizza" },
  { id: "bebida", nome: "Bebida" },
  { id: "sobremesa", nome: "Sobremesa / Açaí" },
  { id: "salada", nome: "Salada" },
  { id: "combo", nome: "Combo" },
  { id: "prato", nome: "Prato" },
  { id: "outro", nome: "Outro" },
];

// O tipo é deduzido pelo NOME da categoria (único sinal disponível).
const REGRAS_TIPO_PRODUTO = [
  ["pizza", /pizza/],
  ["lanche", /lanche|burg|hamb|x-|sandu|hot ?dog|cachorro/],
  ["bebida", /bebida|suco|refri|drink|cerveja|água|agua|chopp|vinho/],
  ["sobremesa", /aça|aca|sorvete|sobremesa|doce|milk ?shake|milkshake/],
  ["salada", /salada/],
  ["combo", /combo/],
  ["prato", /prato|executivo|refei/],
];
export function detectarTipoProduto(categoriaNome = "") {
  const texto = String(categoriaNome).toLowerCase();
  const regra = REGRAS_TIPO_PRODUTO.find(([, padrao]) => padrao.test(texto));
  return regra ? regra[0] : "outro";
}

// Sugestões de grupos de opções por tipo. Cada grupo traz nome, obrigatório,
// mínimo/máximo e as opções { nome, precoDelta }; o acréscimo começa em 0 e o
// administrador ajusta o preço depois.
export const PRESETS_OPCOES = {
  lanche: [
    {
      nome: "Ponto da carne",
      obrigatorio: true,
      minSelect: 1,
      maxSelect: 1,
      opcoes: [
        { nome: "Mal passada", precoDelta: 0 },
        { nome: "Ao ponto", precoDelta: 0 },
        { nome: "Bem passada", precoDelta: 0 },
      ],
    },
    {
      nome: "Adicionais da casa",
      obrigatorio: false,
      minSelect: 0,
      maxSelect: 5,
      opcoes: [
        { nome: "Bacon", precoDelta: 0 },
        { nome: "Queijo extra", precoDelta: 0 },
        { nome: "Ovo", precoDelta: 0 },
        { nome: "Cheddar", precoDelta: 0 },
      ],
    },
  ],
  pizza: [
    {
      nome: "Número de fatias",
      obrigatorio: true,
      minSelect: 1,
      maxSelect: 1,
      opcoes: [
        { nome: "4 fatias", precoDelta: 0 },
        { nome: "6 fatias", precoDelta: 0 },
        { nome: "8 fatias", precoDelta: 0 },
        { nome: "10 fatias", precoDelta: 0 },
      ],
    },
    {
      nome: "Borda",
      obrigatorio: false,
      minSelect: 0,
      maxSelect: 1,
      opcoes: [
        { nome: "Sem borda", precoDelta: 0 },
        { nome: "Catupiry", precoDelta: 0 },
        { nome: "Cheddar", precoDelta: 0 },
        { nome: "Chocolate", precoDelta: 0 },
      ],
    },
  ],
  bebida: [
    {
      nome: "Tamanho",
      obrigatorio: true,
      minSelect: 1,
      maxSelect: 1,
      opcoes: [
        { nome: "300ml", precoDelta: 0 },
        { nome: "500ml", precoDelta: 0 },
        { nome: "1L", precoDelta: 0 },
      ],
    },
    {
      nome: "Gelo",
      obrigatorio: false,
      minSelect: 0,
      maxSelect: 1,
      opcoes: [
        { nome: "Com gelo", precoDelta: 0 },
        { nome: "Sem gelo", precoDelta: 0 },
      ],
    },
    {
      nome: "Limão",
      obrigatorio: false,
      minSelect: 0,
      maxSelect: 1,
      opcoes: [
        { nome: "Com limão", precoDelta: 0 },
        { nome: "Sem limão", precoDelta: 0 },
      ],
    },
  ],
  sobremesa: [
    {
      nome: "Tamanho",
      obrigatorio: true,
      minSelect: 1,
      maxSelect: 1,
      opcoes: [
        { nome: "300ml", precoDelta: 0 },
        { nome: "500ml", precoDelta: 0 },
        { nome: "700ml", precoDelta: 0 },
      ],
    },
    {
      nome: "Acompanhamentos",
      obrigatorio: false,
      minSelect: 0,
      maxSelect: 5,
      opcoes: [
        { nome: "Granola", precoDelta: 0 },
        { nome: "Leite condensado", precoDelta: 0 },
        { nome: "Banana", precoDelta: 0 },
        { nome: "Morango", precoDelta: 0 },
        { nome: "Paçoca", precoDelta: 0 },
      ],
    },
  ],
  salada: [
    {
      nome: "Molho",
      obrigatorio: true,
      minSelect: 1,
      maxSelect: 1,
      opcoes: [
        { nome: "Azeite e limão", precoDelta: 0 },
        { nome: "Balsâmico", precoDelta: 0 },
        { nome: "Iogurte", precoDelta: 0 },
        { nome: "Sem molho", precoDelta: 0 },
      ],
    },
    {
      nome: "Proteína",
      obrigatorio: false,
      minSelect: 0,
      maxSelect: 1,
      opcoes: [
        { nome: "Frango grelhado", precoDelta: 0 },
        { nome: "Atum", precoDelta: 0 },
        { nome: "Sem proteína", precoDelta: 0 },
      ],
    },
  ],
  combo: [
    {
      nome: "Bebida do combo",
      obrigatorio: true,
      minSelect: 1,
      maxSelect: 1,
      opcoes: [
        { nome: "Refrigerante", precoDelta: 0 },
        { nome: "Suco", precoDelta: 0 },
        { nome: "Água", precoDelta: 0 },
      ],
    },
  ],
  prato: [
    {
      nome: "Acompanhamento",
      obrigatorio: true,
      minSelect: 1,
      maxSelect: 1,
      opcoes: [
        { nome: "Arroz e feijão", precoDelta: 0 },
        { nome: "Salada", precoDelta: 0 },
        { nome: "Fritas", precoDelta: 0 },
      ],
    },
  ],
  outro: [],
};

// ── Acompanhamento no tablet ──

// Rótulos exibidos no TABLET (mesmos estágios da cozinha, em linguagem mais
// amigável para o cliente acompanhar).
export const STATUS_TABLET_LABEL = {
  received: "Na fila - Aguardando",
  preparing: "Em produção - Preparando",
  ready: "Pronto para Retirar - Finalizado",
  delivered: "Pedido Entregue",
  cancelled: "Cancelado",
};
