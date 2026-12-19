// CRUD genérico dos cadastros fiscais, em escopo de módulo para não criar
// closures no corpo de render.
//  - `ctx` traz permissão, estado e utilitários (notify, auditar...);
//  - `cfg` descreve a tabela: rótulo, entidade, campos e funções de banco.
import { gerarIdLocal } from "./idsLocais";

const SEM_PERMISSAO_ADMIN = "Sem permissão administrativa.";
const SEM_PERMISSAO_CENTRAL = "Apenas o super administrador pode alterar a Central Fiscal.";
const mensagemDe = (erro) => erro.message || erro;
const comparaTexto = (a, b) => String(a ?? "").localeCompare(String(b ?? ""));

// ── Cadastros simples da loja (CFOP, PIS, COFINS, IPI, CEST) ──

export async function fiscalCrudAdd(ctx, cfg, dados) {
  if (!ctx.podeAdmin) return ctx.notify("error", SEM_PERMISSAO_ADMIN);
  if (!String(dados?.[cfg.campoObrig] || "").trim()) {
    return ctx.notify("error", `Informe o campo obrigatório do ${cfg.rotulo}.`);
  }
  const novo = { ...dados, [cfg.campoObrig]: String(dados[cfg.campoObrig]).trim(), lojaId: ctx.lojaAtual };
  try {
    const salvo = ctx.dbReady ? await cfg.inserirFn(novo) : { ...novo, id: gerarIdLocal(), ativo: true };
    cfg.setState((atual) => [...atual, salvo].sort((a, b) => comparaTexto(a[cfg.ordenarPor], b[cfg.ordenarPor])));
  } catch (erro) {
    ctx.notify("error", `Erro ao salvar ${cfg.rotulo}: ` + mensagemDe(erro));
    return;
  }
  ctx.auditar("criar", cfg.entidade, null, { [cfg.campoObrig]: novo[cfg.campoObrig] });
  ctx.notify("success", `${cfg.rotulo} cadastrado.`);
  return true;
}

export async function fiscalCrudEditar(ctx, cfg, id, dados) {
  if (!ctx.podeAdmin) return ctx.notify("error", SEM_PERMISSAO_ADMIN);
  cfg.setState((atual) => atual.map((x) => (x.id === id ? { ...x, ...dados } : x)));
  if (ctx.dbReady) {
    try {
      await cfg.atualizarFn(id, dados);
    } catch (erro) {
      ctx.notify("error", `Erro ao salvar ${cfg.rotulo}: ` + mensagemDe(erro));
    }
  }
  ctx.auditar("editar", cfg.entidade, id);
  return true;
}

export async function fiscalCrudRemover(ctx, cfg, id) {
  if (!ctx.podeAdmin) return ctx.notify("error", SEM_PERMISSAO_ADMIN);
  cfg.setState((atual) => atual.filter((x) => x.id !== id));
  if (ctx.dbReady) {
    try {
      await cfg.excluirFn(id);
    } catch (erro) {
      ctx.notify("error", `Erro ao excluir ${cfg.rotulo}: ` + mensagemDe(erro));
    }
  }
  ctx.auditar("excluir", cfg.entidade, id);
}

// ── Catálogos GLOBAIS da Central Fiscal (migration 085): sem lojaId, e só o
// super administrador escreve ──

export async function catalogoCrudAdd(ctx, cfg, dados) {
  if (!ctx.ehSuper) return ctx.notify("error", SEM_PERMISSAO_CENTRAL);
  const codigo = String(dados?.codigo || "").trim();
  if (!codigo) return ctx.notify("error", `Informe o código do ${cfg.rotulo}.`);
  const novo = { ...dados, codigo, criadoPor: ctx.usuarioId };
  try {
    const salvo = ctx.dbReady ? await cfg.inserirFn(novo) : { ...novo, id: gerarIdLocal(), ativo: true };
    cfg.setState((atual) => [...atual, salvo].sort((a, b) => comparaTexto(a.codigo, b.codigo)));
  } catch (erro) {
    const duplicado = String(erro?.code) === "23505" || /duplicate|unique/i.test(erro?.message || "");
    ctx.notify(
      "error",
      duplicado
        ? `Já existe um ${cfg.rotulo} com o código ${codigo}.`
        : `Erro ao salvar ${cfg.rotulo}: ` + mensagemDe(erro),
    );
    return;
  }
  ctx.auditar("criar", cfg.entidade, null, { codigo });
  ctx.notify("success", `${cfg.rotulo} cadastrado na Central Fiscal.`);
  return true;
}

export async function catalogoCrudEditar(ctx, cfg, id, dados) {
  if (!ctx.ehSuper) return ctx.notify("error", SEM_PERMISSAO_CENTRAL);
  cfg.setState((atual) => atual.map((x) => (x.id === id ? { ...x, ...dados } : x)));
  if (ctx.dbReady) {
    try {
      await cfg.atualizarFn(id, { ...dados, atualizadoPor: ctx.usuarioId });
    } catch (erro) {
      ctx.notify("error", `Erro ao salvar ${cfg.rotulo}: ` + mensagemDe(erro));
    }
  }
  ctx.auditar("editar", cfg.entidade, id);
  return true;
}

export async function catalogoCrudRemover(ctx, cfg, id) {
  if (!ctx.ehSuper) return ctx.notify("error", SEM_PERMISSAO_CENTRAL);
  cfg.setState((atual) => atual.filter((x) => x.id !== id));
  if (ctx.dbReady) {
    try {
      await cfg.excluirFn(id);
    } catch (erro) {
      ctx.notify("error", `Erro ao excluir ${cfg.rotulo}: ` + mensagemDe(erro));
    }
  }
  ctx.auditar("excluir", cfg.entidade, id);
}
