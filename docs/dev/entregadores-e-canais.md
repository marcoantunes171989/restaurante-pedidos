# Admin: menu enxuto, tela Entregadores e relatório Canais

Branch `feat/admin-entregadores-relatorio` (a partir de `origin/homologacao` 9f3f2b1f). Sem migration nova.

## 1. Menu lateral
- Saíram do grupo **Operação**: "Operação Mobile" e "Acessos Operacionais" (duplicavam o PDV, sem uso).
- Só a entrada do menu saiu. Continuam funcionando:
  - `/operacional` (app do celular: garçom, entregador, perfis `op_managed`);
  - os acessos `op_*` / `op_managed` dos usuários (nada muda em `ids_acesso`);
  - as rotas `/admin/operacaomobile` e `/admin/acessosop` (link antigo não quebra).
- A busca "Buscar telas" é montada do próprio menu, então os dois itens somem dela também.

## 2. Tela Entregadores (Gestão → Entregadores)
Layout novo em 01/01/2027: ver `gestao-telas.md`. As contas abaixo não mudaram.

Tudo calculado dos pedidos já carregados no admin (`orders`), em `src/lib/relatorios/analiseEntregas.js`:
- **Em rota agora**: despachados, sem código confirmado, não cancelados nem marcados entregues pelo caixa, últimas 24 h. Agrupado por entregador; (+) de cada entrega abre os produtos. "Na rua há 45 min ou mais" fica em laranja.
- **Desempenho por entregador**: filtro de período padrão do sistema + comparativo com o período anterior. Entregas, confirmadas, pedido→saída, rota média, total médio, valor. (+) do entregador abre os produtos somados e a lista das entregas (cada uma com o seu (+)). Exporta CSV.
- **Confirmar entrega com o código**: se o usuário logado está ligado a um entregador, aparecem as entregas dele com o campo do código (mesmo cartão do celular, `app_entrega_confirmar`, migration 292, 5 tentativas). Para os demais, o passo a passo.
- **Cadastro**: o componente de antes.
- O relatório da migration 295 (`app_relatorio_entregas`) deixou de ser usado pela tela (a função continua no banco). Motivo: período livre, comparativo e lista de entregas por entregador vêm dos pedidos já carregados.
- `dbParaPedido` agora traz `entregadorId` (coluna `entregador_id` da 289).

## 3. Resultados › Canais (`/admin/relatorios/controle-por-canal`)
- `src/lib/relatorios/analiseCanais.js`: canais Entrega (delivery), WhatsApp, Balcão, Retirada, Externo · consumo no local, Mesa / QR Code, Outros.
- Pedidos e valor = vendas pagas (mesmo faturamento da Visão geral); cancelados e em aberto à parte.
- Indicadores com comparativo, participação no faturamento, tabela (cartões no celular), Excel e PDF (janela de impressão).

## Testes
- `src/lib/relatorios/analiseEntregas.test.js`, `analiseCanais.test.js`; contratos de navegação atualizados (8 relatórios).
- E2E no Chromium: `node e2e/entregadores-canais.mjs` (telas reais, banco falso, celular/tablet/computador). Prints: `E2E_PRINTS=pasta`.

## Escrita no banco
Nenhuma função nova grava em `tab_pedidos` (sem impacto no WFC-2/PDB).

---

# Parte 2 (08/12): telas externas do admin, GPS do entregador e gráficos

## Telas externas para o administrador
- `src/lib/telasExternasAdmin.js`: administrador (acesso "admin") e super admin abrem PDV, Painel, Tablet e Cozinha mesmo sem o acesso específico no cargo. Demais usuários: só o que o cargo libera.
- Menu lateral: grupo novo **Telas do sistema** (só administrador): Venda PDV, Painel de pedidos (TV), Tablet da mesa, App do celular (entregador — `/operacional`), Cardápio do cliente (abre em outra aba).
- Botão flutuante **Painel admin** (canto inferior esquerdo) nas telas externas, para voltar sem deslogar.
- Cozinha: `temPermissaoFuncionalCozinha` passa a aceitar administrador (o plano continua valendo).
- Só navegação na tela; as funções do banco seguem conferindo cada ação.

