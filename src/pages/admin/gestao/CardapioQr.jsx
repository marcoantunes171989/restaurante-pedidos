import { useState } from "react";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { plural } from "../../../components/painel/formatos.js";
import { Botao, Chave, Faixas, Linha, Quadro, Tela, Vazio, VerMais } from "../../../components/painel/Pecas.jsx";
import { useAosPoucos } from "../../../components/painel/lista.js";
import { Foto } from "../../../components/painel/PecasDeCadastro.jsx";

const noQr = (p) => p.visivelQr !== false;

/** Gestão › Cardápio QR: o que o cliente vê e pede na mesa, e o setor de cada produto. */
export default function CardapioQr({ products = [], setores = [], salvarProdutoQr = async () => {}, irParaProdutos = () => {}, telas, irPara }) {
  const [faixa, setFaixa] = useState("qr");
  const [busca, setBusca] = useState("");
  const vendendo = products.filter((p) => p.active !== false);
  const passa = { qr: noQr, fora: (p) => !noQr(p), semSetor: (p) => !p.setorId };
  const quantos = (f) => inteiro(vendendo.filter(passa[f]).length);
  const termo = busca.trim().toLowerCase();
  const lista = vendendo.filter(passa[faixa]).filter((p) => !termo || `${p.name} ${p.category || ""}`.toLowerCase().includes(termo)).sort((a, b) => (a.featuredOrder ?? 0) - (b.featuredOrder ?? 0) || String(a.name).localeCompare(String(b.name), "pt-BR"));
  const [visiveis, rodape] = useAosPoucos(lista, `${faixa}:${busca}`, 20);
  const ativos = setores.filter((s) => s.ativo !== false);
  const pode = (p) => [(p.ingredients || []).length > 0 && "tirar ingredientes", (p.adicionais || []).length > 0 && "incluir adicionais"].filter(Boolean).join(" e ");
  return (
    <Tela id="cardapioqr" titulo="Cardápio QR" apoio="O que o cliente vê e pede na mesa" telas={telas} irPara={irPara} acoes={<Botao onClick={irParaProdutos}>Editar produtos</Botao>}>
      <Faixas valor={faixa} mudar={setFaixa} itens={[
        { id: "qr", nome: "No QR Code", valor: quantos("qr"), nota: "o cliente pode pedir" }, { id: "fora", nome: "Fora do QR Code", valor: quantos("fora"), nota: "só pelo garçom" }, { id: "semSetor", nome: "Sem setor próprio", valor: quantos("semSetor"), nota: "seguem o da categoria" },
      ]} />
      <Quadro className="op-curta" titulo={{ qr: "O cliente vê na mesa", fora: "Fora do QR Code", semSetor: "Sem setor próprio" }[faixa]} apoio={`${plural(lista.length, ["produto", "produtos"])}. Ligue ou desligue na hora`} busca={busca} buscar={vendendo.length > 1 ? setBusca : undefined} dica="Nome ou categoria">
        <ul className="op-linhas" aria-label="Produtos do QR Code">
          {visiveis.map((p) => (
            <Linha key={p.id} foto={<Foto produto={p} />} titulo={p.name} situacao={p.category || "Sem categoria"} texto={reais(Number(p.precoPromocional) > 0 ? p.precoPromocional : p.price)} extra={pode(p) && `O cliente pode ${pode(p)}`}>
              <select className="rs-filtro pp-controle-livre" aria-label={`Setor de ${p.name}`} value={p.setorId ?? ""} onChange={(e) => salvarProdutoQr(p.id, { setorId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Setor da categoria</option>{ativos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select>
              <span className="ge-so-chave"><Chave rotulo={`Mostrar ${p.name} no QR Code`} ligada={noQr(p)} mudar={(v) => salvarProdutoQr(p.id, { visivelQr: v })} /></span>
            </Linha>
          ))}
        </ul>
        {!lista.length && <Vazio>{vendendo.length ? "Nenhum produto aqui. Mude a busca ou o filtro." : "Cadastre produtos para montar o cardápio."}</Vazio>}
        <VerMais {...rodape} />
      </Quadro>
    </Tela>
  );
}
