# Seed de visualização

Popula o **lawfy-test** com dados fictícios de uma usuária de visualização, para rodar o front local e ver a agenda, os prazos e as intimações cheios.

> **Só o lawfy-test.** Não é migração, não vai para a produção e não entra no deploy. O script recusa qualquer outro banco, inclusive a produção, antes de ler ou gravar qualquer coisa.

## O que ele grava

Tudo sob **uma** usuária dedicada, `visualizacao@lawfy.test`. O script a cria se faltar, ou realinha a senha dela se já existir.

| Tabela | Quantidade | Detalhe |
|---|---|---|
| Clientes | 8 | Com CPF ou CNPJ. |
| Processos | 12 | Judiciais e extrajudiciais, com e sem número, ativos, arquivados e encerrados, alguns com partes contrárias. |
| Intimações | 15 | Nos últimos 34 dias, algumas ligadas a processo. Ficam numa OAB monitorada inativa. |
| Prazos | 25 | Vencidos em aberto, hoje, esta semana, depois, cumpridos e perdidos. |
| Compromissos | 30 | De 14 dias atrás a 27 dias à frente, com vários tipos e horários. Alguns ligados a processo ou cliente. |

As datas são calculadas a partir de **hoje em São Paulo**, nunca fixas. Para a tela continuar cheia com o passar dos dias, rode de novo.

## Isolamento

- **Guarda:** a `LAWFY_TEST_SUPABASE_URL` passa pelo parser de URL do Node e, depois dele, tem de ser `https://cwtwsbryigofqpfeixir.supabase.co`.
  - Recusa: outro host, `http`, outra porta, credencial, e caminho ou query que sobrem depois da normalização. A recusa vem antes de criar o cliente.
  - Aceita as formas que o parser normaliza para essa mesma URL: `:443`, `/?`, `#`, `/rest/..`, `https:` sem as barras e espaço nas pontas.
  - A produção (`tdhialsvmhsaqyfsopdi`) é recusada em qualquer forma, com mensagem própria.
  - O cliente é criado com a URL montada pela guarda, não com a string do ambiente: o que passa pela guarda nunca muda o destino.
- **Rerodável sem duplicar:** a cada execução, o script apaga **só** os dados da usuária de visualização e grava tudo de novo. Ele apaga tabela por tabela, sempre pelo `user_id` dela, e nunca faz um delete global. As tabelas são só as que o seed grava: `compromisso`, `oab_monitorada`, `processos`, `devedores` e `clientes`. Intimações, prazos e vínculos com partes contrárias saem em cascata com a OAB e os processos dela.
- **Fora do caminho dos testes de integração:** eles usam as usuárias `teste-a` e `teste-b` no mesmo lawfy-test, e o RLS separa os dados das três.
  - A OAB do seed é **inativa**. O job de sincronização, inclusive o que os testes rodam, só percorre as ativas. A listagem de intimações não filtra por OAB ativa, então elas aparecem no app. **Não ative essa OAB:** o número 100200/MG é fictício, mas pode ser o de uma advogada real, e o job puxaria do DJEN as intimações dela.
  - `cpf_cnpj` e `numero_processo` são únicos na tabela inteira. Os documentos e números do seed são fictícios, com dígitos válidos, e não aparecem no repositório. Nenhum número usa a origem `0024` dos testes.

## Como rodar

Instale uma vez, nesta pasta:

```sh
cd tools/seed
npm ci
```

Defina as três variáveis. Leia a chave e a senha sem eco, para não ficarem no histórico do shell:

```sh
export LAWFY_TEST_SUPABASE_URL=https://cwtwsbryigofqpfeixir.supabase.co
read -rs LAWFY_TEST_SUPABASE_KEY && export LAWFY_TEST_SUPABASE_KEY   # a service_role do lawfy-test
read -rs LAWFY_TEST_SEED_SENHA && export LAWFY_TEST_SEED_SENHA       # a senha da usuária, 8 caracteres ou mais
npm run semear
```

Para obter a chave, abra o projeto lawfy-test no Supabase, vá em Project Settings → API Keys e copie a chave secreta (service_role).

No fim, o script imprime o email e a senha da usuária de visualização. Use os dois para logar no front local apontado para o lawfy-test.

Se o script parar no meio, por exemplo por queda de rede, rode de novo: ele apaga o que já tinha gravado e recomeça.

## Cuidados

- **Rerodar apaga o que a usuária de visualização criou à mão.** Clientes, processos, partes contrárias, compromissos e OABs criados por ela no front somem na próxima execução, junto com o que cai em cascata com eles:
  - os compartilhamentos dos clientes dela;
  - os processos que outra usuária criou nesses clientes compartilhados;
  - o financeiro e as parcelas dos processos dela.

  Um processo que ela criou num cliente que outra dona compartilhou com ela também sai, porque tem o `user_id` dela.
- **Se a usuária de visualização for apagada e recriada, o seed trava.** O `user_id` das tabelas não tem chave estrangeira para a usuária, então os dados antigos ficam no banco com o id antigo.
  - O seed cria a usuária nova com outro id, a limpeza pelo id novo não acha nada, e o primeiro cliente bate no `cpf_cnpj` único e aborta. Nada é gravado fora do lugar.
  - A saída é uma faxina manual no lawfy-test, pelo `user_id` antigo, nas mesmas tabelas e na mesma ordem da limpeza. Depois, rode o seed de novo.

## Testes

Os testes rodam offline: um cliente falso grava cada operação, e a rede fica cortada.

```sh
npm test
```

Eles cobrem:
- a guarda: a produção, outros refs, URLs desviadas, e a recusa antes de criar o cliente;
- a aritmética de datas e o "hoje" de São Paulo;
- a cobertura das faixas de prazo e as constraints das tabelas;
- o isolamento: cada delete filtrado só pelo `user_id` da usuária, e cada linha gravada sob ela.

## Limites

- As datas dos prazos vêm da âncora, em dias corridos, e não do cálculo do app (publicação, dias úteis e feriados). O selo fica "preliminar". Editar os dias de um prazo pelo app recalcula as datas.
- O seed não grava financeiro nem parcelas.
