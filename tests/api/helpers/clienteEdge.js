// Cliente Supabase simulado (supabase-js) para a Edge Function gerenciar-usuario-auth,
// sobre o mesmo mundo em memória usado nas rotas da Vercel.
import { regexIlike } from "./mundoSupabase.js";

// Falhas injetáveis: mundo.falhasEdge = [{ op, quando?(args), erro?, lanca?, data? }]
export function criarClienteEdge(obterMundo, log) {
  const mundo = () => obterMundo();

  function falha(op, args) {
    const f = (mundo().falhasEdge || []).find((x) => x.op === op && (!x.quando || x.quando(args)));
    if (!f) return null;
    if (f.lanca) throw new Error(f.lanca);
    return { data: f.data ?? null, error: f.erro ?? null };
  }
  const registrar = (op, args) => { log.push([op, ...args]); };

  const resultado = (op, args, calcular) => {
    registrar(op, args);
    return falha(op, args) || calcular();
  };

  const tab = () => mundo().tab;
  const proximoId = () => { mundo().proxTab += 1; return mundo().proxTab; };

  function from(tabela) {
    registrar("from", [tabela]);
    return {
      select(colunas) {
        registrar("select", [colunas]);
        return {
          ilike(campo, valor) {
            const r = resultado("ilike", [campo, valor], () => {
              const re = regexIlike(valor);
              return { data: tab().filter((l) => re.test(String(l[campo] ?? ""))), error: null };
            });
            return { then: (ok, ko) => Promise.resolve(r).then(ok, ko) };
          },
        };
      },
      upsert(linha, opcoes) {
        registrar("upsert", [linha, opcoes]);
        return {
          select(colunas) {
            registrar("select", [colunas]);
            return {
              async single() {
                return resultado("upsert", [linha], () => {
                  const existente = tab().find((l) => String(l.email).toLowerCase() === String(linha.email).toLowerCase());
                  if (existente) { Object.assign(existente, linha); return { data: { ...existente }, error: null }; }
                  const nova = { id: proximoId(), ativo: true, super_admin: false, ...linha };
                  tab().push(nova);
                  return { data: { ...nova }, error: null };
                });
              },
            };
          },
        };
      },
      update(campos) {
        registrar("update", [campos]);
        return {
          eq(campo, valor) {
            registrar("eq", [campo, valor]);
            return {
              select(colunas) {
                registrar("select", [colunas]);
                return {
                  async single() {
                    return resultado("update", [campos, valor], () => {
                      const alvo = tab().find((l) => String(l[campo]) === String(valor));
                      if (!alvo) return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned" } };
                      Object.assign(alvo, campos);
                      return { data: { ...alvo }, error: null };
                    });
                  },
                };
              },
            };
          },
        };
      },
      delete() {
        registrar("delete", []);
        return {
          eq(campo, valor) {
            const r = resultado("delete", [campo, valor], () => {
              mundo().tab = tab().filter((l) => String(l[campo]) !== String(valor));
              return { data: null, error: null };
            });
            return { then: (ok, ko) => Promise.resolve(r).then(ok, ko) };
          },
        };
      },
    };
  }

  return {
    from,
    async rpc(nome, args) {
      return resultado("rpc", [nome, args], () => {
        if (nome === "app_definir_senha_hash") mundo().senhas.push({ id: args.p_id, tem: !!args.p_senha });
        const f = mundo().rpc[nome];
        return { data: f ? { ok: true } : { ok: true }, error: null };
      });
    },
    auth: {
      async getUser(token) {
        return resultado("getUser", [token], () => {
          const email = mundo().tokens[token];
          return email === undefined
            ? { data: { user: null }, error: { message: "invalid JWT" } }
            : { data: { user: { id: "op", email } }, error: null };
        });
      },
      admin: {
        async listUsers(opcoes) {
          return resultado("listUsers", [opcoes], () => {
            const { page, perPage } = opcoes;
            return { data: { users: mundo().auth.slice((page - 1) * perPage, page * perPage) }, error: null };
          });
        },
        async createUser(attrs) {
          return resultado("createUser", [attrs], () => {
            if (mundo().auth.some((a) => (a.email || "").toLowerCase() === String(attrs.email).toLowerCase())) {
              return { data: { user: null }, error: { message: "already registered" } };
            }
            mundo().proxAuth += 1;
            const novo = { id: `auth-${mundo().proxAuth}`, email: attrs.email, user_metadata: attrs.user_metadata };
            mundo().auth.push(novo);
            return { data: { user: novo }, error: null };
          });
        },
        async updateUserById(id, patch) {
          return resultado("updateUserById", [id, patch], () => {
            const alvo = mundo().auth.find((a) => a.id === id);
            if (!alvo) return { data: { user: null }, error: { message: "User not found" } };
            const { password, ...resto } = patch;
            Object.assign(alvo, resto);
            if (password !== undefined) alvo.senha = password;
            return { data: { user: alvo }, error: null };
          });
        },
        async deleteUser(id) {
          return resultado("deleteUser", [id], () => {
            mundo().auth = mundo().auth.filter((a) => a.id !== id);
            return { data: null, error: null };
          });
        },
      },
    },
  };
}
