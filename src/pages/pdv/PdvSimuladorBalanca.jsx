// Pacotes externos
import { useEffect, useState, useSyncExternalStore } from "react";

// Bibliotecas compartilhadas
import { calcularPrato, formatarKg } from "../../lib/balanca/protocoloToledo";
import { estadoDaBalancaSimulada, pedidosAoEmulador, simulacaoPermitida } from "../../lib/balanca/conexaoBalanca";
import { listarRecipientes } from "../../lib/balanca/recipientes";
import {
  EXEMPLOS_DE_COMIDA,
  PRATOS_DE_TESTE,
  adicionarComida,
  assinarSimulador,
  colocarPrato,
  escolherPrato,
  esvaziarPrato,
  estadoDoSimulador,
  retirarComida,
  servirPrato,
  simularFalha,
  sortearComida,
  tirarPrato,
} from "../../lib/balanca/simuladorBalanca";

// Módulos do PDV
import { formatCurrency } from "./pdvHelpers";

// ════════════════════════════════════════════════════════════════════════
//  Simulador de balança (só fora do site de produção) — o mesmo nas duas
//  telas de pesagem. Mexe no prato e na comida da balança emulada; o peso
//  chega ao sistema pelo protocolo Toledo, como na balança de verdade.
//
//  `data-teclas-livres`: Enter num botão daqui aciona o botão, não lança o prato.
// ════════════════════════════════════════════════════════════════════════

const botao = "min-h-11 rounded-lg border border-[var(--pp-border)] bg-white px-2.5 text-xs font-semibold text-[#012E46] outline-none focus-visible:ring-2 focus-visible:ring-[#012E46]/30 disabled:opacity-45";
const botaoForte = "min-h-11 rounded-lg bg-[#012E46] px-3 text-xs font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#012E46]/30 disabled:opacity-45";
const marcado = "!border-[#012E46] !bg-[#012E46] !text-white";
const INCREMENTOS = [50, 100, 250];
const FALHAS = [["INSTAVEL", "Instável"], ["SOBRECARGA", "Sobrecarga"], ["NEGATIVO", "Negativo"]];

/** Redesenha o visor enquanto o prato oscila e assenta. */
function useVisor() {
  const [tique, setTique] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTique((n) => n + 1), 200);
    return () => clearInterval(t);
  }, []);
  return tique;
}

function situacaoDoVisor({ pesoKg, oscilando, capacidadeKg }) {
  if (oscilando) return { id: "oscilando", texto: "Oscilando…", cor: "text-[#A84A05]" };
  if (pesoKg < 0) return { id: "negativo", texto: "Peso negativo", cor: "text-[var(--pp-danger)]" };
  if (pesoKg > capacidadeKg) return { id: "sobrecarga", texto: `Sobrecarga (máx. ${capacidadeKg} kg)`, cor: "text-[var(--pp-danger)]" };
  return { id: "estavel", texto: "Estável", cor: "text-[#1F7A3D]" };
}

function Dado({ rotulo, valor, id, forte = false }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-[var(--pp-text-muted)]">{rotulo}</dt>
      <dd className={`tabular-nums font-semibold ${forte ? "text-base text-[#012E46]" : "text-sm text-[var(--pp-text)]"}`} data-testid={id}>{valor}</dd>
    </div>
  );
}

