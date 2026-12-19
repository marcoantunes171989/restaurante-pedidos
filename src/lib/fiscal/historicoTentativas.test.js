// Histórico de tentativas de emissão: agrupamento dos eventos por envio à SEFAZ, resultado, causa e ação sugerida.
import { it, describe, expect } from "vitest";
import {
  agruparTentativas, analiseDoResultado, camposTecnicos, categoriaDoEvento,
  fraseDaTentativa, resultadoDoEvento, resumoDasTentativas,
} from "./historicoTentativas";

// ---------------------------------------------------------------- Fábricas de eventos
let contadorDeEventos = 0;

// Evento do log fiscal no dia 20/11/2026 (UTC) na hora informada.
function criarEvento(tipo, hora, payload = {}, extras = {}) {
  contadorDeEventos += 1;
  return { id: `e${contadorDeEventos}`, tipo, criado_em: `2026-11-20T${hora}Z`, payload, status_anterior: null, status_novo: null, ...extras };
}

const eventoEnvio = (hora) => criarEvento("SEFAZ_ENVIADO", hora, { xMotivo: "Enviando à SEFAZ" }, { status_novo: "enviado" });

// Sequência real da NFC-e 1: três tentativas com problema (sem resposta, falha técnica e rejeição 704),
// refeita com rejeição 209, manutenção fiscal e um último envio ainda sem resposta.
const LOG_DA_NFCE_1 = [
  criarEvento("RESERVADO", "13:31:12"),
  criarEvento("DADOS_MONTADOS", "13:31:14"),
  eventoEnvio("13:31:15"),
  criarEvento("SEFAZ_ERRO", "13:43:32", { cStat: 217, xMotivo: "Não chegou à SEFAZ: pode reenviar com segurança." }),
  eventoEnvio("14:06:05"),
  criarEvento("SEFAZ_ERRO", "14:06:13", { falhaInterna: true, etapa: "envio", tipoErro: "ENOENT", detalhe: "no such file" }),
  eventoEnvio("15:09:55"),
  criarEvento("SEFAZ_REJEITADO", "15:09:56", { cStat: 704, xMotivo: "Rejeição: Data-Hora de emissão atrasada" }),
  criarEvento("REFEITO", "15:11:52"),
  criarEvento("DADOS_MONTADOS", "15:11:53"),
  eventoEnvio("15:11:54"),
  criarEvento("SEFAZ_REJEITADO", "15:11:55", { cStat: 209, xMotivo: "Rejeição: IE do emitente inválida" }),
  criarEvento("MANUTENCAO_FISCAL", "16:00:00", { motivo: "Corrigir IE", usuario: { nome: "Marco" }, alteracoes: [{ campo: "Emitente › IE", de: "1", para: "2" }] }),
  criarEvento("DH_EMISSAO_RENOVADA", "16:00:30", { dhEmiAnterior: "a", dhEmi: "b" }),
  eventoEnvio("16:01:00"),
];

const UM_MINUTO_MS = 60 * 1000;
const UM_SEGUNDO_MS = 1000;

describe("agrupamento por tentativa de envio", () => {
  const agrupado = agruparTentativas(LOG_DA_NFCE_1);

  it("cada envio à SEFAZ abre uma tentativa; consulta sem envio aberto não vira tentativa", () => {
    const resumoPorTentativa = agrupado.tentativas.map((tentativa) => [tentativa.numero, tentativa.resultado.tipo]);
    expect(resumoPorTentativa).toEqual([[1, "nao_recebida"], [2, "tecnica"], [3, "rejeitada"], [4, "rejeitada"], [5, "em_andamento"]]);
  });

  it("envio sem resposta seguido de novo envio vira 'interrompida'; só a última pode estar em andamento", () => {
    const sequencia = agruparTentativas([eventoEnvio("10:00:00"), eventoEnvio("10:00:05"), criarEvento("SEFAZ_AUTORIZADO", "10:00:07", { cStat: 100 })]);
    expect(sequencia.tentativas.map((tentativa) => tentativa.resultado.tipo)).toEqual(["interrompida", "autorizada"]);
    expect(analiseDoResultado(sequencia.tentativas[0].resultado).acao).toMatch(/tentativa seguinte/);
  });

  it("o preparo anterior ao envio (reserva, dados montados, refeito, manutenção, data renovada) fica na própria tentativa", () => {
    const tiposDoPreparo = (indice) => agrupado.tentativas[indice].preparo.map((evento) => evento.tipo);
    expect(tiposDoPreparo(0)).toEqual(["RESERVADO", "DADOS_MONTADOS"]);
    expect(tiposDoPreparo(3)).toEqual(["REFEITO", "DADOS_MONTADOS"]);
    expect(tiposDoPreparo(4)).toEqual(["MANUTENCAO_FISCAL", "DH_EMISSAO_RENOVADA"]);
    expect(agrupado.tentativas[4].manutencoes).toHaveLength(1);
  });

  it("a duração vai do envio ao resultado; sem resultado a tentativa fica em andamento e sem duração", () => {
    expect(agrupado.tentativas[2].duracaoMs).toBe(1 * UM_SEGUNDO_MS);
    expect(agrupado.tentativas[0].duracaoMs).toBe(12 * UM_MINUTO_MS + 17 * UM_SEGUNDO_MS);
    expect(agrupado.tentativas[4]).toMatchObject({ aberta: true, duracaoMs: null });
  });

  it("sem eventos não há nada; eventos apenas de preparo vão para 'depois'", () => {
    const semEventos = agruparTentativas([]);
    expect(semEventos).toEqual({ tentativas: [], depois: [] });
    const apenasPreparo = agruparTentativas([criarEvento("RESERVADO", "10:00:00"), criarEvento("MANUTENCAO_FISCAL", "10:05:00", {})]);
    expect(apenasPreparo.tentativas).toEqual([]);
    expect(apenasPreparo.depois).toHaveLength(2);
  });

  it("ordena por data mesmo quando os eventos chegam invertidos", () => {
    const invertido = agruparTentativas([...LOG_DA_NFCE_1].reverse());
    expect(invertido.tentativas.map((tentativa) => tentativa.resultado.tipo)).toEqual(agrupado.tentativas.map((tentativa) => tentativa.resultado.tipo));
  });

  it("resumo exibido no topo da tela", () => {
    expect(resumoDasTentativas(agrupado)).toMatchObject({ envios: 5, rejeicoes: 2, falhasTecnicas: 1, manutencoes: 1 });
  });
});

