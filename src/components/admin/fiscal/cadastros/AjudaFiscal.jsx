import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { FilterChip } from "../../../Prime";
import PainelDetalhe from "../../../ModalCentral.jsx";

// Central de ajuda / documentação do módulo Fiscal (botão "?" no cabeçalho).
// Índice à esquerda, conteúdo à direita, cores do sistema — inspirada na
// Central de ajuda do PDV.
const CLASSE_TEXTO_DA_AJUDA = "text-[14px] leading-relaxed text-[var(--pp-text-body)]";
const FISCAL_DOC = [
  { id: "visao", titulo: "Visão geral", blocos: [
    { p: "O módulo Fiscal centraliza a tributação em cadastros reutilizáveis. Você configura uma vez e vincula aos produtos, sem repetir item a item." },
    { lista: ["Arquitetura: Produto → NCM → Regra de ICMS.", "CFOP, PIS, COFINS, IPI e CEST são vinculados direto no produto.", "Alterar uma regra reflete em todos os produtos que a usam."] },
  ] },
  { id: "cadastros", titulo: "Os cadastros", blocos: [
    { p: "Use a sub-navegação no topo para alternar entre os cadastros:" },
    { lista: ["NCM: classificação, CEST, tipo (TIPI) e a regra de ICMS vinculada.", "Regras de ICMS: origem, CST/CSOSN, alíquota, redução, ST/MVA, FCP, UFs.", "CFOP: código, tipo (entrada/saída), operação e finalidade.", "PIS / COFINS / IPI: código, CST, tipo de cálculo e alíquota.", "CEST: código e descrição."] },
    { p: "Cada lista tem busca, filtro por situação (ativos/inativos), paginação, seleção e ações em lote, além da contagem de produtos vinculados." },
  ] },
  { id: "ncm", titulo: "NCM e importação TIPI", blocos: [
    { p: "Cadastre NCMs manualmente ou importe a Tabela TIPI em XLSX (botão “Importar TIPI”)." },
    { lista: ["Só entram NCMs com 8 dígitos e com descrição e tipo preenchidos.", "Códigos incompletos (capítulos/posições) e duplicados são ignorados.", "A importação mostra um resumo e uma barra de progresso.", "No cadastro manual, o código do NCM é validado na base nacional (Siscomex)."] },
  ] },
  { id: "vinculo", titulo: "Vincular ao produto", blocos: [
    { p: "No cadastro do produto, aba Fiscal, selecione o NCM (que traz a regra de ICMS) e os demais vínculos (CFOP, PIS, COFINS, IPI, CEST)." },
    { p: "A tela mostra a regra de ICMS resolvida pelo NCM escolhido." },
  ] },
  { id: "lote", titulo: "Atualização em lote", blocos: [
    { p: "Aplique vínculos fiscais a muitos produtos de uma vez, em 3 passos:" },
    { lista: ["1. Filtre por categoria, NCM, regra de ICMS, CFOP e situação; marque todos ou escolha produto a produto.", "2. Defina o que alterar (deixe “Não alterar” no que deve permanecer).", "3. Veja o impacto (“afetará X produtos”), simule campo a campo (antes → depois) e confirme."] },
    { p: "Inclui produtos que ainda não têm a informação. A confirmação registra tudo no Histórico e na auditoria." },
  ] },
  { id: "historico", titulo: "Histórico e reversão", blocos: [
    { p: "A aba Histórico lista cada lote aplicado, com data, usuário e o antes → depois de cada produto." },
    { lista: ["Reverter lote: desfaz todas as alterações daquele lote.", "Reverter item: desfaz apenas uma alteração específica.", "Itens já revertidos ficam marcados."] },
  ] },
  { id: "regras", titulo: "Regras e validações", blocos: [
    { lista: [
      "Campos obrigatórios são marcados com * — o botão salvar só habilita quando estão preenchidos e válidos.",
      "NCM não permite duplicidade (mesmo código).",
      "Inativar/excluir NCM só é permitido sem produtos vinculados; havendo vínculo, um modal mostra os produtos para manutenção.",
      "Excluir um cadastro em uso desvincula os produtos (FK on delete set null).",
    ] },
  ] },
];

export default function FiscalAjuda({ contexto = {}, onFechar }) {
  const [ativa, setAtiva] = useState(FISCAL_DOC[0].id);
  const secao = FISCAL_DOC.find((s) => s.id === ativa) || FISCAL_DOC[0];
  return (
    <PainelDetalhe ariaLabel="Ajuda do módulo Fiscal" icone={<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]" aria-hidden="true"><CircleHelp className="h-[18px] w-[18px]" /></span>} titulo="Como usar os Cadastros Fiscais"
      subtitulo={`${contexto.empresa || "Documentação da tela"} · ${contexto.ncm ?? 0} NCM · ${contexto.icms ?? 0} regra(s) de ICMS · ${contexto.produtos ?? 0} produto(s)`}
      onFechar={onFechar}>
      <nav aria-label="Índice" className="flex flex-wrap gap-2">
        {FISCAL_DOC.map((s) => (
          <FilterChip key={s.id} size="sm" selected={ativa === s.id} onClick={() => setAtiva(s.id)} label={s.titulo} />
        ))}
      </nav>
      <h3 className="mt-4 text-[15px] font-semibold text-[#012E46]">{secao.titulo}</h3>
      <div className="mt-2 space-y-3">
        {secao.blocos.map((bloco, i) => (bloco.p
          ? <p key={i} className={CLASSE_TEXTO_DA_AJUDA}>{bloco.p}</p>
          : (
            <ul key={i} className="space-y-1.5">
              {bloco.lista.map((item, j) => (
                <li key={j} className={`flex gap-2 ${CLASSE_TEXTO_DA_AJUDA}`}><span className="text-[#F38525]">•</span><span>{item}</span></li>
              ))}
            </ul>
          )
        ))}
      </div>
    </PainelDetalhe>
  );
}
