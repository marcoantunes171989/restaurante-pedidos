import { expect, it } from "vitest";
import { centavosDeReais, moedaDoCampo, numeroDeTexto, reaisDeCentavos, reaisDosDigitos, textoDeReais, textoDoNumero } from "./valorEmReais.js";

// texto pronto (colado, guardado ou percentual), número que vale, como fica escrito
it.each([
  ["", null, ""], [",", null, ""], [".", null, ""], ["abc", null, ""],
  ["157", 157, "157,00"], ["157,", 157, "157,00"], ["157,5", 157.5, "157,50"], ["157,55", 157.55, "157,55"], [",5", 0.5, "0,50"], ["0", 0, "0,00"], ["007", 7, "7,00"],
  ["157.5", 157.5, "157,50"], ["157.50", 157.5, "157,50"], ["0.500", 0.5, "0,50"], ["10,999", 10.99, "10,99"],
  ["1.500", 1500, "1500,00"], ["1.234,56", 1234.56, "1234,56"], ["1.500,00", 1500, "1500,00"], ["1.234.567,89", 1234567.89, "1234567,89"], ["1,234.56", 1234.56, "1234,56"], ["R$ 1.234,56", 1234.56, "1234,56"],
])("%j vale %j e aparece como %j", (digitado, numero, exibido) => {
  const noCampo = textoDeReais(digitado);
  expect(numeroDeTexto(noCampo)).toBe(numero);
  expect(textoDoNumero(numero)).toBe(exibido);
  // tecla a tecla dá o mesmo que colar (o formato americano só existe colado)
  if (digitado !== "1,234.56") expect(numeroDeTexto([...digitado].reduce((t, c) => textoDeReais(t + c), ""))).toBe(numero);
});
it.each([[null, ""], ["", ""], [NaN, ""], [0, "0,00"], [100, "100,00"], [1045.5, "1045,50"], [0.1 + 0.2, "0,30"]])("número %j vira o texto %j", (v, texto) => expect(textoDoNumero(v)).toBe(texto));
it.each([["", null], ["0", 0], ["15750", 157.5], ["1", 0.01], ["2999", 29.99]])("centavos %j são %j reais, ida e volta", (digitos, reais) => {
  expect(reaisDeCentavos(digitos)).toBe(reais);
  expect(centavosDeReais(reais)).toBe(digitos);
});
it.each([["", null], ["abc", null], ["0", 0], ["1", 0.01], ["15", 0.15], ["157", 1.57], ["1,578", 15.78], ["R$ 1.234,567", 12345.67]])("digitando %j o campo vale %j", (texto, reais) => expect(reaisDosDigitos(texto)).toBe(reais));
it.each([[null, ""], ["", ""], [NaN, ""], [0, "0,00"], [0.01, "0,01"], [1234.5, "1.234,50"], [1234567.89, "1.234.567,89"]])("o campo mostra %j como %j", (v, texto) => expect(moedaDoCampo(v)).toBe(texto));
