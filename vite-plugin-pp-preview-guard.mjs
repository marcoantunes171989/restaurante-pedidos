// Plugin Vite isolado ("pp-preview-guard"): protege `vite preview` com a
// Politica P2 (ver scripts/preview-guard/policy.mjs e o relatorio do
// microgate DEV-LOCAL-FOUNDATION-04C-F1).
//
// Usa exclusivamente configurePreviewServer, que roda antes do listener
// HTTP do preview — NAO usa configureServer (isso afeta `vite dev`) e NAO
// possui hooks de build. Nao e importado/registrado em vite.config.js
// enquanto nao houver autorizacao humana explicita para ativacao.
//
// Em bloqueio, lanca Error (fail-closed) — nunca process.exit().
import { isAbsolute, resolve as resolvePath } from 'node:path';
import { evaluatePreviewConfig } from './scripts/preview-guard/policy.mjs';

export default function ppPreviewGuard() {
  return {
    name: 'pp-preview-guard',
    configurePreviewServer(server) {
      const config = server.config;
      const root = config.root;
      const rootAbsolute = isAbsolute(root) ? root : resolvePath(root);
      const outDir = config.build?.outDir ?? 'dist';
      const distDirAbsolute = isAbsolute(outDir) ? outDir : resolvePath(root, outDir);
      const host = config.preview?.host ?? config.server?.host;

      const result = evaluatePreviewConfig({ host, distDirAbsolute, rootAbsolute });

      if (!result.ok) {
        throw new Error(`[pp-preview-guard] PREVIEW_GUARD = BLOCKED (${result.reasonCode})`);
      }
    },
  };
}
