# NFC-e sem resposta da SEFAZ-SP (homologação) — 16/12

**Sintoma:** todas as NFC-e de homologação respondidas até 11/12; de 15/12 01:04 em diante, 335 falhas e nenhuma resposta.

**Causa provável:** a Vercel (região `iad1`, EUA) não completa a conexão com `homologacao.nfce.fazenda.sp.gov.br`.
Do Brasil o mesmo endereço responde (403 sem certificado). Do Vercel, a produção de SP responde (Monitor SEFAZ).
Certificado e código de emissão não mudaram. Não dá para saber daqui se é bloqueio de acesso de fora ou instabilidade.

**Correção (branch `fix/nfce-sefaz-conexao`, falta publicar em HML e confirmar):**
- `vercel.json`: `api/fiscal-emitir.js` roda em `gru1` (o banco fica nos EUA: emissão pode ficar ~1 s mais lenta).
  Se a Vercel recusar região por função no plano atual, o deploy falha e a versão anterior continua no ar.
- `transporte.js`: conexão própria (sem o corte de 5 s do agente do Node), 10 s para conectar, 30 s para responder.
  Queda depois de conectado passou a ser "incerta" (consulta antes de reenviar).
- `envioAutomatico.js`: fila começa pela nota menos tentada e só para após 2 falhas seguidas.

**Como confirmar em HML:** testar conexão na tela fiscal; depois uma venda com NFC-e autorizada.
