# Release Checklist

Ciclo desejado (nenhuma etapa é automática):

1. LOCAL DEVELOPMENT
2. Testes focados
3. Checkpoint de pacote
4. Suíte completa de testes
5. Build
6. Comparação com baseline de lint
7. `git diff --check`
8. **Aprovação humana**
9. Um push controlado para HML (`homologacao`)
10. Um deploy HML
11. Validação humana em HML
12. Promover o **mesmo código/SHA aprovado** para PROD (`main`)
13. Smoke de produção

## Regras

- Migrations de banco têm **autorização separada** (por ambiente, por migration).
- Nenhuma promoção automática.
- Nunca usar `npm run deploy:prod` como atalho.
