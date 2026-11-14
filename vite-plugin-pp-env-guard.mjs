// Plugin Vite dedicado ("pp-local-env-guard"): reaproveita as mesmas
// Camadas A/B do guard de ambiente local (scripts/env-guard/collect.mjs e
// scripts/env-guard/evaluate.mjs) usadas por scripts/assert-local-env.mjs,
// sem duplicar regras e sem importar o CLI como módulo compartilhado.
//
// NAO chama process.exit() — em BLOCK, lança um erro dentro de
// configureServer, antes da abertura do listener HTTP do servidor de
// desenvolvimento, interrompendo a inicialização de forma fail-closed.
//
// REQUIRES_REVIEW (DEV-06-B2-R1-I-B1): a semântica exata de `apply: 'serve'`
// combinada com `configureServer` em relação a `vite preview` e a builds de
// produção, na versão efetiva do Vite deste projeto, não foi comprovada em
// runtime — nenhuma execução de código foi realizada neste microgate. Por
// isso este módulo é entregue isolado e NAO é importado/registrado em
// vite.config.js enquanto essa exclusão não puder ser estabelecida com
// evidência suficiente (ver relatório do microgate).
import { collectEnvSnapshot } from './scripts/env-guard/collect.mjs';
import { evaluateEnvSnapshot } from './scripts/env-guard/evaluate.mjs';

export default function ppLocalEnvGuard() {
  return {
    name: 'pp-local-env-guard',
    apply: 'serve',
    configureServer(server) {
      const rootDir = server.config.root;
      const mode = server.config.mode;
      const snapshot = collectEnvSnapshot({ rootDir, processEnv: process.env, mode });
      const result = evaluateEnvSnapshot(snapshot);

      if (!result.ok) {
        throw new Error(`[pp-local-env-guard] LOCAL_ENV_GUARD = BLOCKED (${result.reasonCode})`);
      }
    },
  };
}
