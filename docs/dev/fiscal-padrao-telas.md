# Módulo Fiscal no padrão das telas do admin

**Situação (13/12/2026):** aprovado pelo dono na prévia (dados de exemplo). Commits locais na branch
`feat/fiscal-padrao-telas`; ainda **não enviado** para homologação nem produção.

## O que mudou
- Referência usada: Central Fiscal (`src/pages/admin/CentralFiscalAdmin.jsx`) e as páginas redesenhadas.
- Listas em linhas, chave Ativo/Inativo (`ChaveSituacao`), confirmação (`Confirmacao`), janela central
  (`ModalCentral`), filtros (`FilterChip`), peso de fonte máximo 600.
- Emissão em abas (Situação, Certificado e CSC, Séries, Pagamentos e nota). As seções ficam montadas,
  só escondidas; o atalho do assistente troca de aba sozinho.
- Os avisos apontam **Configurações ›** (é lá que ficam essas telas no menu lateral).
- Nenhuma regra fiscal foi alterada.

## Pendências
- Ver na homologação, com dados reais, inclusive no celular.
- Janelas de ver/comparar regra, NCM em uso e cupons não foram abertas na prévia.
- A "sugestão" citada no pedido original não chegou em texto.

## Telas separadas do App.jsx (13/12/2026)
Branch `feat/fiscal-telas-em-arquivos` (local, sem push), criada a partir de `feat/fiscal-padrao-telas`.
Só reorganização: o código foi movido linha por linha, sem mudar visual, textos ou regra fiscal.

- Tributação: `src/pages/admin/TributacaoAdmin.jsx` e `src/components/admin/fiscal/tributacao/`.
- Testes (homologação): `src/pages/admin/TestesNfceAdmin.jsx` e `src/components/admin/fiscal/DanfeNfceCupom.jsx`.
- Cadastros Fiscais: `src/pages/admin/CadastrosFiscaisAdmin.jsx` e `src/components/admin/fiscal/cadastros/`.
- Auxiliares que o App.jsx também usa: `Paginacao`, `fallbackImage`, `classesCampoAdmin`, `soDigitosTexto`.
