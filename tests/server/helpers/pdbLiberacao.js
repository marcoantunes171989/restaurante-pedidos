// Peças compartilhadas pelos testes de servidor do plano de liberação do banco (PDB):
// relógio fixo, leitura do código-fonte, busca de gate e registro de planos em memória.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

// Texto de um arquivo do projeto, relativo à raiz (ex.: "server/db-release-plan.js").
export function lerFonte(caminho) {
  return readFileSync(resolve(RAIZ, caminho), "utf8");
}

export const AGORA = Date.UTC(2026, 8, 18, 19, 0, 0);

export const iso = (ms = AGORA) => new Date(ms).toISOString();

export const sha1De = (letra) => letra.repeat(40);
export const sha256De = (letra) => letra.repeat(64);

export const gateDe = (gates, chave) => gates.find((gate) => gate.key === chave);

// Instante N segundos depois de AGORA.
export const apos = (segundos) => AGORA + segundos * 1000;

export const ID_ATOR = "22222222-2222-4222-8222-222222222222";
export const ATOR = { userId: ID_ATOR, email: "super@teste.com" };
export const ID_PLANO = "44444444-4444-4444-8444-444444444444";

// Cria o repositório de planos em memória que o servidor espera.
// `inventario` é o resultado devolvido por readCanonicalMigrationInventory.
export function criarLojaDePlanos({ inventario } = {}) {
  const planos = new Map();
  const migracoes = new Map();
  const eventos = [];
  let inventarioAtual = inventario ?? { ok: false, errorCode: "MIGRATION_INVENTORY_UNAVAILABLE" };

  const copia = (linha) => ({ ...linha });
  const naoAchou = { ok: false, error: "PLAN_NOT_FOUND" };
  const conflito = { ok: false, error: "PLAN_CONFLICT" };

  return {
    events: eventos,
    setInventory(valor) {
      inventarioAtual = valor;
    },
    async readCanonicalMigrationInventory() {
      return inventarioAtual;
    },
    async createPlanRow(linha) {
      planos.set(linha.id, copia(linha));
      return { ok: true, row: copia(linha) };
    },
    async getPlanRow(id) {
      return planos.has(id) ? { ok: true, row: copia(planos.get(id)) } : naoAchou;
    },
    async listPlanRows() {
      return { ok: true, rows: [...planos.values()].map(copia) };
    },
    async listPlanMigrationRows(idPlano) {
      return { ok: true, rows: (migracoes.get(idPlano) ?? []).map(copia) };
    },
    async insertPlanMigrationRows(idPlano, linhas) {
      if ((migracoes.get(idPlano) ?? []).length > 0) return conflito;
      migracoes.set(idPlano, linhas.map(copia));
      return { ok: true };
    },
    async transitionPlanRow({ id, fromStatus, expectedUpdatedAt, expectedPlanHash, patch }) {
      const atual = planos.get(id);
      if (!atual) return naoAchou;
      const divergeStatus = atual.status !== fromStatus;
      const divergeData = expectedUpdatedAt && atual.updated_at !== expectedUpdatedAt;
      const divergeHash = expectedPlanHash && atual.plan_hash !== expectedPlanHash;
      if (divergeStatus || divergeData || divergeHash) return conflito;
      Object.assign(atual, patch);
      return { ok: true, row: copia(atual) };
    },
    async appendPlanEvent(evento) {
      eventos.push(evento);
      return { ok: true };
    },
  };
}
