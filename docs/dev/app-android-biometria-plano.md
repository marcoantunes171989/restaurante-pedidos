# App Android com biometria nativa — plano

Data: 22/12/2026. Situação: **proposta, nada construído**.

## Objetivo

No celular Android, entrar com a digital (ou rosto) em uma janela do próprio app,
sem "chave de acesso", sem gerenciador de senhas do Google.

## O que já existe

| Item | Situação |
|---|---|
| `public/pedido-prime.apk` (página `baixar.html`) | App do tipo TWA: é o Chrome sem a barra. Usa o mesmo WebAuthn do site, então **não resolve**. |
| `mobile/android` | Protótipo com dados fictícios, nunca compilado (ver `mobile/README.md`). Não serve de base para o login. |
| Biometria do site | Removida do login em 25/12/2026. Voltar a ter biometria pede desenvolver de novo. |
| Ferramentas neste servidor | Java e Android SDK não encontrados. |

## Caminhos

| | A. Casca Android própria (recomendado) | B. Capacitor com o site embutido |
|---|---|---|
| Como é | App Kotlin pequeno: abre o site publicado em um WebView e oferece a biometria por uma ponte | O `dist/` vai dentro do APK; plugin de biometria pronto |
| Atualização do sistema | Automática, como hoje | Exige novo APK (ou serviço de atualização) |
| Chamadas `/api/...` | Funcionam como hoje | Precisam ser ajustadas (origem do app é outra) |
| Código a manter | A ponte e a casca são nossas | Depende do plugin de terceiros |

O Capacitor permite apontar para o site publicado (`server.url`), mas a
[documentação](https://capacitorjs.com/docs/config) diz que não é para produção.

## Como funciona o caminho A

1. Primeiro login: usuário e senha digitados. Depois de o servidor aceitar, o app
   pergunta se pode usar a digital.
2. A senha é cifrada com uma chave do Android Keystore que só abre com biometria
   (`BiometricPrompt` com `CryptoObject`). No app, ela deixa de ficar no `localStorage`.
3. Próximas vezes: toque em "Entrar com biometria", digital, login.
4. A ponte só responde para os endereços do Pedido Prime (HML ou PROD, um por versão do app).
5. O site detecta a ponte: dentro do app usa a biometria nativa; fora dele, segue como hoje.

## Fases

| Fase | Entrega | Como se comprova |
|---|---|---|
| 0. Prova | APK de HML que abre o site e mostra a digital | Instalado no celular que hoje falha |
| 1. Login | Salvar, entrar, cancelar, trocar de usuário, digital nova no aparelho | Testes no site + roteiro no celular |
| 2. Paridade | Câmera (comanda, QR), envio de arquivo, impressão, botão voltar, sem internet | Roteiro tela a tela |
| 3. Distribuição | Assinatura, ícone, versão, página de download | Instalação em aparelho limpo |

Parar depois da fase 0 se a digital nativa também falhar no aparelho.

## Riscos a conferir

- **Notificações:** o WebView do Android não oferece o Web Push do navegador (conhecimento
  geral, não conferido nesta pesquisa). Quem depende de aviso no celular precisaria de push nativo.
- **Impressão** (`window.print`) não funciona sozinha no WebView; precisa de tratamento.
- **Chave de assinatura:** guardar fora do repositório, com cópia. Sem ela não há atualização.

## Distribuição

- **APK direto** (como hoje): sem taxa. A
  [verificação de desenvolvedor do Android](https://developer.android.com/developer-verification)
  começou no Brasil em 30/09/2026 para lojas participantes; o FAQ indica que a instalação
  direta não entra nesse prazo. A expansão global está prevista para 2027: conferir antes de publicar.
- **Google Play:** [US$ 25 uma vez](https://support.google.com/googleplay/android-developer/answer/6112435);
  conta pessoal nova exige
  [teste fechado com 12 pessoas por 14 dias](https://support.google.com/googleplay/android-developer/answer/14151465).

## Decisões do dono

1. Caminho A ou B.
2. APK direto ou Google Play.
3. Onde compilar: instalar o Android SDK neste servidor ou compilar no GitHub Actions.
4. Se o app precisa de notificações no celular já na primeira versão.

## Fora do plano

iPhone: exige Mac e conta de desenvolvedor Apple. O iPhone segue no site; a biometria
lá ainda não foi testada em aparelho real.