## GPS do entregador (migration 306 + 307)
- **306** `tab_entregador_localizacao` + `app_entregador_localizacao_registrar` (celular manda o ponto, só com entrega na rua; 1 ponto a cada 4 s no máximo; histórico de 30 dias), `app_entregas_mapa` (gestor: posição, caminho e ordem das entregas, do despacho até a última confirmação) e `pub_entrega_localizacao` (cliente pelo telefone, só entre a saída e o código). Não grava em `tab_pedidos`.
- **307** só atualiza o literal do probe WFC-2 (excludedWriter `app_entregador_localizacao_registrar`), igual às 293/305. Gerada por `scripts/dev/gerar-307-write-fence.mjs`. Escopo HML.
- Celular (`OpEntregas` e o cartão de confirmação do admin): `useEnvioGps` usa o GPS com alta precisão e mantém a tela acesa. Limite do navegador: com a tela apagada ou o app fechado o GPS para.
- Admin: **Mapa ao vivo** (atualiza a cada 10 s). Com `VITE_GOOGLE_MAPS_API_KEY` (Maps JavaScript API + Geocoding API): todos no mesmo mapa, caminho e destinos numerados. Sem a chave: mapa do Google embutido na posição do entregador escolhido + links do Google Maps.
- Cliente: "Onde está o entregador" no acompanhamento do pedido, só enquanto está "Saiu para entrega".

## Gráficos por entregador
Entregas por dia (com período anterior), quem mais entregou, rota média, faixas do tempo de rota, entregas no prazo (até 45 min), valor entregue e horários de saída — para todos ou um entregador.

---

# Parte 3 (08/12): comprovante de entrega e trajeto

- **306 aplicada no HML** em 08/12 (3 funções conferidas byte a byte). **307 não aplicada**: o probe WFC-2 do HML está na versão da 164 (169→305 nunca aplicadas, PDB congelado), então o precheck da 307 recusaria. Ela só atualiza o inventário de diagnóstico; o GPS não depende dela.
- **308** `app_entrega_trajeto(pedido)` — só leitura (sem mudança no WFC-2): caminho da saída até o código e o **comprovante** = último ponto de GPS até 3 min antes da confirmação.
- O celular manda um ponto de GPS **na hora** em que o entregador toca em "Confirmar entrega" (`enviarPontoAgora`, antes de `app_entrega_confirmar`). Nunca impede a confirmação.
- Admin → Entregadores → Desempenho → (+) do entregador → (+) da entrega: produtos, comprovante ("Código confirmado a 15 m do endereço" com a chave do Google; sem a chave: ponto e precisão + link do Google Maps com a distância), desenho do caminho (ou mapa do Google com a chave), distância percorrida e tempo.
- Distância até o endereço: precisa da chave do Google (Geocoding). Faixas: até 150 m ok (verde), até 500 m confira (laranja), acima disso longe (vermelho).

---

# Parte 4 (08/12): link de acompanhamento no WhatsApp ao despachar

- **309** (sem gravar em tabela nenhuma): `app_token_acompanhamento` (só service_role; código de 24 letras calculado do pedido + telefone + segredo do Vault `whatsapp_webhook_secret`), `pub_acompanhar_por_link(pedido, código)` (anon; vale 48 h; posição só entre saída e código) e o gatilho `trg_whatsapp_pedido_saiu` (quando `saiu_entrega_em` muda, chama a função do WhatsApp com o evento `saiu_entrega`).
- Função **whatsapp-evolution**: modelo novo "Saiu para entrega (com o link do mapa)" com `{entregador}`, `{link}` e `{codigo}`; editável na tela de Configurações do WhatsApp. Sem link válido, a linha do link some. **Precisa publicar a função** (`supabase functions deploy whatsapp-evolution --no-verify-jwt --project-ref <ref>`), além de aplicar a 309.
- Página pública `/cardapio/acompanhar?p=<pedido>&k=<código>` (`CardapioAcompanharLink`): etapas, entregador, código, mapa do Google, itens e total. Atualiza a cada 10 s e para quando entrega/cancela.
