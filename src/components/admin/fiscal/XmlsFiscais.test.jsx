/** @vitest-environment jsdom -- DOM simulado */
import { act } from "react"
import { createRoot } from "react-dom/client"
import { unzipSync } from "fflate"
import { afterEach, describe, expect, it, vi } from "vitest"
import XmlsFiscais from "./XmlsFiscais"

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// ---------------------------------------------------------------------------
// Estado compartilhado entre os testes (recriado a cada montagem)
// ---------------------------------------------------------------------------
let raiz = null
let recipiente = null
let rpcFalso = null
let blobsGerados = []

afterEach(() => {
  if (raiz) {
    act(() => raiz.unmount())
  }
  recipiente?.remove()
  raiz = null
  recipiente = null
  vi.restoreAllMocks()
})

// ---------------------------------------------------------------------------
// Dados de exemplo: duas NFC-e (modelo 65, uma cancelada) e uma NF-e (modelo 55)
// ---------------------------------------------------------------------------
const CHAVE_NFCE_AUTORIZADA = "35261144422195000133650010000000011234567890"
const CHAVE_NFCE_CANCELADA = "35261144422195000133650010000000021234567891"
const CHAVE_NFE = "35261144422195000133550010000000031234567892"

function criarNota(campos) {
  return {
    serie: 1,
    ambiente: "homologacao",
    tp_emis: 1,
    ...campos,
    quando: campos.dh_autorizacao,
  }
}

const NOTAS_PADRAO = [
  criarNota({
    id: "n1",
    modelo: 65,
    numero: 1,
    status: "autorizado",
    chave: CHAVE_NFCE_AUTORIZADA,
    protocolo: "135",
    valor_total: 36.9,
    dh_autorizacao: "2026-11-20T15:00:00Z",
  }),
  criarNota({
    id: "n2",
    modelo: 65,
    numero: 2,
    status: "cancelado",
    chave: CHAVE_NFCE_CANCELADA,
    protocolo: "136",
    valor_total: 19.9,
    dh_autorizacao: "2026-11-19T15:00:00Z",
  }),
  criarNota({
    id: "n3",
    modelo: 55,
    numero: 3,
    status: "autorizado",
    chave: CHAVE_NFE,
    protocolo: "137",
    valor_total: 120,
    dh_autorizacao: "2026-11-18T15:00:00Z",
  }),
]

const XML_POR_NOTA = {
  n1: "<nfeProc><x>1</x></nfeProc>",
  n2: "<nfeProc><x>2</x></nfeProc>",
  n3: "<nfeProc><x>3</x></nfeProc>",
}

/** A nota cancelada acompanha o XML do evento de cancelamento (110111). */
function eventosDaNota(idNota) {
  if (idNota !== "n2") return [];
  return [{ tp_evento: "110111", n_seq: 1, xml: "<procEventoNFe/>" }]
}

function montarLinhaDeLote(idNota) {
  const nota = NOTAS_PADRAO.find((candidata) => candidata.id === idNota)
  return {
    id: idNota,
    modelo: nota.modelo,
    serie: nota.serie,
    numero: nota.numero,
    chave: nota.chave,
    status: nota.status,
    xml: XML_POR_NOTA[idNota],
    eventos: eventosDaNota(idNota),
  }
}

// ---------------------------------------------------------------------------
// Montagem da tela com Supabase falso
// ---------------------------------------------------------------------------
function criarRpcFalso({ notas, total, truncado }) {
  return vi.fn(async (nome, argumentos) => {
    if (nome === "app_fiscal_xml_buscar") {
      return { data: { ok: true, notas, total, truncado }, error: null }
    }
    if (nome === "app_fiscal_xml_lote") {
      return { data: { ok: true, xmls: argumentos.p_ids.map(montarLinhaDeLote) }, error: null }
    }
    return { data: { ok: true }, error: null }
  })
}

function montarTela({ notas = NOTAS_PADRAO, total = notas.length, truncado = false } = {}) {
  blobsGerados = []
  rpcFalso = criarRpcFalso({ notas, total, truncado })
  globalThis.URL.createObjectURL = vi.fn((blob) => {
    blobsGerados.push(blob)
    return "blob:x"
  })
  globalThis.URL.revokeObjectURL = vi.fn()

  const supabaseFalso = {
    rpc: rpcFalso,
    auth: {
      getSession: async () => ({ data: { session: { access_token: "t" } } }),
    },
  }

  recipiente = document.createElement("div")
  document.body.appendChild(recipiente)
  raiz = createRoot(recipiente)
  act(() => raiz.render(<XmlsFiscais supabase={supabaseFalso} lojaInfo={{ id: 9, nome: "Burger Station" }} />))
}

