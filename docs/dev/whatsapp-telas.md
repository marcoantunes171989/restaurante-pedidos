# WhatsApp: as telas (layout aprovado em 01/01/2027)

O item "CRM" do menu virou três telas. Servidor, migrations e permissões não mudaram (`whatsapp-evolution.md`, `crm-funil-vendas.md`).

| Tela | Id | Arquivos |
|---|---|---|
| Atendimento | `whatsapp` | `AtendimentoWhatsAppAdmin.jsx`, `whatsapp/ListaDeConversas.jsx`, `Conversa.jsx`, `DadosDoCliente.jsx`, regras em `conversas.js` |
| Clientes (era CRM Ativo) | `whatsapp-crm` | `whatsapp/ClientesWhatsapp.jsx`, `FichaDoContato.jsx`, cálculo em `clientes.js` e `src/lib/crmWhatsapp.js` |
| Desempenho (era CRM Passivo) | `whatsapp-desempenho` | `whatsapp/DesempenhoWhatsapp.jsx`, cálculo em `desempenho.js` e `src/lib/crmPassivo.js` |
| Oportunidades (era aba Funil de vendas) | `whatsapp-oportunidades` | `whatsapp/OportunidadesWhatsapp.jsx`, `JanelasDeOportunidade.jsx`, contas em `src/lib/crmFunil.js` |
| Configurações | `whatsapp-config` | `WhatsAppConfigAdmin.jsx`, uma seção por arquivo em `whatsapp/config/` |

Tudo em `src/pages/admin/`. Moldura e botões: `src/components/painel/Pagina.jsx`. Estilo: `painel/estilos/formulario.css` (`wz-`), por cima de `base.css` (`dp-`) e `pesquisa.css` (`rs-`).

## Regras
- **Plano e ajustes por empresa**: Desempenho e Oportunidades seguem a liberação de `whatsapp-crm` (`SEGUE_A_TELA` em `plans.js`).
- **Uma tela chama a outra** por `irCom(id, pedido)` no `App.jsx`: abrir uma conversa ou criar uma oportunidade já preenchida. O pedido vale só para a tela de destino.
- **Atendimento**: três colunas a partir de 1040 px de conteúdo; duas até 700 px (os dados do cliente entram no lugar da lista); no celular, uma coisa por vez, com a conversa em tela cheia. Só os quadros rolam.
- **Números do topo** filtram a lista (`FAIXAS` em `conversas.js`) e ela vem em grupos: Precisa de você, Em andamento, Concluídas. Pedidos em andamento abrem direto na comanda (Operação).
- **Resposta sugerida** sai do pedido do cliente, sem IA e sem custo; só entra no campo, quem envia é a pessoa.
- **Concluir** grava `status_atendimento: resolvida` (migration 312) e tira o "precisa da equipe"; o cliente que escreve de novo reabre a conversa. Se uma pessoa tinha assumido, a conversa volta para o robô.
- **Vermelho na lista** é espera acima da meta. O menu mostra quantas são no item Atendimento; sem nenhuma, mostra as não lidas.
- **Clientes**: vendas, pedidos e valor por pedido só contam pedido com `origem = whatsapp`. Situação e compras do contato são de todos os canais.
- **Desempenho**: "Passou" é quem respondeu depois da meta ou ainda espera há mais tempo que ela. O banco lê até 92 dias e 2.000 conversas por vez; acima disso a tabela avisa.
- **Notas da pesquisa** ficam em Resultados › Pesquisa de satisfação. Ligar e escrever a mensagem, em Configurações.
- **Configurações**: "Salvar alterações" grava tudo o que mudou, cada parte no seu lugar. Conexão, Pix integrado e privacidade valem na hora.
- Nada sai em massa: a mensagem sugerida é revisada e enviada uma a uma. Quem pediu para não ser chamado não recebe.

Dados de exemplo para abrir as telas sem banco: `e2e/whatsapp-exemplo.mjs` (usado pelo teste de conforto) e `e2e/funil-exemplo.js` (testes de Oportunidades).
