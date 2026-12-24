# database

- `NNN_descricao.sql`: as migrações, em ordem. São aplicadas pela ferramenta de `tools/migracoes/`, que registra as aplicadas em `migracoes.aplicadas` em cada banco. No lawfy-test, o CI aplica antes da integração. Na produção, só o comando manual `npm run aplicar:producao`.
- `functions.sql` e `rls_policies.sql`: o retrato atual das funções e das políticas, para consulta. Não são aplicados pela ferramenta. Mantenha-os em sincronia com cada migração nova.

Migração nova é SQL puro, sem `BEGIN`/`COMMIT`: a transação é da ferramenta, e aplicar e registrar ficam atômicos. Migração que já rodou não se edita; a correção é uma migração nova. Detalhes, comandos e a reconciliação inicial estão em [tools/migracoes/README.md](../tools/migracoes/README.md).
