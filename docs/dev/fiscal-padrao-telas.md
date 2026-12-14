# Módulo Fiscal no padrão das telas do admin

**Situação (13/12/2026):** aprovado pelo dono na prévia (dados de exemplo). Commits locais na branch
`feat/fiscal-padrao-telas`; ainda **não enviado** para homologação nem produção.

## O que mudou
- Referência usada: Central Fiscal (`src/pages/admin/CentralFiscalAdmin.jsx`) e as páginas redesenhadas.
- Listas em linhas, chave Ativo/Inativo (`ChaveSituacao`), confirmação (`Confirmacao`), janela central
  (`ModalCentral`), filtros (`FilterChip`), peso de fonte máximo 600.
- Emissão em abas (Situação, Certificado e CSC, Séries, Pagamentos e nota). As seções ficam montadas,
  só escondidas; o atalho do assistente troca de aba sozinho.
- Avisos apontam o menu **Fiscal** (antes "Configurações ›" ou "Minha Empresa").
- Nenhuma regra fiscal foi alterada.

## Pendências
- Ver na homologação, com dados reais, inclusive no celular.
- Janelas de ver/comparar regra, NCM em uso e cupons não foram abertas na prévia.
- `LojaFiscalConfig`, `FiscalAdmin` e telas relacionadas continuam dentro de `src/App.jsx`.
- A "sugestão" citada no pedido original não chegou em texto.
