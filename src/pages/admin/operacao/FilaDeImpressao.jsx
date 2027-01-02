import { useState } from "react";
import { rotuloStatusImpressao } from "../../../lib/impressaoCozinha";
import { imprimirFilaProducao } from "../../pdv/pdvCuponsTermicos";
import { inteiro } from "../../../components/painel/valores.js";
import { plural } from "../../../components/painel/formatos.js";
import { Alerta, Botao, Faixas, Linha, Quadro, Tela, Vazio, VerMais } from "../../../components/painel/Pecas.jsx";
import { useAosPoucos } from "../../../components/painel/lista.js";
import { nomeDaMesa } from "./comandas.js";

const UNIDADE = ["impressão", "impressões"];
const FALHOU = "O navegador bloqueou a janela ou a impressão foi cancelada. Libere os pop-ups e tente de novo.";
const parada = (f) => f.status === "pendente" || f.status === "erro";
const FILTRAR = {
  atencao: (f) => parada(f) || !!f.precisaIntervencao, erro: (f) => f.status === "erro", espera: (f) => f.status === "pendente", impressas: (f) => f.status === "impresso" || f.status === "reimpresso", canceladas: (f) => f.status === "cancelado",
};
const SITUACAO = { erro: ["Não imprimiu", "ruim"], pendente: ["Esperando", "atencao"], impresso: ["Impressa", "bom"], reimpresso: ["Reimpressa", "bom"], cancelado: ["Cancelada", ""] };
const situacaoDe = (f) => SITUACAO[f.status] || [rotuloStatusImpressao(f.status).label, ""];
const hora = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  const h = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? `às ${h}` : `em ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${h}`;
};
const itensDe = (f) => (f.itens || []).map((i) => `${i.quantity} ${i.name}`).join(", ");
const ondeDe = (f) => [f.comanda && `Comanda ${f.comanda}`, nomeDaMesa(f.mesa)].filter(Boolean).join(", ");
const COLUNAS = [
  { id: "setor", titulo: "Setor", de: (f) => f.setorNome }, { id: "itens", titulo: "Itens", de: itensDe }, { id: "onde", titulo: "Comanda e mesa", de: ondeDe }, { id: "impressora", titulo: "Impressora", de: (f) => f.impressoraNome || "Sem impressora" },
  { id: "situacao", titulo: "Situação", de: (f) => situacaoDe(f)[0] }, { id: "quando", titulo: "Quando", de: (f) => (f.criadoEmISO ? new Date(f.criadoEmISO).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "") }, { id: "motivo", titulo: "Motivo", de: (f) => f.erroMsg, soExcel: true },
];

