import { useState } from "react";
import { PrimeButton, PrimeModal } from "../../../components/Prime";
import { imprimirViaAcbr } from "../../../lib/fiscal/acbrEscPos";
import { listarImpressorasDoSistema } from "../../../lib/fiscal/qzTray";
import { TIPOS_IMPRESSORA, htmlTesteImpressora, impressoraDoProduto, rotuloTipoImpressora } from "../../../lib/impressaoCozinha";
import { abrirCupomTermico } from "../../pdv/pdvCuponsTermicos";
import { inteiro } from "../../../components/painel/valores.js";
import { plural } from "../../../components/painel/formatos.js";
import { Alerta, Botao, Campo, Chave, Detalhe, Escolhas, Faixas, Linha, Quadro, Tela, Vazio } from "../../../components/painel/Pecas.jsx";
import { tempo } from "./comandas.js";

const UNIDADE = ["impressora", "impressoras"];
// 160 cortava a observação no meio da frase, sem aviso. 300 dá espaço, e o contador avisa quando chegar perto.
const OBSERVACAO_MAX = 300;
const NOVA = { nome: "", destino: "", tipo: "local", observacao: "", impressaoAuto: true, ativo: true };
// O que pedir em "Endereço ou nome no sistema" em cada tipo de instalação.
const DESTINO = {
  local: ["Nome da impressora no Windows ou CUPS", "O mesmo nome que aparece nas impressoras deste computador."],
  compartilhada: ["\\\\SERVIDOR\\NomeDaFila", "O caminho da impressora compartilhada. Este computador precisa enxergar a fila."],
  rede: ["192.168.0.50:9100", "O IP da impressora com a porta, que costuma ser 9100."],
};
// Documentos que saem sozinhos (migration 241). Cada impressora marcada recebe a própria cópia.
const DOCUMENTOS = [
  ["imprimeNfce", "NFC-e", "Quando a SEFAZ autoriza a nota"], ["imprimeNfe", "NF-e", "Quando a SEFAZ autoriza a nota"],
  ["imprimeVendaBalcao", "Venda de balcão", "Cupom do cliente nas vendas sem nota"], ["imprimeComprovante", "Comprovante de mesa e comanda", "Quando o caixa imprime ao fechar a conta"],
];
const ativa = (i) => i.ativo !== false;
const juntar = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} e ${l.at(-1)}`);

/** O que cada impressora recebe e como foram as últimas impressões dela. */
function montar(imp, setores, categorias, produtos, impressoes, agora) {
  const meus = (l) => l.filter((x) => String(x.impressoraId) === String(imp.id));
  const filas = impressoes.filter((f) => (f.impressoraId != null ? String(f.impressoraId) === String(imp.id) : f.impressoraNome === imp.nome));
  const erros = filas.filter((f) => f.status === "erro").length;
  const ultima = filas.map((f) => f.impressoEmISO).filter(Boolean).sort().at(-1);
  const soNela = meus(produtos).length;
  const recebe = [...meus(setores).map((s) => `setor ${s.nome}`), ...meus(categorias).map((c) => c.nome), ...(soNela ? [`${plural(soNela, ["produto", "produtos"])} só nela`] : []), ...DOCUMENTOS.filter(([campo]) => imp[campo]).map(([, nome]) => nome)];
  return { ...imp, erros, recebe, ultima: ultima ? `Imprimiu há ${tempo(Math.max(0, Math.round((agora - new Date(ultima)) / 60000)))}` : "" };
}

function Formulario({ impressora, gravar, testar, fechar }) {
  const [f, setF] = useState(() => (impressora ? { nome: impressora.nome || "", destino: impressora.destino || "", tipo: impressora.tipo || "local", observacao: impressora.observacao || "", impressaoAuto: impressora.impressaoAuto !== false, ativo: ativa(impressora) } : NOVA));
  const [salvando, setSalvando] = useState(false);
  // Os nomes exatos vêm do QZ Tray deste computador: digitado de memória, o nome raramente bate. null = ninguém buscou.
  const [achadas, setAchadas] = useState(null);
  const [buscando, setBuscando] = useState(false);
  const mudar = (campo) => (e) => setF({ ...f, [campo]: e.target.value });
  const [exemplo, ajuda] = DESTINO[f.tipo] || DESTINO.local;
  const buscar = async () => { setBuscando(true); try { setAchadas(await listarImpressorasDoSistema()); } finally { setBuscando(false); } };
  const salvar = async (e) => { e.preventDefault(); if (salvando) return; setSalvando(true); await gravar(f); setSalvando(false); };
  const cheio = f.observacao.length >= OBSERVACAO_MAX;
  return (
    <Detalhe titulo={impressora ? `Editar ${impressora.nome}` : "Nova impressora"} sub="Depois de salvar, faça um teste." fechar={fechar}>
      <form className="op-campos" onSubmit={salvar}>
        <Campo rotulo="Nome" value={f.nome} onChange={mudar("nome")} placeholder="Cozinha, bar, caixa" autoFocus={!impressora} />
        <Campo rotulo="Onde está" value={f.tipo} onChange={mudar("tipo")} opcoes={TIPOS_IMPRESSORA.map((t) => [t.id, t.label])} />
        <Campo rotulo="Endereço ou nome no sistema" value={f.destino} onChange={mudar("destino")} placeholder={exemplo} ajuda={ajuda}>
          {f.tipo === "local" && <button type="button" className="rs-link" disabled={buscando} onClick={buscar}>{buscando ? "Procurando neste computador" : "Ver os nomes pelo QZ Tray"}</button>}
          {f.tipo === "local" && achadas?.length > 0 && <Escolhas rotulo="Impressoras encontradas" opcoes={achadas.map((n) => [n, n])} valor={f.destino} mudar={(destino) => setF({ ...f, destino })} />}
          {f.tipo === "local" && achadas?.length === 0 && <p className="dp-detalhe">Nenhuma encontrada. Confira se o QZ Tray está instalado e aberto neste computador.</p>}
        </Campo>
        <Campo rotulo="Observação" linhas={2} maxLength={OBSERVACAO_MAX} value={f.observacao} onChange={mudar("observacao")} placeholder="USB no computador da chapa" ajuda={`${f.observacao.length}/${OBSERVACAO_MAX}${cheio ? ", limite atingido" : ""}`} />
        <Chave rotulo="Impressão automática" ligada={f.impressaoAuto} mudar={(v) => setF({ ...f, impressaoAuto: v })} />
        <Chave rotulo="Impressora ativa" ligada={f.ativo} mudar={(v) => setF({ ...f, ativo: v })} />
        <div className="op-botoes"><button type="submit" className="rs-bt rs-principal" disabled={salvando}>{salvando ? "Salvando" : "Salvar impressora"}</button><Botao variante="ghost" onClick={() => testar(f)}>Testar</Botao></div>
      </form>
    </Detalhe>
  );
}

/** Operação › Impressoras: onde cada pedido sai no papel e o que o caixa imprime sozinho. */
export default function Impressoras({ impressoras = [], setores = [], categorias = [], produtos = [], impressoes = [], api = null, lojaInfo = null, notify = () => {}, irParaCategorias, telas, irPara }) {
  const [faixa, setFaixa] = useState("todas");
  const [busca, setBusca] = useState("");
  const [vista, setVista] = useState(null); // { nova } | { id }
  const [paraInativar, setParaInativar] = useState(null);
  const [gravandoDoc, setGravandoDoc] = useState("");
  const avisarOk = (texto) => notify("success", texto);
  const avisarErro = (texto) => notify("error", texto);

  const todas = [...impressoras].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || String(a.nome).localeCompare(String(b.nome), "pt-BR")).map((i) => montar(i, setores, categorias, produtos, impressoes, new Date()));
  const passa = { todas: () => true, ativas: ativa, erro: (i) => i.erros > 0 };
  const quantas = (f) => todas.filter(passa[f]).length;
  const termo = busca.trim().toLowerCase();
  const lista = todas.filter(passa[faixa]).filter((i) => !termo || `${i.nome} ${i.destino} ${rotuloTipoImpressora(i.tipo)} ${i.observacao || ""}`.toLowerCase().includes(termo));
  // Categoria sem impressora só é problema se algum produto dela não sair por outro caminho (produto ou setor).
  const cadastro = { setores, categories: categorias, impressoras };
  const semPapel = (c) => { const dela = produtos.filter((p) => p.active !== false && (String(p.categoriaId ?? "") === String(c.id) || p.category === c.nome)); return !dela.length || dela.some((p) => !impressoraDoProduto(p, cadastro)); };
  const semImpressora = categorias.filter((c) => !c.impressoraId && c.active !== false && semPapel(c)).map((c) => c.nome);
  const editando = vista?.id != null && impressoras.find((i) => i.id === vista.id);

  async function gravar(f) {
    const [nome, destino] = [f.nome.trim(), f.destino.trim()];
    if (!nome) return avisarErro("Informe o nome da impressora.");
    if (!destino) return avisarErro("Informe o endereço ou o nome da impressora no sistema. Sem ele não há teste nem impressão.");
    if (impressoras.some((i) => i.id !== editando?.id && (i.nome || "").trim().toLowerCase() === nome.toLowerCase())) return avisarErro("Já existe uma impressora com esse nome.");
    const dados = { nome, destino, tipo: f.tipo, observacao: f.observacao.trim(), impressaoAuto: f.impressaoAuto, ativo: f.ativo };
    try {
      if (editando) await api?.editar(editando.id, { ...dados, ordem: editando.ordem ?? 0 });
      else await api?.add({ ...dados, ordem: impressoras.length });
      avisarOk(editando ? "Impressora atualizada." : "Impressora cadastrada. Faça um teste de impressão.");
      setVista(null);
    } catch (falha) { avisarErro(falha?.message || "Não foi possível salvar a impressora."); }
    return undefined;
  }
  async function mudarSituacao(i, valor) {
    try { await api?.editar(i.id, { ativo: valor }); avisarOk(valor ? "Impressora reativada." : "Impressora inativada."); } catch { avisarErro("Não foi possível alterar a situação."); }
    setParaInativar(null);
  }
  async function marcarDocumento(campo, id) {
    const i = impressoras.find((x) => x.id === id);
    setGravandoDoc(campo);
    try { await api?.editar(id, { [campo]: !i[campo] }); avisarOk(i[campo] ? `${i.nome} não recebe mais este documento.` : `${i.nome} passa a receber este documento.`); } catch (e) { avisarErro(e?.message || "Não foi possível salvar."); } finally { setGravandoDoc(""); }
  }
  // Primeiro tenta sair direto, pelo ACBrMonitor via QZ Tray. Sem eles neste computador, abre a janela de impressão.
  async function testar(i) {
    const corpo = htmlTesteImpressora(i, lojaInfo);
    const direto = await imprimirViaAcbr(corpo, { destino: i.destino });
    if (direto.ok) return avisarOk(`O teste saiu direto na impressora "${i.destino}".`);
    if (!(await abrirCupomTermico(`Teste: ${i.nome || "impressora"}`, corpo))) return avisarErro("O navegador bloqueou a janela de impressão. Libere os pop-ups e tente de novo.");
    if (direto.erro === "QZ_INDISPONIVEL") return avisarOk("Escolha a impressora na janela que abriu. Para sair sozinha, o QZ Tray e o ACBrMonitor precisam estar abertos neste computador.");
    return avisarErro(`O ACBrMonitor não imprimiu sozinho: ${direto.erro || "motivo não informado"}. Escolha a impressora na janela que abriu.`);
  }
  const ativas = impressoras.filter(ativa);

  return (
    <Tela id="setor-impressoras" titulo="Impressoras" apoio="Onde cada pedido sai no papel" telas={telas} irPara={irPara} aberto={!!(vista?.nova || editando)} acoes={<Botao onClick={() => setVista({ nova: true })}>Nova impressora</Botao>}>
      {todas.length > 0 && <Faixas valor={faixa} mudar={(f) => { setFaixa(f); setVista(null); }} itens={[
        { id: "todas", nome: "Cadastradas", valor: inteiro(todas.length), nota: "na loja" }, { id: "ativas", nome: "Ativas", valor: inteiro(quantas("ativas")), nota: "recebendo pedidos" },
        { id: "erro", nome: "Com erro", valor: inteiro(quantas("erro")), nota: quantas("erro") ? "precisa de atenção" : "tudo funcionando" },
      ]} />}
      {semImpressora.length > 0 && (
        <Alerta titulo={semImpressora.length === 1 ? `A categoria ${semImpressora[0]} está sem impressora` : `${semImpressora.length} categorias sem impressora`} acao={irParaCategorias && "Escolher impressora"} ir={irParaCategorias}>
          {semImpressora.length > 1 && `${semImpressora.slice(0, 3).join(", ")}${semImpressora.length > 3 ? ` e mais ${semImpressora.length - 3}` : ""}. `}Os pedidos não saem no papel. Escolha no setor, no produto ou na categoria.
        </Alerta>
      )}
      <div className="rs-corpo">
        <Quadro className="rs-pesquisa" titulo="Impressoras" apoio={plural(lista.length, UNIDADE)} busca={busca} buscar={todas.length > 1 ? setBusca : undefined} dica="Nome ou endereço">
          <ul className="op-linhas" aria-label="Impressoras">
            {lista.map((i) => (
              <Linha key={i.id} titulo={i.nome} situacao={!ativa(i) ? "Inativa" : i.erros ? plural(i.erros, ["impressão com erro", "impressões com erro"]) : i.impressaoAuto === false ? "Impressão manual" : "Ativa"} tom={!ativa(i) ? "" : i.erros ? "ruim" : i.impressaoAuto === false ? "atencao" : "bom"}
                texto={i.recebe.length ? `Recebe ${juntar(i.recebe)}` : "Ainda não recebe nada"} extra={[i.ultima, `${rotuloTipoImpressora(i.tipo)}, ${i.destino || "sem endereço"}`, i.observacao].filter(Boolean).join(". ")}>
                <Botao variante="ghost" onClick={() => testar(i)}>Testar</Botao>
                <Botao variante="ghost" onClick={() => setVista({ id: i.id })}>Editar</Botao>
                <Botao variante="ghost" onClick={() => (ativa(i) ? setParaInativar(i) : mudarSituacao(i, true))}>{ativa(i) ? "Inativar" : "Ativar"}</Botao>
              </Linha>
            ))}
          </ul>
          {!lista.length && (todas.length ? <Vazio>Nenhuma impressora encontrada. Mude a busca ou o filtro.</Vazio> : <Vazio titulo="Nenhuma impressora cadastrada.">Cadastre a primeira em Nova impressora e faça um teste.</Vazio>)}
        </Quadro>
        {vista?.nova && <Formulario key="nova" gravar={gravar} testar={testar} fechar={() => setVista(null)} />}
        {editando && <Formulario key={editando.id} impressora={editando} gravar={gravar} testar={testar} fechar={() => setVista(null)} />}
      </div>
      {ativas.length > 0 && (
        <section className="dp-cartao op-quadro op-abaixo" aria-label="O que imprime sozinho no caixa">
          <h2 className="pp-titulo-item">O que imprime sozinho no caixa</h2>
          <p className="dp-detalhe">Toque nas impressoras que recebem uma cópia assim que a venda fecha. A impressão automática delas também precisa estar ligada.</p>
          <ul className="op-linhas">
            {DOCUMENTOS.map(([campo, nome, texto]) => (
              <li key={campo} className="op-imprime"><p><b>{nome}</b><span className="dp-detalhe">{texto}</span></p>
                <Escolhas rotulo={nome} opcoes={ativas.map((i) => [i.id, i.nome])} valor={ativas.filter((i) => i[campo]).map((i) => i.id)} mudar={(id) => marcarDocumento(campo, id)} ocupado={gravandoDoc === campo} /></li>
            ))}
          </ul>
        </section>
      )}
      <details className="dp-cartao op-comofunciona op-abaixo">
        <summary>Como configurar</summary>
        <ol>
          <li>Instale ou compartilhe a impressora no computador.</li><li>Cadastre aqui o nome e o endereço e toque em Testar.</li>
          <li>Escolha a impressora de cada setor em Setores de Produtos. Se um item sai em outra, escolha no cadastro do produto: ela tem prioridade.</li><li>Acompanhe o que saiu em Fila de impressão.</li>
        </ol>
      </details>
      {paraInativar && (
        <PrimeModal titulo={`Inativar ${paraInativar.nome}?`} onFechar={() => setParaInativar(null)} maxWidth="max-w-md"
          footer={<><PrimeButton onClick={() => setParaInativar(null)} variante="ghost">Cancelar</PrimeButton><PrimeButton onClick={() => mudarSituacao(paraInativar, false)} variante="danger">Confirmar</PrimeButton></>}>
          <p className="text-sm text-[var(--pp-text-body)]">Ela deixa de receber pedidos e some da escolha de setores, categorias e produtos. O histórico de impressão continua guardado.</p>
        </PrimeModal>
      )}
    </Tela>
  );
}
