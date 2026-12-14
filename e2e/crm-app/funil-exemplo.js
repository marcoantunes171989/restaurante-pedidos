// Funil de vendas de exemplo, em memória (sem banco): o quadro responde como o servidor responderia.
// Serve à prévia (e2e/crm-app) e aos testes da tela.
import { etapasDoModelo, hojeLocal } from "../../src/lib/crmFunil.js";

export function criarFunilDeExemplo(agora = new Date(), registrar = () => {}) {
  const dias = (n) => new Date(agora.getTime() - n * 86400000).toISOString();
  let serie = 100;
  const comIds = (lista) => lista.map((e) => ({ ...e, id: e.id || (serie += 1) }));
  const funis = [{ id: 1, nome: "Encomendas e eventos", etapas: comIds(etapasDoModelo("encomendas")) }];
  const [e1, e2, e3, e4] = funis[0].etapas.map((e) => e.id);
  const motivos = ["Preço", "Prazo de entrega", "Fechou com outro", "Desistiu", "Não respondeu"].map((nome, i) => ({ id: i + 1, nome, ativo: true }));
  const op = (id, titulo, contato_nome, etapa_id, valor, parado, extra = {}) => ({ id, funil_id: 1, titulo, contato_nome, etapa_id, valor, etapa_desde: dias(parado), status: "aberta", telefone: `1899999000${id % 10}`, ...extra });
  let ops = [
    op(1, "Aniversário de 40 pessoas", "Maria Souza", e1, 1800, 0),
    op(2, "Marmitas da obra", "João Lima", e1, 950, 3),
    op(3, "Coffee break mensal", "Ana Costa", e2, 620, 1),
    op(4, "Confraternização de fim de ano", "Carlos Mendes", e2, 3200, 6),
    op(5, "Casamento no sítio", "Fernanda Alves", e3, 7400, 1),
    op(6, "Buffet da escola", "Rafael Dias", e4, 1500, 2),
    op(7, "Jantar da diretoria", "Luiza Prado", e4, 980, 0, { status: "ganha", fechado_em: dias(5) }),
    op(8, "Lanche do torneio", "Diego Pires", e2, 430, 0, { status: "perdida", motivo_perda_id: 1, fechado_em: dias(9) }),
  ];
  const mudar = (id, dado) => { ops = ops.map((o) => (o.id === id ? { ...o, ...dado } : o)); };
  const hoje = hojeLocal(agora);
  const dataEm = (n) => hojeLocal(new Date(agora.getTime() + n * 86400000));
  let tarefas = [
    { id: 1, oportunidade_id: 2, tipo: "whatsapp", titulo: "Enviar o cardápio de marmitas", para: dataEm(-1), automatica: false, feita_em: null },
    { id: 2, oportunidade_id: 4, tipo: "ligacao", titulo: "Ligar para fechar a data", para: hoje, automatica: false, feita_em: null },
    { id: 3, oportunidade_id: 5, tipo: "reuniao", titulo: "Degustação no sítio", para: dataEm(4), automatica: false, feita_em: null },
  ];
  const automacoes = [{ etapa_id: e2, tipo: "ligacao", titulo: "Ligar para confirmar o orçamento", dias: 2 }];
  const eventos = [{ id: 1, op: 2, tipo: "criada", texto: 'Criada em "Pedido de orçamento"', autor: "carla@exemplo", criado_em: dias(3) }];
  const registrarEvento = (opId, tipo, texto) => eventos.unshift({ id: (serie += 1), op: opId, tipo, texto, autor: "carla@exemplo", criado_em: agora.toISOString() });
  const automatizar = (opId, etapaId) => {
    const a = automacoes.find((x) => x.etapa_id === etapaId);
    if (a && !tarefas.some((t) => t.oportunidade_id === opId && !t.feita_em && t.titulo === a.titulo)) {
      tarefas.push({ id: (serie += 1), oportunidade_id: opId, tipo: a.tipo, titulo: a.titulo, para: dataEm(a.dias), automatica: true, feita_em: null });
    }
  };
  const funilDa = (etapaId) => funis.find((f) => f.etapas.some((e) => e.id === etapaId))?.id;

  let meta = { valor: 12000, quantidade: 6 };
  let formulario = null;
  return {
    relatorio: async (_l, funilId, { de, ate }) => {
      registrar("relatorio", { funilId, de, ate });
      return {
        criadas: 8, valor_criado: 16880, ganhas: 1, valor_ganho: 980, perdidas: 1, valor_perdido: 430, dias_para_ganhar: 6.5,
        por_motivo: [{ nome: "Preço", qtd: 1, valor: 430 }],
        por_origem: [{ origem: "instagram", criadas: 5, ganhas: 1, valor_ganho: 980 }, { origem: "formulario", criadas: 3, ganhas: 0, valor_ganho: 0 }],
        por_responsavel: [{ responsavel: "Carla", ganhas: 1, perdidas: 1, valor_ganho: 980 }],
        meta: { mes: `${ate.slice(0, 7)}-01`, ...meta, feito_valor: 980, feito_quantidade: 1 },
      };
    },
    salvarMeta: async (_l, _f, d) => { registrar("salvarMeta", d); meta = { valor: d.valor, quantidade: d.quantidade }; },
    formularioLer: async () => structuredClone(formulario),
    formularioSalvar: async (_l, d) => { registrar("formularioSalvar", d); formulario = { ...d, codigo: "0123456789abcdef0123456789abcdef" }; return structuredClone(formulario); },
    quadro: async (_l, id) => {
      const funil = funis.find((f) => f.id === id) || funis[0];
      return structuredClone({ funil_id: funil.id, funis, motivos, oportunidades: ops.filter((o) => o.funil_id === funil.id) });
    },
    iniciar: async () => 1,
    salvarFunil: async (_l, f) => {
      registrar("salvarFunil", f);
      const id = f.id || (serie += 1);
      const novo = { id, nome: f.nome, etapas: comIds(f.etapas) };
      const i = funis.findIndex((x) => x.id === id);
      if (i >= 0) funis[i] = novo; else funis.push(novo);
      return id;
    },
    excluirFunil: async (_l, id) => { registrar("excluirFunil", id); funis.splice(funis.findIndex((f) => f.id === id), 1); },
    salvar: async (_l, d) => {
      registrar("salvar", d);
      if (d.id) mudar(d.id, { ...d, funil_id: funilDa(d.etapa_id) });
      else ops = [...ops, { ...d, id: (serie += 1), funil_id: funilDa(d.etapa_id), status: "aberta", etapa_desde: agora.toISOString() }];
    },
    mover: async (_l, id, etapa_id) => { registrar("mover", { id, etapa_id }); mudar(id, { etapa_id, etapa_desde: agora.toISOString() }); registrarEvento(id, "etapa", "Mudou de etapa"); automatizar(id, etapa_id); },
    fechar: async (_l, id, status, motivo_perda_id) => { registrar("fechar", { id, status, motivo_perda_id }); mudar(id, { status, motivo_perda_id, fechado_em: agora.toISOString() }); },
    excluir: async (_l, id) => { registrar("excluir", id); ops = ops.filter((o) => o.id !== id); },
    rotina: async (_l, funilId) => structuredClone({ atividades: tarefas.filter((t) => ops.some((o) => o.id === t.oportunidade_id && o.funil_id === funilId)), automacoes }),
    pendencias: async () => tarefas.filter((t) => !t.feita_em && t.para <= hoje && ops.some((o) => o.id === t.oportunidade_id && o.status === "aberta")).length,
    historico: async (_l, { oportunidadeId, telefone } = {}) => eventos
      .map((e) => ({ ...e, oportunidade: ops.find((o) => o.id === e.op)?.titulo }))
      .filter((e) => (oportunidadeId ? e.op === oportunidadeId : ops.some((o) => o.id === e.op && o.telefone === telefone))),
    salvarNota: async (_l, opId, texto) => { registrar("salvarNota", { opId, texto }); registrarEvento(opId, "nota", texto); },
    salvarAtividade: async (_l, d) => { registrar("salvarAtividade", d); tarefas.push({ ...d, id: (serie += 1), automatica: false, feita_em: null }); },
    concluirAtividade: async (_l, id, feita) => {
      registrar("concluirAtividade", { id, feita });
      const t = tarefas.find((x) => x.id === id); t.feita_em = feita ? agora.toISOString() : null;
      if (feita) registrarEvento(t.oportunidade_id, "tarefa", `Tarefa feita: ${t.titulo}`);
    },
    excluirAtividade: async (_l, id) => { registrar("excluirAtividade", id); tarefas = tarefas.filter((t) => t.id !== id); },
    salvarAutomacao: async (_l, etapa_id, d) => {
      registrar("salvarAutomacao", { etapa_id, ...d });
      const i = automacoes.findIndex((a) => a.etapa_id === etapa_id);
      if (i >= 0) automacoes.splice(i, 1);
      if (d.titulo.trim()) automacoes.push({ etapa_id, ...d });
    },
    salvarMotivo: async (_l, m) => {
      registrar("salvarMotivo", m);
      const atual = motivos.find((x) => x.id === m.id);
      if (atual) Object.assign(atual, m); else motivos.push({ id: (serie += 1), nome: m.nome, ativo: true });
    },
  };
}