describe("resultado da tentativa, causa provável e ação indicada", () => {
  it("classifica autorizada, rejeitada, falha técnica antes e depois do envio, sem resposta e sem confirmação", () => {
    expect(resultadoDoEvento(criarEvento("SEFAZ_AUTORIZADO", "10:00:00", { cStat: 100, protocolo: "135" }))).toMatchObject({ tipo: "autorizada", protocolo: "135" });
    expect(resultadoDoEvento(criarEvento("SEFAZ_REJEITADO", "10:00:00", { cStat: 209 })).titulo).toBe("Rejeitada pela SEFAZ (código 209)");
    expect(resultadoDoEvento(criarEvento("SEFAZ_ERRO", "10:00:00", { falhaInterna: true, etapa: "envio" })).tipo).toBe("tecnica");
    expect(resultadoDoEvento(criarEvento("SEFAZ_ENVIADO", "10:00:00", { falhaInterna: true, etapa: "apos_envio" })).tipo).toBe("tecnica_apos");
    expect(resultadoDoEvento(criarEvento("SEFAZ_ERRO", "10:00:00", {})).tipo).toBe("sem_resposta");
    expect(resultadoDoEvento(criarEvento("SEFAZ_ENVIADO", "10:00:00", { consultou: true })).tipo).toBe("sem_confirmacao");
  });

  it("códigos conhecidos informam causa e ação; código desconhecido manda ler o motivo", () => {
    expect(analiseDoResultado({ tipo: "rejeitada", cStat: 209 })).toMatchObject({
      causa: expect.stringMatching(/Inscrição Estadual/), acao: expect.stringMatching(/Dados da Empresa/), quem: "cliente",
    });
    const rejeicao = (cStat) => analiseDoResultado({ tipo: "rejeitada", cStat });
    expect(rejeicao(373).quem).toBe("tecnico");
    expect(rejeicao(704).acao).toMatch(/Reenvie/);
    expect(rejeicao(301).quem).toBe("contador");
    const desconhecido = analiseDoResultado({ tipo: "rejeitada", cStat: 999, xMotivo: "Rejeição: algo novo" });
    expect(desconhecido.causa).toBe("Rejeição: algo novo");
    expect(desconhecido.acao).toMatch(/Manutenção fiscal/);
  });

  it("falha técnica antes do envio permite reenviar com segurança; depois do envio manda consultar primeiro", () => {
    const acaoDaFalha = (tipo) => analiseDoResultado({ tipo }).acao;
    expect(acaoDaFalha("tecnica")).toMatch(/Reenviar é seguro/);
    expect(acaoDaFalha("tecnica_apos")).toMatch(/Consultar na SEFAZ antes de reenviar/);
  });
});

describe("categorias, campos técnicos e frase da tentativa", () => {
  it("classifica o evento em envio, manutenção ou sistema", () => {
    const categoriaDe = (tipo) => categoriaDoEvento({ tipo });
    expect(categoriaDe("SEFAZ_REJEITADO")).toBe("envio");
    expect(categoriaDe("MANUTENCAO_FISCAL")).toBe("manutencao");
    expect(categoriaDe("RESERVADO")).toBe("sistema");
    expect(categoriaDe("DH_EMISSAO_RENOVADA")).toBe("sistema");
  });

  it("os campos técnicos trazem apenas o que existe no evento", () => {
    const eventoDeFalha = criarEvento(
      "SEFAZ_ERRO", "10:00:00",
      { falhaInterna: true, etapa: "envio", tipoErro: "ENOENT", detalhe: "no such file" },
      { status_anterior: "enviado", status_novo: "erro" },
    );
    expect(camposTecnicos(eventoDeFalha)).toEqual([
      ["Evento", "SEFAZ_ERRO"],
      ["Mudança de situação", "enviado → erro"],
      ["Etapa da falha", "envio"],
      ["Tipo do erro", "ENOENT"],
      ["Detalhe do erro", "no such file"],
    ]);
  });

  it("frase curta que resume a tentativa", () => {
    const agrupado = agruparTentativas(LOG_DA_NFCE_1);
    expect(fraseDaTentativa(agrupado.tentativas[2])).toBe("Tentativa 3: Rejeitada pela SEFAZ (código 704) em 1 s.");
  });
});