// ---------------------------------------------------------------------------
// Ajudantes de interação
// ---------------------------------------------------------------------------
const porId = (idTeste) => recipiente.querySelector(`[data-testid="${idTeste}"]`)
const datasDoPeriodo = () => [...recipiente.querySelectorAll('input[type="date"]')]
const linhasDaTabela = () => [...recipiente.querySelectorAll(`[data-testid="xmls-linha"]`)]
const caixasDeSelecao = () => [...recipiente.querySelectorAll(`[data-testid="xmls-linha"] input[type="checkbox"]`)]

const botaoComTexto = (inicio) =>
  [...recipiente.querySelectorAll("button")].find((b) => (b.textContent || "").trim().startsWith(inicio))

const aguardar = (ms = 40) =>
  act(async () => {
    await new Promise((resolver) => setTimeout(resolver, ms))
  })

/** Escreve num <input> do jeito que o React percebe (setter nativo + evento input). */
const preencherCampo = (campo, valor) =>
  act(async () => {
    const definirValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set
    definirValor.call(campo, valor)
    campo.dispatchEvent(new Event("input", { bubbles: true }))
  })

/** Troca a opção de um <select> disparando o evento change. */
const escolherOpcao = (seletor, valor) =>
  act(async () => {
    const definirValor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set
    definirValor.call(seletor, valor)
    seletor.dispatchEvent(new Event("change", { bubbles: true }))
  })

const filtrarCanceladas = (opcao) => escolherOpcao(porId("xmls-canceladas"), opcao)

async function pesquisar() {
  await act(async () => {
    porId("xmls-pesquisar").click()
  })
  await aguardar()
}

/** Intercepta o clique em <a download> e devolve a lista com os nomes de arquivo baixados. */
function capturarDownloads() {
  const nomesBaixados = []
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
    nomesBaixados.push(this.download)
  })
  return nomesBaixados
}

/** Igual a capturarDownloads, mas sem interesse nos nomes. */
function silenciarDownloads() {
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined)
}

async function lerZipBaixado() {
  return unzipSync(new Uint8Array(await blobsGerados[0].arrayBuffer()))
}

const marcarPrimeiraNota = () =>
  act(async () => {
    caixasDeSelecao()[0].click()
  })

