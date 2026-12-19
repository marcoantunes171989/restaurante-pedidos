// ════════════════════════════════════════════════════════════
//  Quem recebe a notificação de pedido — função PURA (sem Deno/IO),
//  usada pela Edge Function notificacoes-push e testada pelo vitest.
//
//  Regra:
//   • Novo pedido  → todo usuário ativo da loja.
//   • Caixa        → usuários da loja com acesso ao Caixa.
//   • Administrador geral (super admin, sem loja fixa) → recebe os dois
//     tipos SE tiver aparelho ativo com aquela loja em foco.
//   • Preferências por usuário (push desligado / tipo desligado) valem
//     para todos; sem linha de preferência = tudo ligado.
// ════════════════════════════════════════════════════════════

const OP_MODULOS = ["op_pedidos", "op_cozinha", "op_bar", "op_caixa"];

/** Mesma derivação de acesso operacional do front (acessosOperacionais, src/App.jsx). */
export function acessosOperacionais(idsAcesso, superAdmin) {
  const ids = idsAcesso || [];
  const tem = (id) => ids.includes(id);

  const acessoTotal = !!superAdmin || tem("admin") || OP_MODULOS.every(tem);
  if (acessoTotal) return { pedidos: true, cozinha: true, bar: true, caixa: true };

  const usaModulosEspecificos = tem("op_managed") || OP_MODULOS.some(tem);
  if (usaModulosEspecificos) {
    return { pedidos: tem("op_pedidos"), cozinha: tem("op_cozinha"), bar: tem("op_bar"), caixa: tem("op_caixa") };
  }

  // Legado: "kitchen" dava Pedidos, Cozinha e Bar; "cashier" dava o Caixa.
  const legadoCozinha = tem("kitchen");
  return { pedidos: legadoCozinha, cozinha: legadoCozinha, bar: legadoCozinha, caixa: tem("cashier") };
}

/**
 * @param {{evento:string, usuariosLoja:object[], superAdminsEmFoco:object[], prefs:object[]}} p
 * @returns {object[]} usuários elegíveis (sem duplicados)
 */
export function escolherDestinatarios({ evento, usuariosLoja, superAdminsEmFoco, prefs }) {
  const eventoDoCaixa = evento === "caixa_aguardando";
  const prefsPorUsuario = new Map((prefs || []).map((pref) => [pref.usuario_id, pref]));

  // Chave = id do usuário: quem aparece nas duas listas entra uma vez só.
  const candidatos = new Map();
  for (const usuario of usuariosLoja || []) {
    if (!usuario || usuario.ativo === false) continue;
    const semAcessoAoCaixa = eventoDoCaixa && !acessosOperacionais(usuario.ids_acesso, !!usuario.super_admin).caixa;
    if (semAcessoAoCaixa) continue;
    candidatos.set(usuario.id, usuario);
  }
  for (const usuario of superAdminsEmFoco || []) {
    if (!usuario || usuario.ativo === false || !usuario.super_admin) continue;
    candidatos.set(usuario.id, usuario);
  }

  return [...candidatos.values()].filter((usuario) => {
    const pref = prefsPorUsuario.get(usuario.id);
    if (!pref) return true; // sem preferência salva ainda: padrão ligado
    if (pref.push_ativo === false) return false;
    return eventoDoCaixa ? pref.alerta_caixa !== false : pref.alerta_novo_pedido !== false;
  });
}
