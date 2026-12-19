/** @vitest-environment jsdom -- DOM simulado */
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import PopupNovidades from "./PopupNovidades.jsx"
import { ehPaginaInicial } from "../utils.js"

// Roda o corpo e garante a limpeza no final, mesmo se o corpo lançar.
const executarComLimpeza = (corpo, limpeza) => {
  try {
    return corpo()
  } finally {
    limpeza()
  }
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// Tempos (ms) do comportamento do anúncio
const ATRASO_ABERTURA_MS = 2000
const ESPERA_LONGA_MS = 60000

// Seletores usados em mais de um teste
const SELETOR_POPUP = `[data-testid="popup-novidades"]`
const SELETOR_OUTRO_MODAL = `[data-teste="outro-modal"]`

let raiz = null
let recipiente = null

beforeEach(function () {
  vi.useFakeTimers()
  // O jsdom não implementa rolagem e o useBodyScrollLock restaura a posição da página
  window.scrollTo = vi.fn()
})

afterEach(function () {
  if (raiz) {
    act(() => raiz.unmount())
  }
  recipiente?.remove()
  document.querySelectorAll(SELETOR_OUTRO_MODAL).forEach((no) => no.remove())
  raiz = null
  recipiente = null
  vi.useRealTimers()
})

function renderizar(propriedades = {}) {
  recipiente = document.createElement("div")
  document.body.appendChild(recipiente)
  raiz = createRoot(recipiente)
  act(() => raiz.render(<PopupNovidades {...propriedades} />))
}

const obterPopup = () => document.querySelector(SELETOR_POPUP)
const andarNoTempo = (ms) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

/** Navega para a URL dada, executa o corpo e sempre devolve o navegador à raiz. */
function comUrl(url, corpo) {
  window.history.pushState({}, "", url)
  executarComLimpeza(() => {
    corpo()
  }, () => {
    window.history.pushState({}, "", "/")
  })
}

describe("Anúncio de novidades da landing", () => {
  it("só aparece depois de 2 segundos de página aberta", () => {
    renderizar()
    andarNoTempo(ATRASO_ABERTURA_MS - 1)
    expect(obterPopup()).toBeNull()
    andarNoTempo(1)
    expect(obterPopup()).not.toBeNull()
    expect(obterPopup().getAttribute("role")).toBe("dialog")
    expect(obterPopup().textContent).toContain("Integração com iFood")
    expect(obterPopup().textContent).toContain("Atendente com IA no WhatsApp")
  })

  it("some ao clicar no X e não reaparece até a página ser recarregada", () => {
    renderizar()
    andarNoTempo(ATRASO_ABERTURA_MS)
    const botaoFechar = document.querySelector(`button[aria-label="Fechar anúncio"]`)
    act(() => botaoFechar.click())
    expect(obterPopup()).toBeNull()
    andarNoTempo(ESPERA_LONGA_MS)
    expect(obterPopup()).toBeNull()
  })

  it("some ao apertar a tecla Esc", () => {
    renderizar()
    andarNoTempo(ATRASO_ABERTURA_MS)
    act(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })))
    expect(obterPopup()).toBeNull()
  })

  it("some ao clicar no fundo escuro", () => {
    renderizar()
    andarNoTempo(ATRASO_ABERTURA_MS)
    act(() => document.querySelector(".pp-popup-fundo").click())
    expect(obterPopup()).toBeNull()
  })

  it("aguarda outro modal ser fechado para então aparecer", () => {
    const modalAlheio = document.createElement("div")
    modalAlheio.setAttribute("role", "dialog")
    modalAlheio.setAttribute("aria-modal", "true")
    modalAlheio.setAttribute("data-teste", "outro-modal")
    document.body.appendChild(modalAlheio)
    renderizar()
    andarNoTempo(ATRASO_ABERTURA_MS)
    expect(obterPopup()).toBeNull()
    modalAlheio.remove()
    andarNoTempo(1000)
    expect(obterPopup()).not.toBeNull()
  })

  it(`o link "Quero saber mais" leva ao WhatsApp do consultor e fecha o anúncio`, () => {
    renderizar()
    andarNoTempo(ATRASO_ABERTURA_MS)
    const ancora = [...obterPopup().querySelectorAll("a")].find((a) =>
      a.textContent.includes("Quero saber mais"),
    )
    expect(ancora.getAttribute("href")).toMatch(/^https:\/\/wa\.me\//)
    expect(ancora.getAttribute("target")).toBe("_blank")
    ancora.addEventListener("click", (evento) => evento.preventDefault())
    act(() => ancora.click())
    expect(obterPopup()).toBeNull()
  })

  it("não aparece em rota inexistente (por exemplo, link digitado errado)", () => {
    comUrl("/pagina-que-nao-existe", () => {
      renderizar()
      andarNoTempo(ESPERA_LONGA_MS)
      expect(obterPopup()).toBeNull()
    })
  })

  it("aparece na página inicial mesmo com query string e âncora", () => {
    comUrl("/?utm_source=instagram#planos", () => {
      renderizar()
      andarNoTempo(ATRASO_ABERTURA_MS)
      expect(obterPopup()).not.toBeNull()
    })
  })
})

describe("Função ehPaginaInicial", () => {
  it("reconhece apenas a raiz do site como página inicial", () => {
    const ehInicial = ["/", "", "/index.html", "//"]
    const naoEhInicial = ["/login", "/cardapio", "/ajuda/", "/qualquer-coisa"]

    expect(ehPaginaInicial(ehInicial[0])).toBe(true)
    expect(ehPaginaInicial(ehInicial[1])).toBe(true)
    expect(ehPaginaInicial(ehInicial[2])).toBe(true)
    expect(ehPaginaInicial(ehInicial[3])).toBe(true)
    expect(ehPaginaInicial(naoEhInicial[0])).toBe(false)
    expect(ehPaginaInicial(naoEhInicial[1])).toBe(false)
    expect(ehPaginaInicial(naoEhInicial[2])).toBe(false)
    expect(ehPaginaInicial(naoEhInicial[3])).toBe(false)
  })
})
