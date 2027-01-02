/** A contagem às cegas: dinheiro por nota, comprovantes por forma. Nada vale zero sem a pessoa dizer que não veio. */
import { useState } from "react";
import { confirmar } from "../../../lib/confirmar.js";
import { novaIdempotencyKey } from "../../../lib/paymentService.js";
import { gravarContagem, mensagemDaTesouraria } from "../../../lib/tesouraria.js";
import { reais } from "../../../components/painel/valores.js";
import { CampoReais } from "../../../components/painel/PecasDeCadastro.jsx";
import { Botao, Campo, Escolhas, Quadro } from "../../../components/painel/Pecas.jsx";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import { NOTAS, totalDasNotas } from "./contas.js";

export default function Contagem({ caixa, supabase, onContado }) {
  const [gaveta, ...outras] = caixa.formas || ["Dinheiro"]; // a gaveta vem primeiro do banco
  const [chave] = useState(novaIdempotencyKey);
  const [modo, setModo] = useState("notas");
  const [quantas, setQuantas] = useState({});
  const [moedas, setMoedas] = useState(null);
  const [direto, setDireto] = useState(null);
  const [valores, setValores] = useState({}); // forma → número, ou "nada" quando não veio comprovante
  const [estado, setEstado] = useState({ gravando: false, erro: "" });

  const dinheiro = modo === "notas" ? totalDasNotas(quantas, moedas) : direto;
  const contado = { [gaveta]: dinheiro, ...Object.fromEntries(outras.map((f) => [f, valores[f] === "nada" ? 0 : valores[f] ?? null])) };
  const faltam = [gaveta, ...outras].filter((f) => contado[f] == null);
  const total = Object.values(contado).reduce((s, v) => s + Math.round((v || 0) * 100), 0) / 100;
  const mudar = (forma, valor) => setValores((v) => ({ ...v, [forma]: valor }));

  async function gravar(e) {
    e.preventDefault();
    if (estado.gravando || faltam.length) return;
    const sim = await confirmar({
      titulo: "Gravar a contagem", confirmar: "Gravar e ver o resultado", desistir: "Revisar", perigo: false,
      mensagem: `Total contado: ${reais(total)}. Depois de gravada, a contagem não pode ser apagada; se errar, dá para contar de novo.`,
    });
    if (sim === null) return;
    setEstado({ gravando: true, erro: "" });
    try { onContado(await gravarContagem(supabase, { caixaId: caixa.id, chave, contado })); }
    catch (falha) { setEstado({ gravando: false, erro: mensagemDaTesouraria(falha) }); }
  }

  return (
    <form onSubmit={gravar} className="te-duas" data-testid="tesouraria-contagem">
      <section className="dp-cartao op-quadro" aria-label="Dinheiro da gaveta">
        <div>
          <div className="te-topo"><h2 className="pp-titulo-item">1. {gaveta} da gaveta</h2><b data-testid="tesouraria-dinheiro">{reais(dinheiro ?? 0)}</b></div>
          <p className="dp-detalhe">Conte tudo o que chegou, com o fundo de troco.</p>
          <Escolhas rotulo="Como contar o dinheiro" opcoes={[["notas", "Contar as notas"], ["total", "Digitar o total"]]} valor={modo} mudar={setModo} />
          {modo === "notas" ? (
            <div className="te-notas">
              {NOTAS.map((n, i) => <Campo key={n} id={`te-nota-${n}`} rotulo={`Notas de R$ ${n}`} inputMode="numeric" autoComplete="off" autoFocus={i === 0} placeholder="0" value={quantas[n] ?? ""} onChange={(e) => setQuantas({ ...quantas, [n]: e.target.value.replace(/\D/g, "").slice(0, 4) })} />)}
              <CampoReais id="te-moedas" rotulo="Moedas" valor={moedas} mudar={setMoedas} />
            </div>
          ) : <div className="te-notas"><CampoReais id="te-dinheiro" rotulo="Total em dinheiro" autoFocus valor={direto} mudar={setDireto} /></div>}
        </div>
      </section>
      <Quadro titulo="2. Comprovantes" apoio="Some os comprovantes de cada forma ou marque que não veio nenhum.">
        <div className="te-formas">
          {outras.map((f, i) => {
            const nada = valores[f] === "nada";
            return (
              <div key={f} className="te-forma">
                <CampoReais id={`te-forma-${i}`} rotulo={f} disabled={nada} valor={nada ? null : valores[f] ?? null} mudar={(v) => mudar(f, v)} />
                <Botao variante="ghost" aria-pressed={nada} aria-label={`Não veio comprovante de ${f}`} onClick={() => mudar(f, nada ? null : "nada")}>Não veio</Botao>
              </div>
            );
          })}
          {outras.filter((f) => valores[f] == null).length > 1 && <Botao variante="ghost" onClick={() => setValores((v) => ({ ...Object.fromEntries(outras.map((f) => [f, "nada"])), ...Object.fromEntries(Object.entries(v).filter(([, x]) => x != null)) }))}>O restante não veio</Botao>}
          <p className="te-total"><span>Total contado</span><b>{reais(total)}</b></p>
          <Aviso aviso={estado.erro && { tipo: "erro", texto: estado.erro }} />
          <button type="submit" className="rs-bt rs-principal" disabled={!!faltam.length || estado.gravando}>{estado.gravando ? "Gravando" : "Gravar e ver o resultado"}</button>
          <p className="dp-detalhe" role="status">{faltam.length ? `Falta informar: ${faltam.join(", ")}.` : "O valor do sistema aparece depois de gravar."}</p>
        </div>
      </Quadro>
    </form>
  );
}
