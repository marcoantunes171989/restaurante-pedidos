# Segurança: API e banco (auditoria de 15/12/2026)

Estado conferido em 16/12/2026. O código está na `homologacao` e na `main`, e as migrations 350 a 354 estão aplicadas em HML e em PROD.

## O que mudou

| Item | Correção |
|---|---|
| Assinatura do QZ Tray | Só usuário logado e ativo; só assina o resumo de 64 caracteres do QZ. Sem login, a impressão segue e o QZ pergunta "Allow". |
| Login pelo servidor | 8 erros por IP + e-mail, 30 por IP, 50 por e-mail, em 15 minutos (migration 351). |
| Usuário desativado | `app_is_super`, `app_loja_id` e `app_usuario_id` olham `ativo` (350). |
| Boleto e nota do convênio | Só quem recebe pagamento ou é gestor daquela loja (352 e `/api/fiscal-emitir`). |
| Hash do PIN do convênio | `app_listar_clientes` devolve a coluna vazia (353). |
| Empresas e fechamentos do convênio | Só com login e só da própria loja, inclusive ao gerar e mesclar (354). |
| Rotas abertas | Sem detalhe do banco na resposta e com limite de tamanho. |

## Conferido

| Onde | O que foi conferido |
|---|---|
| HML, pelo site | Limite de senha (a 9ª tentativa é bloqueada); usuário desativado perde o acesso; outra loja recebe `forbidden`; assinatura do QZ sem login dá 401. |
| PROD, só leitura | Funções e regras de 350 a 354 presentes; limite de login só pelo servidor; assinatura do QZ sem login dá 401. |

Não testado:

- Impressão real com QZ Tray e usuário logado (HML e PROD).
- Limite de senha e usuário desativado em PROD (conferido só o texto das funções).
- Vincular nota com sucesso (não há documento fiscal real em HML) e boleto com chamada real ao banco emissor.

Em PROD não existe o gatilho de manutenção em `tab_login_tentativas`: o script só o cria onde a função de manutenção existe.

## Pendente

- Migration 341 (`341_acesso_vinculos_e_baixa_convenio.sql`): aplicada em PROD em 16/12/2026, com autorização, e conferida por leitura (visitante sem acesso aos vínculos; baixa só por quem recebe pagamento ou gestor da loja). O arquivo ainda não está na `main`. A baixa de um fechamento não foi testada com usuário real.
- Hash do PIN: a leitura direta de `tab_clientes` ainda entrega a coluna onde ela existe. Proposta: tabela própria sem acesso pelo navegador e, com aprovação, apagar a coluna.
- `app_loja_id` roda nos bancos com o claim do token na frente do cadastro (ordem da 096), diferente do texto da 097.