export default function PdvSimuladorBalanca({ config, precoKg = 0, onMexeu }) {
  const sim = useSyncExternalStore(assinarSimulador, estadoDoSimulador);
  const tique = useVisor();
  const [gramas, setGramas] = useState("100");
  if (!simulacaoPermitida()) return null;

  const cadastrados = listarRecipientes(config).map((r) => ({ id: r.id, nome: r.nome, gramas: Math.round(r.taraKg * 1000) }));
  const pratos = cadastrados.length ? cadastrados : PRATOS_DE_TESTE;
  const pratoNaLista = pratos.some((p) => p.id === sim.prato.id);

  const balanca = estadoDaBalancaSimulada();
  const situacao = situacaoDoVisor(balanca);
  const legivel = situacao.id === "estavel" || situacao.id === "oscilando";
  // Enquanto oscila, os dígitos dançam em volta do peso, como no visor da balança.
  const dancaKg = situacao.id === "oscilando" ? (((tique % 5) - 2) * 7) / 1000 : 0;
  const brutoKg = Math.max(0, balanca.pesoKg + dancaKg);
  const taraKg = Number(config?.taraKg) || 0;
  const conta = calcularPrato({ pesoBrutoKg: brutoKg, taraKg, precoKg });

  const agir = (acao) => { if (acao()) onMexeu?.(); };
  const informado = Number(gramas) || 0;

  return (
    <section className="space-y-2 rounded-lg border border-dashed border-[var(--pp-border)] bg-[var(--pp-bg)] p-2.5" data-testid="painel-simulador" data-teclas-livres aria-label="Simulador de balança (só teste)">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <p className="text-xs font-semibold text-[var(--pp-text-muted)]">Balança simulada · só teste</p>
        <p className={`text-xs font-semibold ${situacao.cor}`} role="status" data-testid="sim-situacao" data-situacao={situacao.id}>{situacao.texto}</p>
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg border border-[var(--pp-border)] bg-white px-3 py-2 sm:grid-cols-4" data-testid="sim-visor">
        <Dado rotulo="Bruto" valor={legivel ? formatarKg(brutoKg) : "—"} id="sim-bruto" />
        <Dado rotulo="Tara" valor={formatarKg(taraKg)} id="sim-tara" />
        <Dado rotulo="Líquido" valor={legivel && conta.ok ? formatarKg(conta.pesoLiquidoKg) : "—"} id="sim-liquido" forte />
        <Dado rotulo={`A ${formatCurrency(precoKg)}/kg`} valor={legivel && conta.ok ? formatCurrency(conta.total) : "—"} id="sim-valor" forte />
      </dl>

      <div>
        <p className="mb-1 text-xs font-semibold text-[var(--pp-text)]">
          Prato {sim.naBalanca ? "na balança" : "fora da balança"} · {sim.prato.gramas} g
        </p>
        <div className="flex flex-wrap gap-1.5">
          <label className="min-w-0 flex-[1_1_10rem]">
            <span className="sr-only">Tipo de prato do teste</span>
            <select value={pratoNaLista ? sim.prato.id : ""} data-testid="sim-prato-tipo"
              onChange={(e) => { const p = pratos.find((x) => x.id === e.target.value); if (p) agir(() => escolherPrato(p)); }}
              className="min-h-11 w-full rounded-lg border border-[var(--pp-border)] bg-white px-2 text-base font-semibold text-[var(--pp-text)] sm:text-sm">
              {!pratoNaLista && <option value="">{sim.prato.nome} ({sim.prato.gramas} g)</option>}
              {pratos.map((p) => <option key={p.id} value={p.id}>{p.nome} ({p.gramas} g)</option>)}
            </select>
          </label>
          <button type="button" onClick={() => agir(colocarPrato)} className={botaoForte} data-testid="sim-colocar">Colocar prato</button>
          <button type="button" onClick={() => agir(tirarPrato)} className={botao} data-testid="sim-tirar">Tirar prato</button>
        </div>
      </div>

      <div>
        <p className="mb-1 text-xs font-semibold text-[var(--pp-text)]" data-testid="sim-comida-no-prato">Comida no prato: {sim.comidaG} g</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <input value={gramas} onChange={(e) => setGramas(e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" aria-label="Gramas de comida" data-testid="sim-gramas"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agir(() => adicionarComida(informado)); } }}
            className="min-h-11 w-20 rounded-lg border border-[var(--pp-border)] bg-white px-2 text-right text-base tabular-nums sm:text-sm" />
          <span className="text-xs text-[var(--pp-text-muted)]">g</span>
          <button type="button" onClick={() => agir(() => adicionarComida(informado))} className={botaoForte} data-testid="sim-adicionar">Adicionar</button>
          <button type="button" onClick={() => agir(() => retirarComida(informado))} disabled={!sim.comidaG} className={botao} data-testid="sim-retirar">Retirar</button>
          {INCREMENTOS.map((g) => (
            <button key={g} type="button" onClick={() => agir(() => adicionarComida(g))} className={botao} data-testid={`sim-mais-${g}`}>+{g} g</button>
          ))}
          <button type="button" onClick={() => agir(esvaziarPrato)} disabled={!sim.comidaG} className={botao} data-testid="sim-esvaziar">Esvaziar</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pratos de exemplo">
        {EXEMPLOS_DE_COMIDA.map((e) => (
          <button key={e.nome} type="button" onClick={() => agir(() => servirPrato(e.gramas))} className={botao}>{e.nome} · {e.gramas} g</button>
        ))}
        <button type="button" onClick={() => agir(() => servirPrato(sortearComida()))} className={botao} data-testid="sim-aleatorio">Peso aleatório</button>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Simular erro">
        {FALHAS.map(([id, nome]) => (
          <button key={id} type="button" aria-pressed={sim.falha === id} onClick={() => agir(() => simularFalha(sim.falha === id ? null : id))}
            className={`${botao} ${sim.falha === id ? marcado : ""}`}>{nome}</button>
        ))}
      </div>

      <p className="hidden text-xs text-[var(--pp-text-muted)] sm:block" data-testid="contador-emulador">
        Emulador Toledo Prix (mesmo protocolo do cabo: ENQ → STX + peso + ETX) · {pedidosAoEmulador()} leitura(s)
      </p>
    </section>
  );
}
