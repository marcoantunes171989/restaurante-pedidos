# manifest-wfc2-164-historical.json

Snapshot do manifesto WFC-2 (79 entradas) embutido no literal jsonb de
`supabase/migrations/164_db_release_write_coverage_probe.sql`, vigente antes
da migration 169.

- Hash (`computeManifestHash`): `b1118fbdea08d0f4b81c8a319852a1d91f01b3eb9b748a06033f324326286829`
  — idêntico ao pinado no postcheck da 164.
- Gerado a partir de `server/db-release-write-fence-manifest.js` imediatamente
  antes da alteração da 169, com verificação de igualdade contra o literal da 164.

A migration 169 reaplica o guard da 162 em `pub_criar_pedido_v2` sobre o corpo
PROD-exact da 166; com isso a entrada `RPC:pub_criar_pedido_v2/12` do manifesto
atual passou a `origin: "169"` com novo md5. A 164 é histórico imutável e
continua comparada contra este snapshot.
