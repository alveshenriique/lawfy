# Seed de visualização

Popula o **lawfy-test** com dados fictícios de uma usuária de visualização, para rodar o front local e ver o dashboard, a agenda, os prazos, as intimações e o financeiro cheios.

> **Só o lawfy-test.** Não é migração, não vai para a produção e não entra no deploy. O script recusa qualquer outro banco, inclusive a produção, antes de ler ou gravar qualquer coisa.

## O que ele grava

Tudo sob **uma** usuária dedicada, `visualizacao@lawfy.test`, com o nome de demonstração **Helena Prado** (o `full_name` do Auth, que o app mostra na saudação e na barra do topo). O script a cria se faltar. Se já existir, realinha o nome e, só se a senha vier no ambiente, a senha.

| Tabela | Quantidade | Detalhe |
|---|---|---|
| Clientes | 8 | Com CPF ou CNPJ. Cadastrados ao longo de dez meses, dois no mês de hoje, para o card de novos no mês. |
| Processos | 12 | Judiciais e extrajudiciais, com e sem número, ativos, arquivados e encerrados, alguns com partes contrárias. |
| Intimações | 15 | Nos últimos 34 dias, algumas ligadas a processo. Ficam numa OAB monitorada inativa. |
| Prazos | 25 | Vencidos em aberto, hoje, esta semana, depois, cumpridos e perdidos. |
| Compromissos | 30 | De 14 dias atrás a 27 dias à frente, com vários tipos e horários. Alguns ligados a processo ou cliente. |
| Financeiro | 4 receitas, 17 parcelas | Pagas em cada um dos últimos 6 meses, com total que sobe, para o histórico; uma paga em atraso; quatro em aberto, uma em cada faixa dos recebíveis (em atraso, até 30 dias, 31 a 90 e depois de 90), somando R$ 7.400,00 a receber. Uma receita toda paga. |

As datas são calculadas a partir de **hoje em São Paulo**, nunca fixas. Para a tela continuar cheia com o passar dos dias, rode de novo.

## Isolamento

- **Guarda:** a `LAWFY_TEST_SUPABASE_URL` passa pelo parser de URL do Node e, depois dele, tem de ser `https://cwtwsbryigofqpfeixir.supabase.co`.
  - Recusa: outro host, `http`, outra porta, credencial, e caminho ou query que sobrem depois da normalização. A recusa vem antes de criar o cliente.
  - Aceita as formas que o parser normaliza para essa mesma URL: `:443`, `/?`, `#`, `/rest/..`, `https:` sem as barras e espaço nas pontas.
  - A produção (`tdhialsvmhsaqyfsopdi`) é recusada em qualquer forma, com mensagem própria.
  - O cliente é criado com a URL montada pela guarda, não com a string do ambiente: o que passa pela guarda nunca muda o destino.
- **Rerodável sem duplicar:** a cada execução, o script apaga **só** os dados da usuária de visualização e grava tudo de novo. Ele apaga tabela por tabela, sempre pelo `user_id` dela, e nunca faz um delete global. As tabelas são só as que o seed grava: `compromisso`, `parcelas`, `financeiro`, `oab_monitorada`, `processos`, `devedores` e `clientes`. Intimações, prazos e vínculos com partes contrárias saem em cascata com a OAB e os processos dela.
- **Fora do caminho dos testes de integração:** eles usam as usuárias `teste-a` e `teste-b` no mesmo lawfy-test, e o RLS separa os dados das três.
  - A OAB do seed é **inativa**. O job de sincronização, inclusive o que os testes rodam, só percorre as ativas. A listagem de intimações não filtra por OAB ativa, então elas aparecem no app. **Não ative essa OAB:** o número 100200/MG é fictício, mas pode ser o de uma advogada real, e o job puxaria do DJEN as intimações dela.
  - `cpf_cnpj` e `numero_processo` são únicos na tabela inteira. Os documentos e números do seed são fictícios, com dígitos válidos, e não aparecem no repositório. Nenhum número usa a origem `0024` dos testes.

## Como rodar

Instale uma vez, nesta pasta:

```sh
cd tools/seed
npm ci
```

Defina as variáveis. Leia a chave e a senha sem eco, para não ficarem no histórico do shell:

```sh
export LAWFY_TEST_SUPABASE_URL=https://cwtwsbryigofqpfeixir.supabase.co
read -rs LAWFY_TEST_SUPABASE_KEY && export LAWFY_TEST_SUPABASE_KEY   # a service_role do lawfy-test
read -rs LAWFY_TEST_SEED_SENHA && export LAWFY_TEST_SEED_SENHA       # opcional: a senha da usuária, 8 caracteres ou mais
npm run semear
```

A senha só é obrigatória na primeira vez, para criar a usuária. Depois, sem `LAWFY_TEST_SEED_SENHA`, a senha dela fica como está; com ela, é trocada.

Para obter a chave, abra o projeto lawfy-test no Supabase, vá em Project Settings → API Keys e copie a chave secreta (service_role).

No fim, o script imprime o nome, o email e, se veio no ambiente, a senha da usuária de visualização. Use o email e a senha para logar no front local apontado para o lawfy-test. O nome só aparece no app depois de um novo login.

Se o script parar no meio, por exemplo por queda de rede, rode de novo: ele apaga o que já tinha gravado e recomeça.

## Cuidados

- **Rerodar apaga o que a usuária de visualização criou à mão.** Clientes, processos, partes contrárias, compromissos e OABs criados por ela no front somem na próxima execução, junto com o que cai em cascata com eles:
  - os compartilhamentos dos clientes dela;
  - os processos que outra usuária criou nesses clientes compartilhados;
  - o financeiro e as parcelas dela, com ou sem processo.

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
- o financeiro: uma parcela aberta em cada faixa dos recebíveis, pagas nos 6 meses do histórico e nunca depois de hoje, a paga em atraso, e o total de cada receita igual à soma das parcelas, com hoje em começo e fim de mês, na virada do ano e em fevereiro;
- a senha opcional: sem ela, a senha da usuária existente não muda;
- o isolamento: cada delete filtrado só pelo `user_id` da usuária, e cada linha gravada sob ela.

## Limites

- As datas dos prazos vêm da âncora, em dias corridos, e não do cálculo do app (publicação, dias úteis e feriados). O selo fica "preliminar". Editar os dias de um prazo pelo app recalcula as datas.
- Os valores do financeiro são fixos no código, e só as datas andam com o hoje. Rodado nos primeiros dias do mês, o pagamento do mês corrente fica no dia de hoje.
