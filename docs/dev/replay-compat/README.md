# Replay Compatibility — P2 (157→158)

Mecanismo **versionado e auditável** de compatibilidade para o bloqueio lexical
conhecido entre as migrations históricas `157` e `158`.

## Contrato

- As migrations originais em `supabase/migrations/` **não são editadas**.
- P2 **não** é migration numerada.
- P2 altera **somente** um comentário `--` na função smoke criada pela 157.
- Após P2, a migration **158 original** (assertion STATE B intacta) pode passar.
- Continuação: 159–161 conforme manifesto histórico (139 itens, última 161).
- **Nunca** aplicar P2 ou DDL no DEV real a partir destes scripts.

## Identidade da função alvo

```
public.app_maintenance_orchestration_smoke(
  p_expected_version integer,
  p_actor_user_id uuid,
  p_actor_email text,
  p_reason text,
  p_metadata jsonb
)
```

Comentário original (157):

`-- CANCELED/BLOCKED são conflito. Não exige ACTIVE_RELEASE_STATUSES.`

Comentário após P2:

`-- CANCELED/BLOCKED são conflito. Não exige a constante de estados de release.`

## Uso (clone isolado)

```bash
# Em WSL, a partir da raiz do repositório:
bash scripts/dev/replay-compat/run-r28-orchestrator.sh \
  --exec-dir /mnt/c/PedidoPrime/Preservacao/pp-dev04-r5b-r28-replay-compatibility-certification/exec-YYYYMMDD-HHMMSS
```

Pré-requisitos:

1. Backup documentado LAST=157 (ex.: R26 `backup-protected/*.dump`).
2. Docker via WSL; imagem `postgres:17.6`.
3. Manifesto `docs/dev/replay-compat/manifest.v1.json`.

## Proteções fail-closed

O orquestrador aborta se o destino for:

- container/volume/porta do DEV real (`supabase_db_pedido-prime-dev-local`, `54422`);
- histórico ≠ 157 antes de P2;
- 158 já aplicada;
- hash/assinatura da função divergentes;
- token fora do comentário autorizado;
- múltiplas ocorrências ambíguas;
- migrations 162+.

## Testes

```bash
npx vitest run tests/dev/replay-compat
```

## Política Stage 04

- `REPLAY_LITERAL_WITHOUT_P2` permanece bloqueado (assertion lexical original).
- `REPLAY_CONTROLLED_WITH_P2` é o caminho certificado por este mecanismo.
- Certificação plena da etapa 04 depende da política formal do projeto.
