# Lawfy

SaaS de gestão para escritórios de advocacia, em produção. Backend Node + Express + TypeScript no Railway, frontend React 19 + TypeScript + Vite + Tailwind no Vercel, banco Supabase com Postgres, Auth e RLS. Produção e teste são projetos Supabase separados.

## Comandos (backend)
- `npm run dev`: sobe a API local.
- `npm test`: testes de unidade, offline.
- `npm run test:int`: testes de integração contra o banco de teste.
- `npm run typecheck:test`: checa os tipos dos testes.
- `npm run build`: compila.
Antes de declarar uma tarefa pronta: test, test:int, typecheck:test e build verdes.

## Princípio
A solução mais simples e eficiente que resolve, na régua de meio termo do mercado. Sem over-engineering e sem under-engineering. Complexidade só quando o problema exige. Simples no desenho, rigoroso na execução. Qualidade de código é consequência, não objetivo.

## Arquitetura
- Controller fino: busca o estado, chama o domínio, grava. Regra de negócio não mora no controller.
- Lógica de negócio em funções puras, sem banco e sem framework.
- Dinheiro em centavos inteiros. Converte reais para centavos ao ler e de volta ao gravar, na borda do banco. Nunca ponto flutuante no meio. Resíduo de rateio vai para a primeira parcela.
- Datas como texto no formato ano-mês-dia, com aritmética própria e ajuste ao último dia do mês. Nunca o objeto Date para cálculo, por causa de transbordo e fuso. O "hoje" é calculado no fuso de São Paulo.
- Validação de entrada com Zod nas rotas. Entrada inválida vira erro tipado que o controller transforma em 400, antes de qualquer escrita.
- Acesso a dado de usuário usa o cliente Supabase criado com o JWT dele, para o RLS aplicar. O service_role tem BYPASSRLS, então nunca é usado para afirmar o que uma usuária vê ou deixa de ver, isso daria falso positivo. Ele serve para preparar dados, limpar e conferir o estado real do banco, nunca para a asserção do comportamento de RLS em si.

## Testes
Modelo Testing Trophy, integração de alto valor acima de cobertura de linha. O teste decide o done.
- Unidade: funções puras, offline, borda exaustiva, arredondamento ao centavo, virada de mês e de ano, negativos, entrada malformada.
- Integração: Postgres real, nunca mock, autenticando como usuária real via JWT. Guarda aborta se a URL não for o host do banco de teste. Dados marcados e faxina idempotente no setup. Rodam em série, fora do npm test.

## Migrações
Idempotentes e em transação. CREATE OR REPLACE, IF EXISTS, IF NOT EXISTS. Valida num Postgres descartável, aplica no banco de teste e roda a integração, só depois em produção pelo SQL editor, e confirma pelo catálogo com query de leitura. Mantém functions.sql e rls_policies.sql em sincronia.
Estado em produção: a 005 está aplicada em produção, à mão, confirmada por catálogo em 2026-12-21. Sem runner de migration, registre aqui o que já foi aplicado, para não levantar essa dúvida a cada sessão.

## Git
Branch a partir da main. Commits convencionais com descrição em português, sem Co-Authored-By. A main é protegida: entra por PR com os dois jobs de CI verdes. Não commita nem dá push sem o Henrique pedir.

## Como trabalhar neste repo
- Uma tarefa por vez. Mostra o diff e explica em uma ou duas linhas o que mudou e por quê.
- Reconhece antes de agir: lê o código atual da área antes de mudar. Não reconstrói conteúdo de arquivo a partir de saída truncada.
- Roda os checks e mostra o resultado antes de declarar pronto.

## Critérios de revisão
O revisor de um diff confere, nesta ordem, e aponta o trecho e o porquê em qualquer falha:
1. Faz o que foi pedido, nada a mais nem a menos.
2. Segue a arquitetura acima: controller fino, domínio puro, centavos, datas texto, RLS pelo cliente do usuário.
3. Tem teste cobrindo o comportamento novo e os checks passam.
4. Simples pela régua de meio termo, sem over nem under-engineering.
5. Sem regressão de segurança: dado de usuário só pelo cliente com JWT, nunca por cliente que ignora o RLS, guarda intacta, nenhuma credencial exposta.
6. Nomes e estilo coerentes com o resto do projeto.
