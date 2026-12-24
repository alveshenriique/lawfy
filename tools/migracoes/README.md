# Migrações

Aplica as migrações de `database/` em cada banco e registra as aplicadas, para o lawfy-test e a produção não divergirem. Usa o [node-pg-migrate](https://github.com/salsita/node-pg-migrate) com os arquivos SQL como estão.

- **Fonte única:** `database/000_nome.sql`, em ordem numérica. `functions.sql` e `rls_policies.sql` são referência e não entram.
- **Registro:** tabela `migracoes.aplicadas` (`id`, `name`, `run_on`) em cada banco. Fica fora do schema `public`, que o PostgREST expõe.
- **Só para frente:** a ferramenta aplica as pendentes ou marca as que já estavam no banco. Não desfaz, não apaga e não tem comando de rollback.
- **Transação:** da 009 em diante, cada migração roda na transação da ferramenta, com o próprio registro dentro: ou as duas coisas entram, ou nenhuma. As 001 a 008 trazem o próprio `BEGIN`/`COMMIT`, de antes da ferramenta. Se rodarem pela ferramenta (só num banco novo, como o descartável dos testes), o `COMMIT` delas efetiva a migração antes do registro, que fica fora da transação. Se uma migração falhar, ela é desfeita e as seguintes não rodam. As anteriores ficam.
- **Erro:** a mensagem diz qual migração falhou e, em erro de sintaxe, a linha do arquivo.
- **Lock:** a ferramenta segura um lock de sessão no banco, e duas execuções ao mesmo tempo não se cruzam.

## Como trabalhar com as migrações

O ciclo de uma migração neste projeto, do arquivo SQL à produção.

- **Nova migração:** criar `database/NNN_descricao.sql` com o próximo número da sequência, SQL puro sem `BEGIN`/`COMMIT`, e abrir um PR. O CI aplica a migração no lawfy-test e roda os testes de integração automaticamente. O merge acontece com o CI verde. Nenhum passo manual no lawfy-test. As regras do arquivo estão na seção "Convenção para migração nova".
- **Aplicar na produção:** as migrações não sobem para a produção pelo merge. Cada uma é aplicada à mão pelo comando da seção "Produção" (`aplicar:producao`), por quem tem a URL de produção no ambiente. O CI nunca toca a produção.
- **Inspecionar o estado:** `npm run status:teste` e `npm run status:producao` listam aplicadas e pendentes em cada banco, sem gravar.
- **Primeira configuração:** a reconciliação inicial dos dois bancos já foi executada (seção "Reconciliação inicial", mantida como histórico). Ela só vale para um banco novo e não se repete nos existentes.

## Convenção para migração nova

- Nome `NNN_descricao.sql`: três dígitos, o próximo da sequência, e o nome em minúsculas com sublinhado. Arquivo numerado fora do padrão ou número repetido aborta a execução, em vez de ser pulado.
- SQL puro, **sem controle de transação**. A transação é da ferramenta, e aplicar e registrar ficam atômicos. Da 009 em diante, a ferramenta recusa `BEGIN`, `START TRANSACTION`, `COMMIT`, `END`, `ROLLBACK` e `ABORT` de topo, em qualquer forma (`WORK`, `TRANSACTION`, `AND CHAIN`, `ISOLATION LEVEL`), com ou sem ponto e vírgula, inclusive na mesma linha de outro comando. `BEGIN` e `END` de bloco PL/pgSQL, dentro de `$$`, não contam. As 001 a 008 são de antes da ferramenta e mantêm o próprio `BEGIN`/`COMMIT`. A 009 teve os dois removidos antes da reconciliação, para a aplicação dela na produção ser atômica.
- Nenhum comentário com "up migration" ou "down migration": o node-pg-migrate cortaria o arquivo ali. A ferramenta recusa.
- Continua idempotente (`IF NOT EXISTS`, `CREATE OR REPLACE`, `DROP POLICY IF EXISTS`), como as anteriores.
- **Não editar migração que já rodou em algum banco.** A ferramenta registra pelo nome e não reaplica arquivo alterado. Correção é migração nova.
- Mantém `functions.sql` e `rls_policies.sql` em sincronia, como antes.

## Conexão

Cada alvo lê a URL de uma variável própria. A URL nunca vai para o repositório nem para o log.

| Alvo | Variável | Aceita |
|---|---|---|
| `teste` | `LAWFY_TEST_DB_URL` | só o projeto lawfy-test (`cwtwsbryigofqpfeixir`) |
| `producao` | `LAWFY_PROD_DB_URL` | só o projeto de produção (`tdhialsvmhsaqyfsopdi`); recusa rodar no CI antes de conectar, inclusive o `status`, e pede confirmação digitada para gravar |
| `local` | `LAWFY_LOCAL_DB_URL` | só `localhost`, para o Postgres descartável dos testes. Recusa, antes de ler ou gravar, o banco que tenha o papel `supabase_admin`: é sinal de um túnel até um Supabase |

- Use a string do **Session pooler** (porta 5432), em Project Settings → Database → Connection string → Session pooler:
  `postgresql://postgres.<ref>:<senha>@aws-0-<regiao>.pooler.supabase.com:5432/postgres`
  - A conexão direta (`db.<ref>.supabase.co`) só tem IPv6, que o GitHub Actions não tem.
  - O modo transação (6543) é recusado, porque não mantém a sessão.
- A URL não leva nenhum parâmetro de query, e a ferramenta recusa qualquer um. `?host=`, `?user=`, `?port=` e `?password=` redirecionariam a conexão para outro banco, e `?sslmode=` desligaria a verificação do certificado.
- As guardas valem sobre o alvo efetivo: a URL passa pelo parser do próprio `pg`, e a conexão sai só do host, da porta, do usuário, da senha e do banco conferidos, nunca da string. `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE` e `PGSSLMODE` do ambiente não mudam o banco de destino nem o TLS. O `pg` ainda lê outras variáveis do ambiente: `PGPASSWORD` entra se a URL não tiver senha, e, sem ela, o `~/.pgpass`; e `PGOPTIONS`, `PGAPPNAME` e `PGCONNECT_TIMEOUT` valem para a sessão. `PGOPTIONS` pode mudar parâmetros como o `search_path` das migrações, então rode sem ela definida. Nos remotos, a porta tem de ser 5432 e o banco, `postgres`.
- O TLS é configurado pela ferramenta, com verificação do certificado ligada. Se a verificação falhar com "self-signed certificate in certificate chain", baixe o certificado do projeto em Project Settings → Database → SSL Configuration e salve como `tools/migracoes/supabase-ca.crt`. Ele é público e pode ir para o git.
- Para a URL não ficar no histórico do shell, leia-a sem eco:
  ```sh
  read -rs LAWFY_PROD_DB_URL && export LAWFY_PROD_DB_URL
  ```

## Comandos

Instale uma vez, nesta pasta:

```sh
cd tools/migracoes
npm ci
```

| Comando | O que faz |
|---|---|
| `npm run status:teste` / `npm run status:producao` | lista aplicadas e pendentes; não grava |
| `npm run aplicar:teste` | aplica as pendentes no lawfy-test; é o que o CI roda |
| `npm run aplicar:producao` | aplica as pendentes na produção, depois da confirmação |
| `node migrar.mjs <alvo> marcar-ate <000_nome>` | reconciliação: registra como aplicadas, **sem executar**, as migrações até a indicada |

- `aplicar` nos remotos recusa o banco sem nenhum registro em `migracoes.aplicadas`, exista a tabela ou não. Sem a reconciliação, a ferramenta tentaria rodar tudo desde a 001 num banco que já tem o schema.
- `marcar-ate` grava todos os registros numa transação só: ou todos entram, ou nenhum. Só vale para o primeiro registro e recusa o banco que já tem alguma migração registrada.
- Em produção, `marcar-ate` pede "producao" e, depois, o nome da última migração digitado de novo. Marcar sem executar não tem volta pela ferramenta: uma `009` marcada por engano nunca criaria a tabela.

## CI

O job `integration` roda nesta ordem, antes do `test:int`:

1. as guardas offline (`npm test`);
2. todas as migrações do zero num Postgres descartável do próprio job (`npm run test:banco`);
3. as pendentes no lawfy-test (`npm run aplicar:teste`), com `LAWFY_TEST_DB_URL` do secret de mesmo nome.

O CI nunca aplica em produção. Cada segredo fica só no passo que o usa, e os `npm ci` não enxergam nenhum.

### Migração de PR no lawfy-test

O lawfy-test é um banco só, compartilhado por todos os PRs. Uma migração nova é aplicada e registrada nele no primeiro push do PR, antes do merge. Daí vêm dois cuidados.

- **Ajustar a migração depois do primeiro push não reaplica.** O registro é pelo nome, e o `test:int` passa a rodar contra o schema antigo. Teste a migração antes do primeiro push, no Postgres descartável: `LAWFY_LOCAL_DB_URL=... node migrar.mjs local aplicar`. Se ela já foi para o lawfy-test e precisa mudar, faça a limpeza abaixo e o CI a aplica de novo.
- **PR abandonado ou migração renomeada trava os CIs seguintes.** O sintoma, no passo `aplicar:teste`: `Not run migration 010_novo is preceding already run migration 010_antigo`. O lawfy-test tem registrada uma migração que não existe mais no repositório, e a verificação de ordem recusa aplicar qualquer outra.

**Limpeza manual**, no SQL editor do lawfy-test, nunca na produção:

1. Desfaça à mão o que a migração órfã criou (tabela, coluna, política, função), lendo o arquivo dela no PR antigo.
2. Apague o registro:
   ```sql
   DELETE FROM migracoes.aplicadas WHERE name = '010_antigo';
   ```
3. Confira: `SELECT name FROM migracoes.aplicadas ORDER BY id;` termina na última migração que está na `main`.
4. Rode o CI de novo.

## Produção

Produção só recebe migração por este comando, rodado à mão por quem tem a URL de produção no próprio ambiente:

```sh
cd tools/migracoes
read -rs LAWFY_PROD_DB_URL && export LAWFY_PROD_DB_URL
npm run status:producao      # confira o que está pendente
npm run aplicar:producao     # mostra as pendentes e pede "producao" para confirmar
unset LAWFY_PROD_DB_URL
```

## Reconciliação inicial

Uma vez por banco, antes do primeiro `aplicar`. Ela registra as migrações que já foram aplicadas à mão pelo SQL editor, sem executá-las de novo.

### 1. Conferir pelo catálogo o que cada banco tem

No SQL editor de cada projeto, só leitura:

```sql
SELECT
  to_regclass('public.clientes')             IS NOT NULL AS m001,
  to_regclass('public.processo_devedores')   IS NOT NULL AS m002,
  to_regprocedure('public.definir_devedores_do_processo(integer, integer[])') IS NOT NULL AS m003,
  to_regprocedure('public.criar_processo_com_devedores(integer, text, text, text, text, integer[])') IS NOT NULL AS m004,
  NOT has_function_privilege('authenticated', 'public.compartilhar_cliente(integer, uuid[])', 'EXECUTE') AS m005,
  to_regclass('public.intimacao')            IS NOT NULL AS m006,
  to_regclass('public.prazo')                IS NOT NULL AS m007,
  to_regclass('public.calendario_cobertura') IS NOT NULL AS m008,
  to_regclass('public.compromisso')          IS NOT NULL AS m009,
  to_regclass('migracoes.aplicadas')         IS NOT NULL AS controle;
```

Esperado:

| Banco | m001 a m008 | m009 | controle |
|---|---|---|---|
| lawfy-test | `true` | `true` | `false` |
| produção | `true` | `false` | `false` |

Se der diferente, pare: a reconciliação precisa refletir o que o banco tem de fato.

### 2. lawfy-test: marcar até a 009

Antes do primeiro CI com a ferramenta. Sem isso, o passo `aplicar:teste` do CI recusa e o job falha, sem tocar no banco.

```sh
cd tools/migracoes
npm ci
read -rs LAWFY_TEST_DB_URL && export LAWFY_TEST_DB_URL
npm run status:teste                                  # 9 pendentes, controle ainda não existe
node migrar.mjs teste marcar-ate 009_compromissos     # marca 001 a 009 sem executar
npm run status:teste                                  # 9 aplicadas, 0 pendentes
unset LAWFY_TEST_DB_URL
```

Depois, crie no GitHub o secret `LAWFY_TEST_DB_URL` (Settings → Secrets and variables → Actions) com a mesma URL do Session pooler do lawfy-test.

### 3. Produção: marcar até a 008

A 009 fica pendente e entra pelo `aplicar:producao` quando a agenda subir.

```sh
cd tools/migracoes
read -rs LAWFY_PROD_DB_URL && export LAWFY_PROD_DB_URL
npm run status:producao                                       # 9 pendentes, controle ainda não existe
node migrar.mjs producao marcar-ate 008_calendario_forense    # pede "producao" e o nome de novo; marca 001 a 008 sem executar
npm run status:producao                                       # 8 aplicadas, pendente: 009_compromissos
unset LAWFY_PROD_DB_URL
```

### 4. Conferir pelo catálogo

Nos dois projetos:

```sql
SELECT name, run_on FROM migracoes.aplicadas ORDER BY id;
SELECT has_schema_privilege('anon', 'migracoes', 'USAGE')          AS anon_usa_schema,
       has_schema_privilege('authenticated', 'migracoes', 'USAGE') AS authenticated_usa_schema;
```

O lawfy-test deve listar de 001 a 009, e a produção de 001 a 008. As duas colunas de privilégio devem dar `false`: o controle não fica acessível pela API.

## Testes

```sh
npm test                 # guardas e CLI, offline
docker run --rm -d --name lawfy-migracoes -e POSTGRES_PASSWORD=teste -p 55432:5432 postgres:15-alpine
LAWFY_LOCAL_DB_URL=postgresql://postgres:teste@127.0.0.1:55432/postgres npm run test:banco
docker rm -f lawfy-migracoes
```

`test:banco` apaga os schemas `public`, `migracoes` e `auth` a cada teste. Por isso só aceita `localhost` e, antes de apagar, recusa o banco que tenha o papel `supabase_admin`, sinal de um túnel até um Supabase. A recusa e os `DROP` vão no mesmo comando: se ela falhar, nada é apagado.
