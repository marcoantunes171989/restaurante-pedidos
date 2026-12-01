# manifest-wfc2-162-historical.json — proveniência

Snapshot do manifesto `WRITE_FENCE_MANIFEST` (WFC-2) exatamente como existia no
commit `8d2303a0f1d5699c519a300290ee68bc6cb5564d` ("feat: harden database
release runtime controls", 2026-09-19), quando `server/db-release-write-fence-
manifest.js` foi criado com 78 entradas — o mesmo commit que introduziu a
migration `162_db_release_runtime_hardening.sql` e seu literal jsonb embutido.

Capturado com `git show 8d2303a:server/db-release-write-fence-manifest.js`
(idêntico ao HEAD `311dafb` antes da edição desta sessão, que ainda não estava
commitada). É uma referência **independente** do texto da própria migration
162: serve para provar que o literal jsonb embutido em 162 é fiel ao
manifesto histórico sem comparar o arquivo consigo mesmo.

Não editar à mão. Se um dia for necessário regenerar, refaça o `git show` do
commit correto — nunca copie do manifesto JS atual (que já tem 79 entradas,
incluindo `RPC:app_alternar_loja_usuarios/2` da migration 163).
