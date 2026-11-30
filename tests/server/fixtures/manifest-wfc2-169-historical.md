# Snapshot histórico — manifesto WFC-2 embutido na migration 169

`manifest-wfc2-169-historical.json` é o literal `$manifest$...$manifest$::jsonb`
exatamente como escrito em `169_pub_criar_pedido_v2_write_fence_reaplicado.sql`
(79 entradas, 2 `excludedWriters`) — gerado por
`manifestLiteralIn(readMigration(FENCE_REAPPLY_MIGRATION))`, antes da migration
240 corrigir 9 entradas (`origin`/`md5` desatualizados por causa da
212_travas_nas_funcoes.sql) e classificar 41 `excludedWriters` novos.

A 169 é histórico imutável (assim como a 162 e a 164): este snapshot existe
para os testes compararem o literal da 169 contra o estado que ela tinha
quando foi escrita, sem depender do manifesto JS atual (que agora reflete a
240). Ver `docs/dev/plano-write-fence-inventario-completo.md`.
