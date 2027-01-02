import { useState } from "react";
import { numeroDeTexto } from "../../../lib/valorEmReais.js";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { plural } from "../../../components/painel/formatos.js";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import { Botao, Campo, Chave, Detalhe, Faixas, Linha, Quadro, Tela, Vazio } from "../../../components/painel/Pecas.jsx";
import { AvisoGeral, CampoReais, Excluir } from "../../../components/painel/PecasDeCadastro.jsx";

const UNIDADE = ["cupom", "cupons"];
const CANAIS = [["ambos", "Na loja e na entrega"], ["interno", "Só na loja"], ["externo", "Só na entrega"]];
const numero = (t) => numeroDeTexto(String(t ?? "")) || 0;
const dia = (iso) => new Date(iso).toLocaleDateString("pt-BR");
const saldo = (c) => (c.quantidadeTotal == null ? null : Math.max(0, c.quantidadeTotal - (c.quantidadeUsada || 0)));
const venceu = (c) => !!c.fimEm && new Date(c.fimEm) < new Date();
const SITUACOES = { ativo: ["Ativo", "bom"], esgotado: ["Esgotado", "ruim"], vencido: ["Vencido", "ruim"], desligado: ["Desligado", ""] };
const situacao = (c) => (c.ativo === false ? "desligado" : saldo(c) === 0 ? "esgotado" : venceu(c) ? "vencido" : "ativo");
const desconto = (c) => (c.tipo === "valor" ? `${reais(c.valor)} de desconto` : `${String(c.valor).replace(".", ",")}% de desconto`);
const usos = (c) => (c.quantidadeTotal == null ? `${plural(c.quantidadeUsada || 0, ["uso", "usos"])}, sem limite` : `${inteiro(c.quantidadeUsada || 0)} de ${plural(c.quantidadeTotal, ["uso", "usos"])}`);
const quando = (c) => [c.inicioEm && new Date(c.inicioEm) > new Date() && `Começa em ${dia(c.inicioEm)}`, c.fimEm ? `${venceu(c) ? "Venceu" : "Vence"} em ${dia(c.fimEm)}` : "Sem vencimento", (c.horaInicio || c.horaFim) && `Das ${c.horaInicio || "00:00"} às ${c.horaFim || "23:59"}`].filter(Boolean).join(". ");
const canal = (c) => (CANAIS.find(([id]) => id === c.canal) || CANAIS[0])[1];
const COLUNAS = [
  { id: "codigo", titulo: "Cupom", de: (c) => c.codigo }, { id: "desconto", titulo: "Desconto", de: desconto }, { id: "situacao", titulo: "Situação", de: (c) => SITUACOES[situacao(c)][0] }, { id: "usados", titulo: "Usados", tipo: "inteiro", de: (c) => c.quantidadeUsada || 0 },
  { id: "limite", titulo: "Limite", tipo: "inteiro", de: (c) => c.quantidadeTotal }, { id: "minimo", titulo: "Pedido mínimo", tipo: "reais", de: (c) => c.minimoCompra || null }, { id: "onde", titulo: "Onde vale", de: canal }, { id: "quando", titulo: "Validade", de: quando }, { id: "descricao", titulo: "Descrição", de: (c) => c.descricao || "" },
];

const inicial = (c) => ({
  codigo: c?.codigo || "", descricao: c?.descricao || "", tipo: c?.tipo || "percentual", valor: c ? String(c.valor) : "", minimoCompra: c?.minimoCompra ? String(c.minimoCompra) : "", quantidadeTotal: c?.quantidadeTotal == null ? "" : String(c.quantidadeTotal),
  inicioEm: c?.inicioEm ? String(c.inicioEm).slice(0, 10) : "", fimEm: c?.fimEm ? String(c.fimEm).slice(0, 10) : "", horaInicio: c?.horaInicio || "", horaFim: c?.horaFim || "", canal: c?.canal || "ambos", ativo: c ? c.ativo : true,
});
const paraGravar = (f) => ({ ...f, codigo: f.codigo.trim().toUpperCase(), inicioEm: f.inicioEm ? `${f.inicioEm}T00:00:00` : null, fimEm: f.fimEm ? `${f.fimEm}T23:59:59` : null });
function erroDe(f) {
  if (f.codigo.trim().length < 3) return "O código precisa de pelo menos 3 letras ou números.";
  if (!(numero(f.valor) > 0)) return "Informe o desconto.";
  if (f.tipo === "percentual" && numero(f.valor) > 100) return "O desconto não pode passar de 100%.";
  return f.inicioEm && f.fimEm && f.fimEm < f.inicioEm ? "O fim está antes do início." : "";
}