// ---------------------------------------------------------------------------
// Cenários
// ---------------------------------------------------------------------------
describe("Tela de XMLs fiscais: busca e exportação", () => {
  it("envia período, modelo e termo ao banco e exibe as notas devolvidas", async () => {
    montarTela()
    await act(async () => {
      botaoComTexto("Datas").click()
    })
    await preencherCampo(datasDoPeriodo()[0], "2026-11-01")
    await preencherCampo(datasDoPeriodo()[1], "2026-11-20")
    await preencherCampo(porId("xmls-busca"), "xProd=burger")
    await escolherOpcao(porId("xmls-modelo"), "65")
    await pesquisar()

    expect(rpcFalso).toHaveBeenCalledWith(
      "app_fiscal_xml_buscar",
      expect.objectContaining({
        p_loja_id: 9,
        p_de: "2026-11-01T03:00:00.000Z",
        p_ate: "2026-11-21T03:00:00.000Z",
        p_modelo: 65,
        p_termo: "xProd=burger",
      }),
    )
    expect(linhasDaTabela()).toHaveLength(3)
    expect(porId("xmls-contagem").textContent).toContain("3 nota(s) encontrada(s)")
    expect(recipiente.textContent).toContain("Cancelada")
    expect(recipiente.textContent).toContain(CHAVE_NFCE_AUTORIZADA)
  })

  it("mostra aviso quando nada é encontrado e outro quando o banco nega acesso", async () => {
    montarTela({ notas: [] })
    await pesquisar()
    expect(porId("xmls-vazio")).toBeTruthy()

    act(() => raiz.unmount())
    recipiente.remove()
    montarTela()
    rpcFalso.mockImplementation(async () => ({ data: { ok: false, code: "FORBIDDEN" }, error: null }))
    await pesquisar()
    expect(porId("xmls-erro").textContent).toContain("permissão")
  })


  it("exporta as notas marcadas em ZIP, um arquivo por nota nomeado pela chave, com o evento de cancelamento", async () => {
    montarTela()
    await pesquisar()
    const caixas = caixasDeSelecao()
    await act(async () => {
      caixas[0].click()
      caixas[1].click()
    })
    expect(porId("xmls-contagem").textContent).toContain("2 selecionada(s)")
    const nomesBaixados = capturarDownloads()

    await act(async () => {
      porId("xmls-exportar-sel").click()
    })
    await aguardar(80)

    expect(rpcFalso).toHaveBeenCalledWith("app_fiscal_xml_lote", { p_ids: ["n1", "n2"] })
    expect(nomesBaixados[0]).toMatch(/^xml-fiscais-.*-2notas\.zip$/)
    const conteudoZip = unzipSync(new Uint8Array((await blobsGerados[0].arrayBuffer?.()) ?? []))
    expect(Object.keys(conteudoZip)).toEqual(
      expect.arrayContaining([
        `NFCe/${CHAVE_NFCE_AUTORIZADA}-nfce.xml`,
        `NFCe/${CHAVE_NFCE_CANCELADA}-nfce.xml`,
        `eventos/${CHAVE_NFCE_CANCELADA}-evento-110111-1.xml`,
        "indice.csv",
      ]),
    )
    expect(Object.keys(conteudoZip).some((caminho) => caminho.includes(CHAVE_NFE))).toBe(false)
  })

  it(`marca todas, escolhe canceladas "sem_evento" e exporta tudo sem a pasta de eventos`, async () => {
    montarTela()
    await pesquisar()
    await act(async () => {
      porId("xmls-todas").click()
    })
    expect(porId("xmls-contagem").textContent).toContain("3 selecionada(s)")
    await filtrarCanceladas("sem_evento")
    silenciarDownloads()

    await act(async () => {
      porId("xmls-exportar-todas").click()
    })
    await aguardar(80)

    const conteudoZip = await lerZipBaixado()
    expect(Object.keys(conteudoZip).some((caminho) => caminho.startsWith("eventos/"))).toBe(false)
    expect(Object.keys(conteudoZip)).toContain(`NFe/${CHAVE_NFE}-nfe.xml`)
    expect(porId("xmls-aviso").textContent).toContain("3 XML(s) exportado(s)")
  })

  it("avisa que existem mais notas do que as exibidas", async () => {
    montarTela({ total: 730, truncado: true })
    await pesquisar()

    expect(porId("xmls-contagem").textContent).toMatch(/730 nota\(s\).*mostrando as 3 mais recentes/)
  })

  it("o botão de baixar de uma linha pede o lote de 1 nota e nomeia o arquivo pela chave", async () => {
    montarTela()
    await pesquisar()
    const nomesBaixados = capturarDownloads()

    await act(async () => {
      linhasDaTabela()[0].querySelector("button").click()
    })
    await aguardar(60)

    expect(rpcFalso).toHaveBeenCalledWith("app_fiscal_xml_lote", { p_ids: ["n1"] })
    expect(nomesBaixados).toEqual([`${CHAVE_NFCE_AUTORIZADA}-nfce.xml`])
  })

  it(`o atalho "Hoje" preenche as duas datas com o mesmo dia`, async () => {
    montarTela()
    await act(async () => {
      botaoComTexto("Hoje").click()
    })

    expect(datasDoPeriodo()).toHaveLength(0) // os campos só aparecem em "Datas", com o intervalo que valia
    await act(async () => {
      botaoComTexto("Datas").click()
    })
    expect(datasDoPeriodo()[0].value).not.toBe("")
    expect(datasDoPeriodo()[0].value).toBe(datasDoPeriodo()[1].value)
  })
})

describe("Tela de XMLs fiscais: filtro de notas canceladas", () => {
  it(`"Não incluir" tira a cancelada da lista, da contagem e do ZIP`, async () => {
    montarTela()
    await pesquisar()
    expect(linhasDaTabela()).toHaveLength(3)

    await filtrarCanceladas("nao")
    expect(linhasDaTabela()).toHaveLength(2)
    expect(recipiente.textContent).not.toContain("Cancelada")
    expect(porId("xmls-contagem").textContent).toContain("2 nota(s) encontrada(s)")
    expect(porId("xmls-contagem").textContent).toContain("1 cancelada(s) fora da lista")
    silenciarDownloads()
    await act(async () => {
      porId("xmls-exportar-todas").click()
    })
    await aguardar(80)

    expect(rpcFalso).toHaveBeenCalledWith("app_fiscal_xml_lote", { p_ids: ["n1", "n3"] })
    const conteudoZip = await lerZipBaixado()
    expect(Object.keys(conteudoZip).some((caminho) => caminho.includes(CHAVE_NFCE_CANCELADA))).toBe(false)
    expect(Object.keys(conteudoZip).some((caminho) => caminho.startsWith("eventos/"))).toBe(false)
  })

  it(`"Somente canceladas" deixa só a cancelada, com o XML do cancelamento`, async () => {
    montarTela()
    await pesquisar()
    await filtrarCanceladas("so")
    expect(linhasDaTabela()).toHaveLength(1)
    silenciarDownloads()

    await act(async () => {
      porId("xmls-exportar-todas").click()
    })
    await aguardar(80)

    expect(rpcFalso).toHaveBeenCalledWith("app_fiscal_xml_lote", { p_ids: ["n2"] })
    const conteudoZip = await lerZipBaixado()
    expect(Object.keys(conteudoZip)).toEqual(
      expect.arrayContaining([
        `NFCe/${CHAVE_NFCE_CANCELADA}-nfce.xml`,
        `eventos/${CHAVE_NFCE_CANCELADA}-evento-110111-1.xml`,
      ]),
    )
  })

  it(`passar para "Não incluir" desmarca a cancelada que já estava selecionada`, async () => {
    montarTela()
    await pesquisar()
    await act(async () => {
      porId("xmls-todas").click()
    })
    expect(porId("xmls-contagem").textContent).toContain("3 selecionada(s)")

    await filtrarCanceladas("nao")
    expect(porId("xmls-contagem").textContent).toContain("2 selecionada(s)")
  })
})

