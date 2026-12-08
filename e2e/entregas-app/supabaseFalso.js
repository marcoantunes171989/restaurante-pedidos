// Banco FALSO (só para e2e/entregadores-canais.mjs): responde às funções que a tela
// Entregadores chama, sem rede. Confirmar o código grava em window.__confirmacoes.
const entregadores = [
  { id: 1, lojaId: 9, nome: "Carlos Moto", telefone: "11988887777", ativo: true, usuarioId: 7 },
  { id: 2, lojaId: 9, nome: "Duda Bike", telefone: "11977776666", ativo: true, usuarioId: null },
];
export const supabase = {
  rpc: async (nome, args) => {
    if (nome === "app_listar_entregadores") return { data: entregadores, error: null };
    if (nome === "app_minhas_entregas") return { data: window.__minhasEntregas || [], error: null };
    if (nome === "app_entrega_confirmar") {
      (window.__confirmacoes ||= []).push(args);
      const ok = args.p_codigo === "4321";
      return { data: ok ? { ok: true, codigo: "confirmado" } : { ok: false, codigo: "codigo_incorreto", tentativasRestantes: 4 }, error: null };
    }
    return { data: null, error: { message: `função ${nome} não simulada` } };
  },
};
