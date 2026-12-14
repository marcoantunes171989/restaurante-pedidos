// ════════════════════════════════════════════════════════════════
//  Documentação de uso do PDV — fonte única do conteúdo da Central
//  de Ajuda (modal) e do PDF gerado para impressão.
//
//  Regra de manutenção: SEMPRE que a tela do PDV mudar (novo campo,
//  nova regra, novo botão), atualize a seção correspondente aqui e
//  suba PDV_DOC_VERSAO. O cabeçalho da ajuda mostra essa versão, então
//  o operador sabe se está lendo a documentação da tela que está
//  usando. Nada de texto solto espalhado pelos componentes.
//
//  12/12/2026: reescrita para o PDV compacto (lista única "Localizar
//  pedido", abas Conta/Mesa/Pagar, rodapé F1–F12, Nova venda F4, Juntar
//  mesas, Pesagem por comanda, regra da comanda por número). Não usa
//  mais capturas de tela nem ilustrações do PDV antigo.
// ════════════════════════════════════════════════════════════════

import { formatCurrency } from "./pdvHelpers";

/** Versão da documentação — acompanha a versão da tela do PDV. */
export const PDV_DOC_VERSAO = "2026.12.12";
export const PDV_DOC_ATUALIZADO_EM = "12/12/2026";

/**
 * Monta as seções da documentação já contextualizadas com a loja:
 * o texto cita as formas de pagamento realmente cadastradas, se a
 * fidelidade está ligada, quantas mesas existem e a taxa de serviço.
 */