/** Operação › Fila de impressão: o que não saiu no papel vem primeiro, com a ação que resolve. */
export default function FilaDeImpressao({ lojaInfo = null, impressoras = [], impressoes = [], onRecarregar = async () => {}, onAtualizarStatus = async () => undefined, telas, irPara }) {
  const [faixa, setFaixa] = useState("atencao");
  const [busca, setBusca] = useState("");
  const [ocupada, setOcupada] = useState(null); // id da linha, "todas" ou null
  const termo = busca.trim().toLowerCase();
  const quantas = (f) => impressoes.filter(FILTRAR[f]).length;
  const lista = impressoes.filter(FILTRAR[faixa]).filter((f) => !termo || `${f.setorNome} ${f.pedidoId} ${ondeDe(f)} ${f.mesa || ""} ${itensDe(f)} ${f.impressoraNome || ""}`.toLowerCase().includes(termo));
  const [visiveis, rodape] = useAosPoucos(lista, `${faixa}:${busca}`, 15);

  const tentativas = (f) => (f.tentativas || 0) + 1;
  const resolver = (f, status) => onAtualizarStatus(f.id, { status, tentativas: tentativas(f), precisaIntervencao: false });
  async function imprimir(f) {
    if (await imprimirFilaProducao(f, { lojaInfo })) { await resolver(f, f.status === "impresso" ? "reimpresso" : "impresso"); return true; }
    await onAtualizarStatus(f.id, { status: "erro", erroMsg: FALHOU, tentativas: tentativas(f), precisaIntervencao: true });
    return false;
  }
  const travar = async (id, fazer) => { setOcupada(id); try { await fazer(); } finally { setOcupada(null); } };
  const comErro = impressoes.filter(FILTRAR.erro);
  // Uma por vez, e para na primeira que falhar: com a janela bloqueada, as outras falhariam do mesmo jeito.
  const imprimirTodas = () => travar("todas", async () => { for (const f of comErro) if (!(await imprimir(f))) break; });
  const nomesComErro = [...new Set(comErro.map((f) => f.impressoraNome).filter(Boolean))];
  const nenhumaAtiva = !impressoras.some((i) => i.ativo !== false);

  return (
    <Tela id="impressoes" titulo="Fila de impressão" apoio="O que saiu e o que não saiu no papel" telas={telas} irPara={irPara} acoes={<Botao onClick={() => onRecarregar()}>Atualizar</Botao>}>
      <Faixas valor={faixa} mudar={setFaixa} itens={[
        { id: "atencao", nome: "Precisam de você", valor: inteiro(quantas("atencao")), nota: quantas("atencao") ? "ainda sem papel" : "tudo em dia" }, { id: "erro", nome: "Com erro", valor: inteiro(quantas("erro")), nota: "reimprima ou avise a cozinha" },
        { id: "espera", nome: "Esperando", valor: inteiro(quantas("espera")), nota: "na fila da impressora" }, { id: "impressas", nome: "Impressas", valor: inteiro(quantas("impressas")), nota: "das mais recentes" },
        ...(quantas("canceladas") ? [{ id: "canceladas", nome: "Canceladas", valor: inteiro(quantas("canceladas")), nota: "não vão para o papel" }] : []),
      ]} />
      {comErro.length > 0 ? (
        <Alerta titulo={nomesComErro.length === 1 ? `A impressora ${nomesComErro[0]} não está imprimindo` : "Há impressões com erro"} acao={comErro.length > 1 ? "Reimprimir todas" : undefined} ir={imprimirTodas} ocupado={!!ocupada}>
          {plural(comErro.length, ["pedido não saiu", "pedidos não saíram"])}. Confira se ela está ligada e com papel.
        </Alerta>
      ) : nenhumaAtiva && (
        <Alerta titulo="Nenhuma impressora ativa" acao={irPara && "Ver impressoras"} ir={() => irPara("setor-impressoras")}>Cadastre uma impressora e faça o teste para os pedidos saírem no papel.</Alerta>
      )}
      <Quadro titulo={{ atencao: "O que não saiu no papel", erro: "Com erro", espera: "Esperando", impressas: "Impressas", canceladas: "Canceladas" }[faixa]} apoio={plural(lista.length, UNIDADE)} busca={busca} buscar={impressoes.length > 1 ? setBusca : undefined} dica="Setor, comanda, mesa ou item"
        exportacao={{ titulo: "Fila de impressão", unidade: UNIDADE, colunas: COLUNAS, linhas: lista, loja: lojaInfo?.nome }}>
        {lista.length ? (
          <ul className="op-linhas" aria-label="Impressões">
            {visiveis.map((f) => {
              const [nome, tom] = situacaoDe(f);
              const travada = ocupada === "todas" || ocupada === f.id;
              return (
                <Linha key={f.id} titulo={f.setorNome} situacao={f.precisaIntervencao && f.status !== "erro" ? `${nome}, precisa de atenção` : nome} tom={tom} texto={itensDe(f) || "Sem itens"}
                  extra={[f.erroMsg && f.erroMsg.replace(/\.$/, ""), [ondeDe(f), hora(f.criadoEmISO), f.impressoraNome ? `impressora ${f.impressoraNome}` : "sem impressora"].filter(Boolean).join(", ")].filter(Boolean).join(". ")}>
                  <Botao variante={f.status === "erro" ? "principal" : "ghost"} disabled={travada} onClick={() => travar(f.id, () => imprimir(f))}>{ocupada === f.id ? "Imprimindo" : "Reimprimir"}</Botao>
                  {parada(f) && <Botao variante="ghost" disabled={travada} onClick={() => travar(f.id, () => resolver(f, "impresso"))}>Já saiu</Botao>}
                  {parada(f) && <Botao variante="ghost" disabled={travada} onClick={() => travar(f.id, () => onAtualizarStatus(f.id, { status: "cancelado", precisaIntervencao: false }))}>Cancelar</Botao>}
                </Linha>
              );
            })}
          </ul>
        ) : termo ? <Vazio>Nada encontrado. Mude a busca.</Vazio> : <Vazio titulo="Nada parado aqui.">As impressões por setor estão em dia.</Vazio>}
        <VerMais {...rodape} />
      </Quadro>
    </Tela>
  );
}
