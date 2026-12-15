# Segurança: API e banco (auditoria de 15/12/2026)

Branch `fix/seguranca-api-banco`, a partir de `homologacao`. Nada foi publicado e nenhum SQL foi aplicado.

## O que muda

| Item | Correção |
|---|---|
| Assinatura do QZ Tray | Só usuário logado e ativo; só assina o resumo de 64 caracteres do QZ. Sem login, a impressão segue e o QZ pergunta "Allow". |
| Login pelo servidor | 8 erros por IP + e-mail, 30 por IP, 50 por e-mail, em 15 minutos (migration 343). |
| Usuário desativado | `app_is_super`, `app_loja_id` e `app_usuario_id` olham `ativo` (349). |
| Hash do PIN do convênio | `app_listar_clientes` devolve a coluna vazia (345). |
| Boleto e nota do convênio | Só quem recebe pagamento ou é gestor daquela loja (344 e `/api/fiscal-emitir`). |
| Rotas abertas | Sem detalhe do banco na resposta e com limite de tamanho. |

## Para publicar

1. Rodar 343, 344, 345 e 349 em HML (nessa ordem; a 348 do convênio é à parte), com autorização. Os números 339 e 340 estão em uso em outras branches e a 341 é da auditoria de código.
2. Publicar o código. Sem a 343, ou com a manutenção ligada, o login funciona sem limite.
3. Testar: imprimir pelo QZ Tray logado, errar a senha de propósito, desativar um usuário de teste.

As migrations foram testadas num Postgres descartável com tabelas mínimas, não numa cópia do banco.

## Ficou de fora

- **Urgente:** `tab_empresas_convenio` e `tab_fechamento_convenio` têm política `using (true)`; em PROD o visitante lê e altera.
- `app_convenio_gerar_fechamento` não confere a loja.
- Hash do PIN: a leitura direta de `tab_clientes` ainda entrega a coluna. Proposta: tabela própria sem acesso pelo navegador e, com aprovação, apagar a coluna.
- `app_loja_id` roda nos bancos com o claim do token na frente do cadastro (ordem da 096), diferente do texto da 097.
