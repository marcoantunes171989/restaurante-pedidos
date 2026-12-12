# Juntar mesas (PDV) — plano e desenho

Status: **aprovado e implementado** (12/12/2026), com as regras da coluna "Proposta
(recomendada)". Falta validar em HML com duas mesas ocupadas de teste.
Hoje o botão "Juntar mesas" / Ctrl+J só avisava "ainda não está disponível" e foi
**escondido** do PDV (commit `84b5faf8`, em homologação). O atalho Ctrl+J e a função
08 da paleta continuam avisando.

## 1. O que já existe e muda o tamanho do trabalho

- Uma **conta** do caixa é o conjunto de pedidos abertos com o **mesmo valor de mesa**
  (`order.table`). Não existe uma entidade "conta".
- **Transferir mesa** (`transferirMesaPedidos`, `src/App.jsx`) só troca `order.table`
  dos pedidos da conta. Se o destino já está ocupado, os pedidos passam a ter a mesma
  mesa — ou seja, **as contas já se unem**, e o modal avisa "A mesa já está ocupada:
  as contas serão unificadas.".
- Cada pedido guarda o próprio cliente (`customer`), por isso nada se perde ao unir.
- Não precisa de migration: é a mesma escrita (`transferirMesaPedido` por pedido).

Então "Juntar mesas" é, na prática, **Transferir visto do lado do destino**, escolhendo
**uma ou mais mesas ocupadas** para trazer para a conta aberta, com regras de proteção
que a transferência de hoje não tem.

## 2. Regras propostas (decisões suas)

| # | Tema | Proposta (recomendada) | Alternativa |
|---|------|------------------------|-------------|
| 1 | Onde aparece | Só em conta de **mesa** (Mesa NN). Não aparece em Retirada, Delivery, Balcão nem Comanda. | Liberar também para comandas |
| 2 | Qual conta fica | A conta **aberta na tela** é a principal (fica). Você marca as outras mesas ocupadas que quer trazer. | Escolher a principal dentro do modal |
| 3 | Quantas por vez | 1 ou mais mesas ocupadas, no mesmo passo | Só uma por vez |
| 4 | Cliente | Cada pedido mantém o seu cliente (já é assim). O cabeçalho mostra o da conta principal. | Perguntar qual cliente prevalece |
| 5 | Comanda do cliente | Cada pedido mantém a sua comanda; o modal avisa se as contas têm comandas diferentes. | Bloquear quando as comandas forem diferentes |
| 6 | Pagamento parcial | **Bloqueia** se qualquer conta envolvida já recebeu pagamento (mesma regra que já esconde o Transferir). Mensagem: "Mesa X já tem pagamento. Termine de receber ou estorne antes." | Permitir e somar o já pago |
| 7 | Permissão | Qualquer operador do caixa, **sem PIN de supervisor**, com passo de confirmação e registro de auditoria. | Pedir PIN do supervisor (como no cancelar conta) |
| 8 | Desfazer | Não há "desjuntar" botão. Dá para devolver itens com **Separar itens**. | Criar "Desjuntar" |
| 9 | Descontos, cupom, taxa | Seguem a conta resultante. **A confirmar na implementação** como cada um é guardado (por pedido ou por conta) e se o total recalcula certo. | — |
| 10 | Mesas que estão chamando garçom | Aparecem marcadas na lista (já existe `chamandoGarcom`). | — |

Riscos a testar antes de liberar: desconto/cupom aplicado só numa das contas; taxa de
serviço ligada numa e desligada na outra; mesa com pedido em preparo na cozinha;
duas pessoas juntando a mesma mesa ao mesmo tempo (a última escrita ganha, como na
transferência de hoje).

## 3. Desenho da tela (modal, padrão compacto)

Mesmo padrão do Transferir mesa: sobe de baixo no celular, cabeçalho de 1 linha,
grade de mesas, legenda só com o que existe, 2 botões.

```
┌──────────────────────────────────────────────┐
│ Juntar mesas                              [X] │
│ À Mesa 04 · traga as ocupadas:                │
├──────────────────────────────────────────────┤
│ ● Ocupada                                     │
│ ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐    │
│ │ 02 │ │ 05✓│ │ 07 │ │ 09✓│ │ 11 │ │ 14 │    │   ← só mesas ocupadas
│ │R$48│ │R$72│ │R$31│ │R$95│ │R$20│ │R$63│    │     (✓ = marcada)
│ └────┘ └────┘ └────┘ └────┘ └────┘ └────┘    │
│                                               │
│ 2 mesas · + R$ 167,00  →  conta fica R$ 215,00│   ← resumo numa linha só
│ ⚠ Mesa 09 tem comanda diferente (opcional)    │   ← só quando houver aviso
├──────────────────────────────────────────────┤
│ [ Cancelar ]        [ Juntar 2 mesas ]        │
└──────────────────────────────────────────────┘
```

Passo de confirmação (um clique a mais, como o Transferir):
"Mesas 05 e 09 passam para a Mesa 04. Não dá para desfazer; use Separar itens se
precisar devolver." → [Voltar] [Confirmar].

Casos:
- **Nenhuma mesa ocupada além da atual:** a grade mostra "Não há outras mesas
  ocupadas." e o botão fica apagado.
- **Mesa com pagamento parcial:** aparece apagada, com aviso na linha de baixo.
- **Botão no PDV:** volta a aparecer na linha de ações (Transferir · Juntar mesas ·
  Pré-conta) **só em conta de mesa** e quando houver pelo menos uma outra mesa ocupada.

## 4. Como implementar (depois de aprovado)

1. `ModalJuntarMesas` em `PdvModais.jsx`, reaproveitando `ModalShell`, a legenda e a
   grade do Transferir. Texto no padrão do projeto, sem `font-black`.
2. `confirmarJuntada(mesas)` em `CashierPdv.jsx`: chama `transferirMesaPedidos` para
   os pedidos de cada mesa escolhida, com destino = mesa da conta aberta; mantém a
   seleção na conta principal.
3. Ligar o botão (`onJuntarMesas`) só quando a regra 1 e a 6 permitirem; Ctrl+J e a
   função 08 abrem o mesmo modal.
4. Auditoria `juntar_mesas` com as mesas e a quantidade de pedidos.
5. Testes: aparece só em mesa; bloqueia com pagamento parcial; soma do resumo;
   Ctrl+J; mensagem quando não há outra mesa ocupada.
6. Validação em homologação no navegador: precisa de **duas mesas ocupadas de teste**
   (hoje as contas de HML são Retirada/Consumo no local, não mesas).

## 5. O que preciso de você

Marcar, para cada linha da tabela do item 2, "ok" ou a alternativa. Se concordar com
tudo, basta dizer "aprovado" e eu implemento. Também preciso de duas mesas ocupadas em
HML para testar de verdade.