describe("Tela de XMLs fiscais: envio por e-mail", () => {
  it("abre o formulário, manda ids e destinatário ao servidor com o token e informa o resultado", async () => {
    montarTela()
    await pesquisar()
    await marcarPrimeiraNota()
    expect(porId("xmls-email-abrir").textContent).toContain("Enviar por e-mail (1)")
    await act(async () => {
      porId("xmls-email-abrir").click()
    })
    expect(porId("xmls-email-form")).toBeTruthy()
    const fetchFalso = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, enviados: 1 }) }))
    vi.stubGlobal("fetch", fetchFalso)
    await preencherCampo(porId("xmls-email-destinatario"), "contador@exemplo.com.br")

    await act(async () => {
      porId("xmls-email-enviar").click()
    })
    await aguardar()

    expect(fetchFalso).toHaveBeenCalledWith(
      "/api/fiscal-emitir",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ authorization: "Bearer t" }),
      }),
    )
    const corpoEnviado = JSON.parse(fetchFalso.mock.calls[0][1].body)
    expect(corpoEnviado).toEqual({
      acao: "enviar_email_xml",
      ids: ["n1"],
      destinatario: "contador@exemplo.com.br",
    })
    expect(porId("xmls-aviso").textContent).toContain("enviado(s) por e-mail para contador@exemplo.com.br")
    expect(porId("xmls-email-form")).toBeFalsy()
  })

  it("se o servidor recusar, exibe a mensagem e deixa o formulário aberto", async () => {
    montarTela()
    await pesquisar()
    await marcarPrimeiraNota()
    await act(async () => {
      porId("xmls-email-abrir").click()
    })
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ ok: false, erro: "E-mail inválido." }) })),
    )
    await preencherCampo(porId("xmls-email-destinatario"), "x@x.com")

    await act(async () => {
      porId("xmls-email-enviar").click()
    })
    await aguardar()

    expect(porId("xmls-aviso").textContent).toContain("E-mail inválido.")
    expect(porId("xmls-email-form")).toBeTruthy()
  })
})

describe("Tela de XMLs fiscais: envio por WhatsApp", () => {
  it("busca o XML e abre o compartilhamento nativo com o arquivo anexado", async () => {
    montarTela()
    await pesquisar()
    await marcarPrimeiraNota()
    const compartilhar = vi.fn(async () => undefined)
    const podeCompartilhar = vi.fn(() => true)
    vi.stubGlobal("navigator", { ...globalThis.navigator, share: compartilhar, canShare: podeCompartilhar })

    await act(async () => {
      porId("xmls-whatsapp").click()
    })
    await aguardar()

    expect(rpcFalso).toHaveBeenCalledWith("app_fiscal_xml_lote", { p_ids: ["n1"] })
    expect(podeCompartilhar).toHaveBeenCalled()
    expect(compartilhar).toHaveBeenCalledWith(
      expect.objectContaining({ files: expect.arrayContaining([expect.any(File)]) }),
    )
    expect(porId("xmls-aviso").textContent).toContain("Compartilhamento aberto")
  })

  it("sem suporte a compartilhar no navegador, orienta baixar o XML e enviar à mão", async () => {
    montarTela()
    await pesquisar()
    await marcarPrimeiraNota()
    vi.stubGlobal("navigator", { ...globalThis.navigator, share: undefined, canShare: undefined })

    await act(async () => {
      porId("xmls-whatsapp").click()
    })
    await aguardar()

    expect(porId("xmls-aviso").textContent).toContain("Baixe o XML e envie pelo WhatsApp manualmente")
  })
})