export function secoesDocumentacao(ctx = {}) {
  const {
    formasPagamento = [],
    fidelidadeAtiva = false,
    pontosPorReal = 100,
    valorPorPonto = 0,
    totalMesas = 0,
    taxaServico = 0,
  } = ctx;

  const nomesFormas = formasPagamento.map((f) => f.nome).filter(Boolean);
  const listaFormas = nomesFormas.length
    ? nomesFormas.join(", ")
    : "nenhuma forma cadastrada ainda (cadastre em Administrativo → Formas de Pagamento)";

  return [
    {
      id: "visao-geral",
      titulo: "Visão geral da tela",
      resumo: "O que tem em cada área do PDV.",
      blocos: [
        {
          tipo: "p",
          texto: "O PDV tem três áreas: a lista de pedidos em aberto (Mesa), a conta do pedido escolhido (Conta) e o pagamento (Pagar). No computador elas ficam lado a lado; em tablet e celular viram as abas Conta, Mesa e Pagar, no alto da tela.",
        },
        {
          tipo: "tabela",
          cabecalho: ["Área", "O que faz"],
          linhas: [
            ["Barra superior", "Mostra se o caixa está aberto ou fechado, o botão de abrir/fechar o caixa (F12), as notificações e a ajuda (?). No menu do operador (seu nome) ficam o fundo de troco, as configurações do PDV e Sair."],
            ["Lista de pedidos (Mesa)", "Todos os pedidos em aberto, com busca e filtros Todos, Mesas, Comandas, Balcão e Delivery. Também tem os botões Nova venda balcão (F4) e Pesagem por comanda."],
            ["Conta", "O pedido escolhido: cliente, itens, subtotal, taxa de serviço, total e as ações (Transferir, Pré-conta, Cancelar conta, Desconto, Acréscimo, Cupom, Dividir conta, Receber pagamento)."],
            ["Pagar", "O total a receber e a tela de Receber pagamento."],
            ["Rodapé de atalhos", "F1 a F12 e Esc, sempre no mesmo lugar. Cada botão também funciona com o dedo ou o mouse."],
          ],
        },
        {
          tipo: "dica",
          titulo: "Em tablet e celular",
          texto: "O conteúdo é o mesmo. Se a lista de pedidos não aparece, toque na aba Mesa. Para voltar à conta, toque em Conta.",
        },
      ],
    },

    {
      id: "caixa",
      titulo: "Abrir e fechar o caixa",
      resumo: "O turno começa e termina no próprio PDV.",
      blocos: [
        { tipo: "p", texto: "Enquanto o caixa está fechado, a barra superior mostra “Caixa fechado” e o botão Abrir caixa (F12). Com o turno aberto, o F12 fecha o caixa: isso encerra o turno, não a venda." },
        {
          tipo: "lista",
          itens: [
            "F12: abrir ou fechar o caixa.",
            "F11: sangria / suprimento. Só funciona com o caixa aberto.",
            "O fechamento do caixa usa a mesma tela do administrativo (sessão do caixa).",
          ],
        },
      ],
    },

    {
      id: "localizar",
      titulo: "Localizar pedidos",
      resumo: "Busca por número, mesa, comanda ou cliente.",
      blocos: [
        { tipo: "p", texto: "A lista mostra tudo o que está em aberto. Use os filtros Todos, Mesas, Comandas, Balcão e Delivery (os números ao lado mostram quantos há em cada um) e o campo “Pedido Nº, mesa, comanda ou cliente…” (F2)." },
        {
          tipo: "tabela",
          cabecalho: ["Digite", "O que a busca faz"],
          linhas: [
            ["2, 02 ou 0002", "Acha a comanda 2, a mesa 02 e o Pedido Nº 2. Zeros à esquerda não contam."],
            ["mesa 5", "Só a mesa 05."],
            ["comanda 2, cmd 2 ou ham-2", "Só a comanda 2 (HAM-000002, no caso de uma loja com prefixo HAM)."],
            ["Nome ou telefone do cliente", "Acha o cliente. Números com mais de 4 dígitos (telefone) são tratados como texto."],
            ["Nome de produto ou valor", "Acha a conta que tem o produto lançado ou o valor."],
          ],
        },
        { tipo: "dica", titulo: "Enter", texto: "Com o termo digitado, Enter seleciona a primeira conta que combina. O X limpa a busca." },
        {
          tipo: "p",
          texto: totalMesas > 0
            ? `Hoje esta loja tem ${totalMesas} ${totalMesas === 1 ? "mesa cadastrada" : "mesas cadastradas"}. Para incluir ou remover mesas, vá em Administrativo → Mesas.`
            : "Nenhuma mesa cadastrada ainda. Cadastre em Administrativo → Mesas.",
        },
      ],
    },

    {
      id: "nova-venda",
      titulo: "Nova venda (F4)",
      resumo: "Balcão, Retirada, Delivery ou Mesa, com os produtos ao lado.",
      blocos: [
        {
          tipo: "passos",
          titulo: "Passo a passo",
          itens: [
            "Toque em Nova venda balcão (F4) ou aperte F4.",
            "Escolha o tipo: Balcão, Retirada, Delivery ou Mesa.",
            "Balcão: a comanda do cliente é opcional (Ctrl+M). Mesa: digite o número da mesa. O cliente é sempre opcional (Ctrl+K).",
            "Procure o produto pelo nome ou código e toque nele. Para várias unidades, digite QTD*código (ex.: 3*46) e Enter.",
            "Se precisar, escreva a observação para a cozinha.",
            "Toque em Enviar à cozinha (Ctrl+S) para abrir o pedido, ou em Receber (F9) para pagar na hora.",
          ],
        },
        {
          tipo: "lista",
          titulo: "Detalhes",
          itens: [
            "As categorias ficam numa linha, com rolagem para o lado.",
            "Produto esgotado aparece apagado, marcado como Esgotado.",
            "Produtos com adicionais ou ponto da carne abrem as opções antes de entrar na venda.",
            "Para voltar à lista sem vender, toque em Pedidos abertos.",
          ],
        },
      ],
    },

    {
      id: "comanda",
      titulo: "Comanda: só o número vale",
      resumo: "Digite o número do cartão. O sistema completa o resto.",
      blocos: [
        { tipo: "p", texto: "A comanda é identificada só pelo número, de 1 a 9999. Zeros à esquerda não contam: 2, 02, 0002 e HAM-2 são a mesma comanda, HAM-000002. O prefixo (HAM, no exemplo) é o da loja." },
        {
          tipo: "tabela",
          cabecalho: ["Você digita", "O PDV mostra"],
          linhas: [
            ["2, 0002 ou ham-2", "HAM-000002 · Cadastrada."],
            ["99 (não cadastrada)", "A comanda HAM-000099 não está cadastrada. Confira o cartão ou cadastre em Administrativo → Comandas."],
            ["12345 (mais de 4 dígitos)", "Comanda inválida. Digite o número do cartão (até 4 dígitos)."],
            ["Comanda inativa", "A comanda está inativa. Reative em Administrativo → Comandas."],
          ],
        },
        {
          tipo: "lista",
          titulo: "Onde vale",
          itens: [
            "Nova venda (campo Comanda do cliente, Ctrl+M).",
            "Nova comanda (Ctrl+K → 07): informe a comanda e escolha o primeiro produto para abrir a venda.",
            "Pesagem por comanda: o campo Comanda do cliente.",
            "Cadastro de comandas no administrativo: o mesmo número não cadastra duas vezes.",
          ],
        },
        {
          tipo: "aviso",
          titulo: "A mensagem de erro aparece depois",
          texto: "O motivo do erro aparece quando você sai do campo ou aperta Enter, e não enquanto digita. Quando a comanda é válida, aparece “Cadastrada” na hora.",
        },
      ],
    },

    {
      id: "conta",
      titulo: "A conta e os produtos",
      resumo: "Conferir itens, incluir produtos e mexer no cliente.",
      blocos: [
        {
          tipo: "passos",
          titulo: "Abrir uma conta",
          itens: [
            "Toque no pedido na lista (ou busque por número, mesa ou comanda).",
            "A conta aparece com o tipo (Balcão, Mesa, Externo…), o número do pedido, a hora e o cliente.",
            "Pedidos do mesmo cliente ou da mesma mesa aparecem juntos, separados por “Pedido Nº”.",
          ],
        },
        {
          tipo: "lista",
          titulo: "Na conta",
          itens: [
            "Adicionar item: o campo no alto procura por código, nome ou leitor de código de barras. Qtd define a quantidade.",
            "Alterar quantidade: os botões − e + de cada item.",
            "Remover item: a lixeira do item. Del cancela o item selecionado e pede a senha do supervisor.",
            "Trocar: muda o cliente da conta.",
            "Pesar o prato (Ctrl+B): lança o peso da balança, para comida por quilo.",
          ],
        },
        {
          tipo: "p",
          texto: taxaServico > 0
            ? `A taxa de serviço desta loja é de ${taxaServico}%. Use o interruptor “Taxa de serviço” (Ctrl+T) na conta para ligar ou desligar quando o cliente pedir.`
            : "Esta loja não tem taxa de serviço configurada, então o total é a soma dos produtos (mais acréscimo e menos desconto, se houver).",
        },
        {
          tipo: "dica",
          titulo: "Observação da conta",
          texto: "Ctrl+O abre a observação da conta (mesa): uma anotação interna, só para a equipe.",
        },
      ],
    },

    {
      id: "transferir-juntar",
      titulo: "Transferir, separar e juntar mesas",
      resumo: "Mudar a conta de mesa ou somar duas mesas.",
      blocos: [
        {
          tipo: "tabela",
          cabecalho: ["Ação", "O que faz"],
          linhas: [
            ["Transferir (Ctrl+X)", "Passa a conta para outra mesa. Mostra as mesas livres e as ocupadas. Se a mesa de destino já estiver ocupada, as duas contas se juntam."],
            ["Juntar mesas (Ctrl+J)", "Soma uma ou mais mesas na mesa escolhida. O resumo mostra o que entra e quanto fica a conta. A junção só vale depois que você confirma."],
            ["Separar itens (Ctrl+K → 04)", "Leva itens escolhidos para uma conta nova. Não deixa separar todos os itens (para isso, use Transferir)."],
          ],
        },
        {
          tipo: "passos",
          titulo: "Juntar mesas",
          itens: [
            "Abra a conta da mesa que vai ficar (a mesa de destino).",
            "Toque em Juntar mesas (Ctrl+J, ou Ctrl+K → 08).",
            "Marque as mesas que entram. O resumo diz, por exemplo: “1 mesa · + R$ 7,70 → conta fica R$ 16,50”.",
            "Confira o aviso, se houver, e confirme.",
          ],
        },
        {
          tipo: "aviso",
          titulo: "Mesas que não podem ser juntadas",
          texto: "Só contas de mesa podem ser juntadas. Mesa com pagamento parcial já lançado não entra na junção: receba ou estorne o pagamento antes.",
        },
      ],
    },

    {
      id: "ajustes",
      titulo: "Desconto, acréscimo e cupom",
      resumo: "Ajustes no valor da conta, sem sair da tela.",
      blocos: [
        {
          tipo: "tabela",
          cabecalho: ["Botão", "Tecla", "O que faz"],
          linhas: [
            ["Desconto", "F5", "Abate um valor em reais da conta."],
            ["Acréscimo", "F6", "Soma um valor em reais (taxa extra combinada, por exemplo)."],
            ["Cupom", "F7", "Valida e aplica o código do cupom."],
          ],
        },
        {
          tipo: "aviso",
          titulo: "Ordem do cálculo",
          texto: "Subtotal dos produtos → taxa de serviço (se mantida) → + acréscimo → − desconto manual → − cupom. O valor a receber é o resultado final.",
        },
        {
          tipo: "tabela",
          cabecalho: ["Mensagem do cupom", "Significado"],
          linhas: [
            ["Cupom válido", "Canal, data, horário, saldo e mínimo conferem."],
            ["Código não encontrado", "Não há cupom com esse código nesta loja."],
            ["Desativado", "O cupom existe, mas foi desligado no administrativo."],
            ["Fora do prazo", "Ainda não vigora ou já expirou."],
            ["Fora do horário", "Fora da janela de horário cadastrada."],
            ["Válido apenas interno / externo", "O canal da conta (mesa × entrega) não combina com o cupom."],
            ["Quantidade esgotada", "Todas as unidades já foram usadas."],
            ["Consumo mínimo", "O total da conta ainda não atinge o mínimo do cupom."],
          ],
        },
        {
          tipo: "p",
          texto: "Os cupons são cadastrados em Administrativo → Gestão → Cupons. A quantidade e as regras são conferidas de novo no fechamento: se algo falhar, o pagamento é bloqueado até você remover o cupom.",
        },
      ],
    },

    {
      id: "pagamento",
      titulo: "Receber pagamento (F9)",
      resumo: "Forma, valor e lançar. Repita até cobrir o total.",
      blocos: [
        {
          tipo: "passos",
          titulo: "Passo a passo",
          itens: [
            "Escolha a conta e toque em Receber pagamento (F9).",
            "Toque na forma de pagamento.",
            "Digite o Valor a pagar.",
            "Toque em Lançar. O valor entra em “Já pago” e o painel passa a mostrar só o que falta.",
            "Quando a conta estiver coberta, feche a conta. O comprovante e a nota saem conforme a configuração da loja.",
          ],
        },
        {
          tipo: "lista",
          titulo: "O que a tela mostra",
          itens: [
            "Total da conta, Já pago, Valor que falta e Troco a devolver.",
            "Cada pagamento lançado aparece na lista, com a opção de remover antes de fechar.",
            "O valor não passa do que falta, exceto no dinheiro: a diferença vira troco.",
          ],
        },
        { tipo: "p", texto: `Formas de pagamento cadastradas nesta loja: ${listaFormas}.` },
        {
          tipo: "aviso",
          titulo: "Não consigo fechar a conta",
          texto: "A conta só fecha quando o que foi recebido cobre o total. Confira a linha Valor que falta: se ainda tiver valor, lance o restante.",
        },
      ],
    },

    {
      id: "dividir",
      titulo: "Dividir a conta (F8)",
      resumo: "Seis formas de dividir, em tela cheia.",
      blocos: [
        { tipo: "p", texto: "Dividir conta (F8) abre uma tela cheia: à esquerda você escolhe como dividir, à direita recebe cada parte na forma de pagamento que a pessoa quiser." },
        {
          tipo: "tabela",
          cabecalho: ["Modo", "Como funciona"],
          linhas: [
            ["Partes iguais", "Total ÷ número de pessoas. O centavo que sobra vai para a última parte."],
            ["Por itens", "Cada um paga o que consumiu."],
            ["Por pessoa lançada", "Usa as marcações P1, P2… feitas nos itens do pedido."],
            ["Por valor", "Você digita quanto cada um paga."],
            ["Por percentual", "Ex.: 60% e 40%."],
            ["Item compartilhado", "Ex.: uma porção dividida entre 3 pessoas."],
          ],
        },
        {
          tipo: "dica",
          titulo: "Receber as partes",
          texto: "Cada parte é lançada como um pagamento normal. A conta só fecha quando a soma cobre o total.",
        },
      ],
    },

    {
      id: "cliente-pontos",
      titulo: "Cliente identificado e pontos",
      resumo: "Cadastrar na hora, pontuar e pagar com pontos.",
      blocos: [
        {
          tipo: "p",
          texto: fidelidadeAtiva
            ? `O programa de fidelidade está ativo nesta loja: ${pontosPorReal} pontos equivalem a R$ 1,00 no resgate${valorPorPonto > 0 ? `, e o cliente ganha 1 ponto a cada ${formatCurrency(valorPorPonto)} pagos` : ""}.`
            : "O programa de fidelidade está desligado nesta loja. Ative em Administrativo → Fidelidade para que os clientes acumulem pontos.",
        },
        {
          tipo: "passos",
          titulo: "Identificar o cliente",
          itens: [
            "Na conta, toque em Trocar, ou use Ctrl+K → 20 (Identificar cliente).",
            "Digite o telefone. Se já houver cadastro, aparece o nome e o saldo de pontos.",
            "Se não houver, complete o nome e confirme. A compra já pontua.",
            "Se o cliente não quiser se identificar, siga sem pontos.",
          ],
        },
        {
          tipo: "dica",
          titulo: "Pagar com pontos",
          texto: "Com o cliente identificado e saldo disponível, a forma Pontos aparece junto das demais, limitada ao saldo e ao que falta. A parcela paga com pontos não gera novos pontos.",
        },
      ],
    },

    {
      id: "entrega",
      titulo: "Delivery e retirada",
      resumo: "Despachar o pedido pronto com entregador e código.",
      blocos: [
        {
          tipo: "p",
          texto: "Pedidos de entrega e retirada aparecem na lista com o filtro Delivery (Alt+D). O despacho é por pedido: você escolhe o entregador, o sistema grava a hora de saída e gera um código de 4 dígitos que o cliente vê no acompanhamento. Despachar não muda o status nem o pagamento do pedido.",
        },
        {
          tipo: "lista",
          itens: [
            "Se o mesmo cliente fez dois pedidos de entrega na mesma conta, primeiro você escolhe o pedido e depois o entregador. Cada pedido sai com o seu entregador e o seu código.",
            "O entregador usa o aplicativo do celular.",
          ],
        },
      ],
    },

    {
      id: "pesagem",
      titulo: "Comida por quilo",
      resumo: "Pesagem por comanda e Pesar prato, com balança ligada ao caixa.",
      blocos: [
        { tipo: "p", texto: "Para quem vende por quilo, a Pesagem por comanda (Ctrl+K → 09) é uma tela própria: o prato vai na balança, a comanda do cliente é lida e o peso entra na comanda. Um cliente atrás do outro, sem sair da tela." },
        {
          tipo: "passos",
          titulo: "Pesagem por comanda",
          itens: [
            "Abra Pesagem por comanda, pelo botão da lista de pedidos ou por Ctrl+K → 09.",
            "Leia ou digite o número da comanda do cliente.",
            "Ponha o prato na balança. Com Lançar sozinho ligado, quando o peso estabiliza ele é lançado na comanda sozinho: peso líquido (menos a tara) × preço por quilo.",
            "Se precisar, lance outros produtos (bebida, sobremesa) na mesma comanda, no quadro Outros produtos.",
            "Toque em Lançar na comanda (Enter), ou em Receber agora (F9) para pagar. Limpar começa de novo.",
            "Esc sai da tela.",
          ],
        },
        {
          tipo: "p",
          texto: "Pesar o prato (Ctrl+B), na tela da conta, faz o mesmo para uma conta que já está aberta. Se a loja tiver mais de um produto por peso, a tecla 1, 2, 3… escolhe qual.",
        },
        {
          tipo: "aviso",
          titulo: "“Balança desligada neste computador”",
          texto: "A balança precisa estar ligada ao computador do caixa e configurada. Toque em Configurar balança e siga os passos. O programa QZ Tray precisa estar aberto no computador.",
        },
      ],
    },

    {
      id: "consulta-preco",
      titulo: "Consultar preço (F3)",
      resumo: "Preço, estoque e disponibilidade, sem mexer em nenhuma venda.",
      blocos: [
        { tipo: "p", texto: "F3 abre a consulta de preço. Procure por nome ou código. A consulta só lê: nunca inclui item em conta, então pode ser aberta mesmo sem conta selecionada e no meio de um atendimento." },
      ],
    },

    {
      id: "impressao",
      titulo: "Impressão",
      resumo: "Pré-conta, comprovante, cozinha e impressoras por setor.",
      blocos: [
        {
          tipo: "tabela",
          cabecalho: ["Ação", "Para que serve"],
          linhas: [
            ["Pré-conta (F10)", "Conferência para o cliente, sem valor fiscal. Imprime em 80mm."],
            ["Comprovante (Ctrl+K → 31)", "Comprovante da conta, completo ou simplificado."],
            ["Cupom da cozinha (Ctrl+K → 32)", "Reenvia a produção por setor."],
            ["Reimprimir última NFC-e (Ctrl+K → 33)", "Segunda via do último cupom fiscal desta sessão."],
          ],
        },
        {
          tipo: "passos",
          titulo: "Impressão automática por setor",
          itens: [
            "Cadastre a impressora em Operação → Setor Impressoras e faça o teste.",
            "Vincule a impressora na categoria (obrigatório) e, se precisar, no produto (o produto tem prioridade).",
            "Organize o painel da cozinha em Operação → Setores de Produtos.",
            "Pedidos do PDV, do tablet, do QR ou externos geram a fila por setor automaticamente.",
            "Falhas e reimpressão ficam em Operação → Impressões Setores.",
          ],
        },
        {
          tipo: "dica",
          titulo: "Impressora de cupom",
          texto: "Os layouts são para impressora térmica de 80mm. Libere os pop-ups do navegador: a cozinha pode abrir mais de uma janela, uma por setor.",
        },
      ],
    },

    {
      id: "cancelamentos",
      titulo: "Cancelar conta, item e nota",
      resumo: "O que pede o PIN do supervisor.",
      blocos: [
        {
          tipo: "passos",
          titulo: "Cancelar uma conta",
          itens: [
            "Na conta, toque em Cancelar conta.",
            "Escolha o motivo: Desistência do cliente, Erro no lançamento, Comanda aberta por engano, Teste ou Outro.",
            "Toque em Continuar — PIN do supervisor e peça para o supervisor digitar o PIN.",
            "Todos os itens saem da venda e o cancelamento fica registrado.",
          ],
        },
        {
          tipo: "lista",
          itens: [
            "Cancelar item (Del): pede a senha do supervisor.",
            "Cancelar NFC-e (Ctrl+K → 41): só notas dentro do prazo legal (até 30 minutos). Pede o PIN do supervisor.",
            "Notas emitidas, XMLs fiscais e cancelamento de NF-e (40, 42 e 43) são só para o administrador.",
          ],
        },
        {
          tipo: "aviso",
          titulo: "O PIN é do supervisor",
          texto: "Quem opera o caixa não deve conhecer o PIN. O supervisor digita na hora.",
        },
      ],
    },

    {
      id: "funcoes",
      titulo: "Funções e códigos (Ctrl+K)",
      resumo: "Tudo o que o PDV faz, numa lista com código de 2 dígitos.",
      blocos: [
        { tipo: "p", texto: "Aperte Ctrl+K (ou *) para abrir a lista de funções. Digite o código completo e a função abre sozinha; ou digite parte do nome; ou use as setas e Enter. Funções que dependem de uma conta aparecem esmaecidas até você escolher uma conta." },
        {
          tipo: "tabela",
          cabecalho: ["Código", "Função"],
          linhas: [
            ["01–09", "Conta: incluir produto (01), buscar (02), transferir (03), separar (04), observações (05), histórico (06), nova comanda (07), juntar mesas (08), pesagem por comanda (09)"],
            ["10–16", "Pagamento: dividir (10), desconto (11), acréscimo (12), taxa de serviço (13), cupom (14), pontos (15), valor parcial (16)"],
            ["20–22", "Cliente e nota: identificar cliente (20), CPF/CNPJ na nota (21), NF-e para empresa (22)"],
            ["30–33", "Impressão: pré-conta (30), comprovante (31), cupom da cozinha (32), reimprimir NFC-e (33)"],
            ["40–43", "Fiscal: notas emitidas (40), cancelar NFC-e (41), XMLs fiscais (42), cancelar NF-e (43)"],
            ["50–52", "Caixa: fechar conta (50), resumo do turno (51), voltar às mesas (52)"],
            ["90–91", "Ajuda: central de ajuda (90) e lista de atalhos (91)"],
          ],
        },
      ],
    },

    {
      id: "atalhos",
      titulo: "Atalhos de teclado",
      resumo: "Para quem opera no balcão com teclado.",
      blocos: [
        {
          tipo: "tabela",
          cabecalho: ["Tecla", "Ação"],
          linhas: [
            ["F1", "Atalhos e ajuda"],
            ["F2", "Localizar pedido (foca a busca)"],
            ["F3", "Consultar preço"],
            ["F4", "Nova venda"],
            ["F5 / F6 / F7", "Desconto / Acréscimo / Cupom"],
            ["F8", "Dividir conta"],
            ["F9", "Pagar (receber pagamento)"],
            ["F10", "Pré-conta"],
            ["F11", "Sangria / suprimento (caixa aberto)"],
            ["F12", "Abrir ou fechar o caixa"],
            ["Esc", "Voltar, ou fechar a janela aberta"],
            ["Del", "Cancelar item (com senha)"],
            ["Ctrl+K ou *", "Lista de funções"],
            ["Ctrl+B", "Pesar o prato"],
            ["Ctrl+T", "Liga ou desliga a taxa de serviço"],
            ["Ctrl+O", "Observação da conta"],
            ["Ctrl+X", "Transferir itens entre mesas/comandas"],
            ["Ctrl+J", "Juntar mesas"],
            ["Ctrl+G / Ctrl+E", "Abrir gaveta / estornar pagamento (supervisor)"],
            ["Alt+A / M / C / D", "Filtro: Todos / Mesas / Comandas / Delivery"],
            ["Alt+L", "Localizar cliente (foca a busca)"],
          ],
        },
        {
          tipo: "dica",
          titulo: "Na Nova venda",
          texto: "Ctrl+M foca a comanda do cliente, Ctrl+K foca o cliente e Ctrl+S envia à cozinha.",
        },
        {
          tipo: "p",
          texto: "Os atalhos do caixa podem ser personalizados em Administrativo → Configurações → Atalhos do caixa.",
        },
      ],
    },

    {
      id: "situacoes",
      titulo: "Situações do dia a dia",
      resumo: "Casos reais e o caminho mais curto para resolver.",
      blocos: [
        {
          tipo: "tabela",
          cabecalho: ["Situação", "O que fazer"],
          linhas: [
            ["Achar a comanda 2 rápido", "Digite 2 na busca (F2). Aparece a comanda HAM-000002, e também a mesa 02 e o Pedido Nº 2, se existirem."],
            ["O cliente trocou de mesa", "Na conta, Transferir (Ctrl+X) e escolha a mesa nova."],
            ["Duas mesas pagam juntas", "Abra uma delas, Juntar mesas (Ctrl+J) e marque a outra."],
            ["Mesa não aparece na junção", "Ela tem pagamento parcial lançado. Receba ou estorne antes de juntar."],
            ["Quatro amigos vão dividir igual", "Dividir conta (F8) → Partes iguais → 4 pessoas. Receba cada parte na forma que a pessoa escolher."],
            ["Cada um paga o que consumiu", "Dividir conta → Por itens."],
            ["Porção dividida entre três", "Dividir conta → Item compartilhado."],
            ["Cliente pagou com dois cartões", "Lance o primeiro valor, depois a mesma forma de novo com o segundo."],
            ["Errou o valor de um pagamento", "Remova o pagamento na lista de lançados e lance de novo."],
            ["Cliente pediu para tirar a taxa", "Desligue a Taxa de serviço (Ctrl+T) na conta. O total recalcula na hora."],
            ["Cortesia ou desconto combinado", "Desconto (F5), valor em reais. Pode combinar com cupom."],
            ["Cupom recusado", "Leia a mensagem do cupom (inválido, fora do prazo, esgotado, mínimo)."],
            ["Comanda não cadastrada", "Confira o cartão. Se for nova, cadastre em Administrativo → Comandas."],
            ["Quero só ver um preço", "F3 (Consultar preço). Não mexe em nenhuma conta."],
            ["Preciso mandar de novo para a cozinha", "Ctrl+K → 32 (Cupom da cozinha)."],
            ["Impressora não abriu a janela", "Libere os pop-ups do navegador para pedidoprime.com.br."],
            ["Não lembro como se faz", "Aperte F1 e busque o tópico, ou gere o PDF no botão PDF."],
          ],
        },
      ],
    },

    {
      id: "boas-praticas",
      titulo: "Checklist do turno",
      resumo: "Rotina que evita retrabalho no fechamento do caixa.",
      blocos: [
        {
          tipo: "lista",
          titulo: "Abertura",
          itens: [
            "Abra o caixa (F12).",
            "Veja na lista se sobrou conta aberta do turno anterior.",
            "Confira se a balança e a impressora estão ligadas, se a loja usa.",
          ],
        },
        {
          tipo: "lista",
          titulo: "Durante o serviço",
          itens: [
            "Identifique o cliente antes de receber: é o que garante os pontos dele.",
            "Confira o Valor que falta antes de fechar a conta.",
            "Sangria de dinheiro do caixa em F11.",
          ],
        },
        {
          tipo: "lista",
          titulo: "Encerramento",
          itens: [
            "Nenhuma mesa deve ficar aberta sem consumo real.",
            "Imprima os comprovantes pendentes.",
            "Feche o caixa (F12) e confira o resumo do turno.",
          ],
        },
      ],
    },
  ];
}
