// Prazo de cancelamento da NFC-e no navegador: 30 minutos a partir da autorização.
import { it, describe, expect } from "vitest";
import {
  nfceForaDoPrazo, textoContagem, podeCancelarNfce, janelaCancelamentoNfce, prazoCancelamentoNfceMin,
} from "./prazoCancelamento";

// ---------------------------------------------------------------- Cena padrão
const AUTORIZACAO = "2026-11-20T15:00:00Z";
const MS_POR_MINUTO = 60000;
const NFCE_AUTORIZADA = {
  modelo: 65, status: "autorizado", protocolo: "135", chave: "3".repeat(44),
  tpEmis: 1, contingenciaNumero: null, dhAutorizacao: AUTORIZACAO,
};

// Instante que fica a N minutos da autorização.
const minutosAposAutorizar = (minutos) => new Date(new Date(AUTORIZACAO).getTime() + minutos * MS_POR_MINUTO);

describe("prazo de cancelamento por UF", () => {
  it("o teto de 30 minutos vale para SP, MG e demais UFs", () => {
    const ufsConsultadas = ["SP", "MG", "RJ", "BA", "", undefined];
    for (const uf of ufsConsultadas) {
      expect(prazoCancelamentoNfceMin(uf)).toBe(30);
    }
  });
});

describe("janela de tempo do cancelamento", () => {
  it("contados 30 minutos da autorização: dentro até 29:59 e fora a partir de 30:00", () => {
    expect(janelaCancelamentoNfce({ dhAutorizacao: AUTORIZACAO, uf: "SP", agora: minutosAposAutorizar(0) }))
      .toMatchObject({ aplicavel: true, dentro: true, prazoMin: 30, restanteMs: 30 * MS_POR_MINUTO });
    const umSegundoAntesDoLimite = new Date(minutosAposAutorizar(30).getTime() - 1000);
    expect(janelaCancelamentoNfce({ dhAutorizacao: AUTORIZACAO, uf: "SP", agora: umSegundoAntesDoLimite }).dentro).toBe(true);
    expect(janelaCancelamentoNfce({ dhAutorizacao: AUTORIZACAO, uf: "SP", agora: minutosAposAutorizar(30) }).dentro).toBe(false);
  });

  it("sem data de autorização a regra não se aplica", () => {
    const semAutorizacao = janelaCancelamentoNfce({ dhAutorizacao: null });
    expect(semAutorizacao.aplicavel).toBe(false);
  });

  it("textoContagem formata o tempo restante", () => {
    const dozeMinutosE34Segundos = 12 * 60000 + 34000;
    expect(textoContagem(dozeMinutosE34Segundos)).toBe("12:34");
    expect(textoContagem(-5)).toBe("00:00");
  });
});

describe("notas que aparecem na lista de cancelamento", () => {
  const contextoAos = (minutos) => ({ uf: "SP", agora: minutosAposAutorizar(minutos) });

  it("NFC-e autorizada, normal e dentro do prazo pode ser cancelada", () => expect(podeCancelarNfce(NFCE_AUTORIZADA, contextoAos(10))).toBe(true));

  it("não pode: fora do prazo, não autorizada, NF-e, sem protocolo, em contingência ou coberta por contingência", () => {
    expect(podeCancelarNfce(NFCE_AUTORIZADA, contextoAos(31))).toBe(false);
    for (const status of ["rejeitado", "enviado", "erro", "cancelado", "reservado", "contingencia"]) {
      expect(podeCancelarNfce({ ...NFCE_AUTORIZADA, status }, contextoAos(5)), status).toBe(false);
    }
    expect(podeCancelarNfce({ ...NFCE_AUTORIZADA, modelo: 55 }, contextoAos(5))).toBe(false);
    expect(podeCancelarNfce({ ...NFCE_AUTORIZADA, protocolo: null }, contextoAos(5))).toBe(false);
    expect(podeCancelarNfce({ ...NFCE_AUTORIZADA, tpEmis: 9 }, contextoAos(5))).toBe(false);
    expect(podeCancelarNfce({ ...NFCE_AUTORIZADA, contingenciaNumero: 4 }, contextoAos(5))).toBe(false);
    expect(podeCancelarNfce({ ...NFCE_AUTORIZADA, dhAutorizacao: null }, contextoAos(5))).toBe(false);
  });

  it("nfceForaDoPrazo considera só NFC-e autorizada que já passou do prazo", () => {
    expect(nfceForaDoPrazo(NFCE_AUTORIZADA, contextoAos(45))).toBe(true);
    expect(nfceForaDoPrazo(NFCE_AUTORIZADA, contextoAos(10))).toBe(false);
    expect(nfceForaDoPrazo({ ...NFCE_AUTORIZADA, status: "cancelado" }, contextoAos(45))).toBe(false);
  });
});
