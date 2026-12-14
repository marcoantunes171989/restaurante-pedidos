// Funil de vendas de exemplo, em memória (sem banco): o quadro responde como o servidor responderia.
// Serve à prévia (e2e/crm-app) e aos testes da tela.
import { etapasDoModelo } from "../../src/lib/crmFunil.js";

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
  const funilDa = (etapaId) => funis.find((f) => f.etapas.some((e) => e.id === etapaId))?.id;

  return {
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
    mover: async (_l, id, etapa_id) => { registrar("mover", { id, etapa_id }); mudar(id, { etapa_id, etapa_desde: agora.toISOString() }); },
    fechar: async (_l, id, status, motivo_perda_id) => { registrar("fechar", { id, status, motivo_perda_id }); mudar(id, { status, motivo_perda_id, fechado_em: agora.toISOString() }); },
    excluir: async (_l, id) => { registrar("excluir", id); ops = ops.filter((o) => o.id !== id); },
    salvarMotivo: async (_l, m) => {
      registrar("salvarMotivo", m);
      const atual = motivos.find((x) => x.id === m.id);
      if (atual) Object.assign(atual, m); else motivos.push({ id: (serie += 1), nome: m.nome, ativo: true });
    },
  };
}