function Formulario({ cupom, salvar, fechar }) {
  const [f, setF] = useState(() => inicial(cupom));
  const [estado, setEstado] = useState({ salvando: false, aviso: null });
  const campo = (nome) => ({ value: f[nome], onChange: (e) => setF({ ...f, [nome]: e.target.value }) });
  const dinheiro = (nome) => ({ valor: f[nome] === "" ? null : numero(f[nome]), mudar: (v) => setF((a) => ({ ...a, [nome]: v == null ? "" : String(v) })) });
  async function gravar(e) {
    e.preventDefault();
    const falta = erroDe(f);
    if (falta) { setEstado({ salvando: false, aviso: { tipo: "erro", texto: falta } }); return; }
    setEstado({ salvando: true, aviso: null });
    const erro = await salvar(paraGravar(f));
    if (erro) setEstado({ salvando: false, aviso: { tipo: "erro", texto: erro } });
  }
  return (
    <Detalhe titulo={cupom ? cupom.codigo : "Novo cupom"} sub="O caixa confere tudo ao aplicar e de novo ao fechar a conta." fechar={fechar}>
      <form className="op-campos" onSubmit={gravar}>
        <Campo rotulo="Código" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value.toUpperCase().replace(/\s/g, "") })} placeholder="VOLTA15" autoFocus={!cupom} />
        <Campo rotulo="Tipo de desconto" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value, valor: "" })} opcoes={[["percentual", "Em %"], ["valor", "Em reais"]]} />
        {f.tipo === "valor" ? <CampoReais id="ge-cupom-valor" rotulo="Desconto em reais" {...dinheiro("valor")} /> : <Campo rotulo="Desconto (%)" inputMode="decimal" value={f.valor.replace(".", ",")} onChange={(e) => setF({ ...f, valor: e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") })} placeholder="10" />}
        <CampoReais id="ge-cupom-minimo" rotulo="Pedido mínimo" {...dinheiro("minimoCompra")} />
        <Campo rotulo="Limite de usos" inputMode="numeric" value={f.quantidadeTotal} onChange={(e) => setF({ ...f, quantidadeTotal: e.target.value.replace(/\D/g, "") })} placeholder="Sem limite" />
        <Campo rotulo="Onde vale" {...campo("canal")} opcoes={CANAIS} />
        <div className="op-duas"><Campo rotulo="Vale de" type="date" {...campo("inicioEm")} /><Campo rotulo="Vale até" type="date" {...campo("fimEm")} /><Campo rotulo="Das" type="time" {...campo("horaInicio")} /><Campo rotulo="Até as" type="time" {...campo("horaFim")} /></div>
        <Campo rotulo="Descrição" {...campo("descricao")} placeholder="Campanha de janeiro" />
        {cupom && <Chave rotulo={f.ativo ? "Ligado" : "Desligado"} ligada={f.ativo} mudar={(v) => setF({ ...f, ativo: v })} />}
        <Aviso aviso={estado.aviso} />
        <button type="submit" className="rs-bt rs-principal" disabled={estado.salvando}>{estado.salvando ? "Salvando" : "Salvar cupom"}</button>
      </form>
    </Detalhe>
  );
}

/** Gestão › Cupons: códigos de desconto, quanto já usaram e até quando valem. O limite é conferido de novo no banco ao fechar a conta. */
export default function Cupons({ cupons = [], cuponsErro = "", addCupom, editarCupom, toggleCupom, removerCupom, nomeLoja, telas, irPara }) {
  const [faixa, setFaixa] = useState("todos");
  const [busca, setBusca] = useState("");
  const [vista, setVista] = useState(null); // { novo } | { id }
  const [excluir, setExcluir] = useState(null);
  const [aviso, setAviso] = useState(null);
  const passa = { todos: () => true, ativos: (c) => situacao(c) === "ativo", acabou: (c) => ["esgotado", "vencido"].includes(situacao(c)), desligados: (c) => c.ativo === false };
  const quantos = (f) => inteiro(cupons.filter(passa[f]).length);
  const termo = busca.trim().toLowerCase();
  const lista = cupons.filter(passa[faixa]).filter((c) => !termo || `${c.codigo} ${c.descricao || ""}`.toLowerCase().includes(termo));
  const editando = vista?.id != null && cupons.find((c) => c.id === vista.id);
  const abrir = (v) => { setAviso(null); setVista(v); };
  async function salvar(dados) {
    let r;
    try { r = editando ? await editarCupom(editando.id, dados) : await addCupom(dados); } catch { return "Não foi possível salvar o cupom. Tente de novo."; }
    if (r !== true && !r?.ok) return r?.erro || "Não foi possível salvar o cupom. Tente de novo.";
    setVista(null); setAviso({ tipo: "ok", texto: editando ? `${dados.codigo} atualizado.` : `${dados.codigo} criado.` });
    return "";
  }
  async function alternar(c) {
    const r = await toggleCupom(c.id);
    setAviso(r?.ok === false ? { tipo: "erro", texto: r.erro || "Não foi possível mudar o cupom." } : { tipo: "ok", texto: c.ativo === false ? `${c.codigo} ligado.` : `${c.codigo} desligado.` });
  }
  const copiar = (c) => Promise.resolve(navigator.clipboard?.writeText(c.codigo)).then(() => setAviso({ tipo: "ok", texto: `${c.codigo} copiado.` })).catch(() => {});
  return (
    <Tela id="cupons" titulo="Cupons" apoio="Códigos de desconto" telas={telas} irPara={irPara} aberto={!!(vista?.novo || editando)} acoes={<Botao onClick={() => abrir({ novo: true })}>Novo cupom</Botao>}>
      {cupons.length > 0 && <Faixas valor={faixa} mudar={(f) => { setFaixa(f); setVista(null); }} itens={[
        { id: "todos", nome: "Cupons", valor: inteiro(cupons.length), nota: `${plural(cupons.reduce((t, c) => t + (c.quantidadeUsada || 0), 0), ["uso", "usos"])} até agora` }, { id: "ativos", nome: "Ativos", valor: quantos("ativos"), nota: "o cliente pode usar" },
        { id: "acabou", nome: "Acabaram", valor: quantos("acabou"), nota: "esgotados e vencidos" }, { id: "desligados", nome: "Desligados", valor: quantos("desligados"), nota: "não são aceitos" },
      ]} />}
      <AvisoGeral aviso={cuponsErro ? { tipo: "erro", texto: `Não foi possível carregar os cupons. ${cuponsErro}` } : aviso} />
      <div className="rs-corpo">
        <Quadro className="rs-pesquisa" titulo="Cupons" apoio={plural(lista.length, UNIDADE)} busca={busca} buscar={cupons.length > 1 ? setBusca : undefined} dica="Código do cupom" exportacao={{ titulo: "Cupons", unidade: UNIDADE, colunas: COLUNAS, linhas: lista, loja: nomeLoja }}>
          <ul className="op-linhas" aria-label="Cupons">
            {lista.map((c) => {
              const [nome, tom] = SITUACOES[situacao(c)];
              return (
                <Linha key={c.id} data-cupom={c.codigo} titulo={c.codigo} situacao={nome} tom={tom} texto={[desconto(c), c.minimoCompra > 0 && `em pedidos a partir de ${reais(c.minimoCompra)}`].filter(Boolean).join(" ")} extra={`${usos(c)}. ${quando(c)}. ${canal(c)}`}>
                  <Botao variante="ghost" aria-label={`Copiar ${c.codigo}`} onClick={() => copiar(c)}>Copiar</Botao>
                  <Botao variante="ghost" aria-label={`Editar ${c.codigo}`} onClick={() => abrir({ id: c.id })}>Editar</Botao>
                  <Botao variante="ghost" aria-label={`${c.ativo === false ? "Ligar" : "Desligar"} ${c.codigo}`} onClick={() => alternar(c)}>{c.ativo === false ? "Ligar" : "Desligar"}</Botao>
                  <Botao variante="danger" aria-label={`Excluir ${c.codigo}`} onClick={() => setExcluir(c)}>Excluir</Botao>
                </Linha>
              );
            })}
          </ul>
          {!lista.length && !cuponsErro && (cupons.length ? <Vazio>Nenhum cupom aqui. Mude a busca ou o filtro.</Vazio> : <Vazio titulo="Nenhum cupom cadastrado.">Crie um código para o cliente usar ao fechar o pedido.</Vazio>)}
        </Quadro>
        {(vista?.novo || editando) && <Formulario key={editando ? editando.id : "novo"} cupom={editando || null} salvar={salvar} fechar={() => setVista(null)} />}
      </div>
      {excluir && <Excluir titulo="Excluir cupom?" nome={excluir.codigo} fechar={() => setExcluir(null)} excluir={async () => { const r = await removerCupom(excluir.id); if (r?.ok === false) return r.erro || "Não foi possível excluir o cupom."; setAviso({ tipo: "ok", texto: `${excluir.codigo} excluído.` }); return ""; }} />}
    </Tela>
  );
}
