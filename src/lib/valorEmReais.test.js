import { expect, it } from "vitest";
import { centavosDeReais, completarReais, numeroDeTexto, reaisDeCentavos, textoDeReais, textoDoNumero } from "./valorEmReais.js";

// digitado ou colado, número que vale, o que aparece ao sair do campo
it.each([
  ["", null, ""], [",", null, ""], [".", null, ""], ["abc", null, ""],
  ["157", 157, "157,00"], ["157,", 157, "157,00"], ["157,5", 157.5, "157,50"], ["157,55", 157.55, "157,55"], [",5", 0.5, "0,50"], ["0", 0, "0,00"], ["007", 7, "7,00"],
  ["157.5", 157.5, "157,50"], ["157.50", 157.5, "157,50"], ["0.500", 0.5, "0,50"], ["10,999", 10.99, "10,99"],
  ["1.500", 1500, "1500,00"], ["1.234,56", 1234.56, "1234,56"], ["1.500,00", 1500, "1500,00"], ["1.234.567,89", 1234567.89, "1234567,89"], ["1,234.56", 1234.56, "1234,56"], ["R$ 1.234,56", 1234.56, "1234,56"],
])("%j vale %j e aparece como %j", (digitado, numero, exibido) => {
  const noCampo = textoDeReais(digitado);
  expect(numeroDeTexto(noCampo)).toBe(numero);
  expect(completarReais(noCampo)).toBe(exibido);
  expect(completarReais(exibido)).toBe(exibido); // sair de novo não muda
  // tecla a tecla dá o mesmo que colar (o formato americano só existe colado)
  if (digitado !== "1,234.56") expect(numeroDeTexto([...digitado].reduce((t, c) => textoDeReais(t + c), ""))).toBe(numero);
});
it.each([[null, ""], ["", ""], [NaN, ""], [0, "0,00"], [100, "100,00"], [1045.5, "1045,50"], [0.1 + 0.2, "0,30"]])("número %j vira o texto %j", (v, texto) => expect(textoDoNumero(v)).toBe(texto));
it.each([["", null], ["0", 0], ["15750", 157.5], ["1", 0.01], ["2999", 29.99]])("centavos %j são %j reais, ida e volta", (digitos, reais) => {
  expect(reaisDeCentavos(digitos)).toBe(reais);
  expect(centavosDeReais(reais)).toBe(digitos);
});
