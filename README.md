<p align="center">
  <img src="frontend/public/logo.svg" alt="Lawfy" height="80">
</p>

<h1 align="center">Lawfy - Sistema de Gestão Jurídica</h1>

<p>
  <strong>Acesse o projeto em produção:</strong> <a href="https://www.lawfy.app.br">www.lawfy.app.br</a>
</p>

<p>
  <a href="https://github.com/alveshenriique/lawfy/actions/workflows/ci.yml"><img src="https://github.com/alveshenriique/lawfy/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

<p align="center"><img src="docs/demo.gif" alt="Demonstração do Lawfy" width="900"></p>

Plataforma SaaS desenvolvida para escritórios de advocacia. Centraliza o controle de clientes, processos judiciais e financeiro em uma interface moderna, segura e responsiva.

---

## Visão Geral

O Lawfy resolve um problema recorrente em escritórios de advocacia: a gestão fragmentada de informações entre planilhas, cadernos e sistemas desconexos. A plataforma unifica em um único ambiente o acompanhamento de clientes, o ciclo de vida dos processos e o controle financeiro completo — com dados isolados por usuário e acesso exclusivo via autenticação.

---

## Funcionalidades

- **Acesso restrito** — Login com e-mail e senha e sessão via JWT emitido pelo Supabase Auth. Não há cadastro aberto: as contas do escritório são criadas pela administração
- **Gestão de clientes** — Cadastro completo com máscaras de CPF/CNPJ e telefone, autopreenchimento do endereço a partir do CEP, busca textual e ordenação
- **Gestão de processos** — Número CNJ com máscara, tipo judicial ou extrajudicial detectado automaticamente, partes, status e vínculo ao cliente, com busca e filtro por status
- **Controle financeiro** — Lançamentos de receitas e despesas com parcelamento automático, quitação e estorno individual de parcelas e filtros por tipo, status e período
- **Edição de parcelas com reequilíbrio** — Ao alterar o valor de uma parcela, o saldo restante do contrato é redistribuído automaticamente entre as parcelas em aberto
- **Cascata de datas das parcelas** — Ao editar o vencimento de uma parcela, é possível recalcular as parcelas seguintes em aberto, uma por mês a partir da editada, sem tocar nas já pagas
- **Modo relatório por período** — Ao informar um período no Financeiro, a listagem passa a exibir as parcelas individuais do intervalo, combinável com o filtro de status
- **Compartilhamento de clientes** — A responsável por um cliente pode compartilhá-lo com as demais advogadas do escritório, que passam a acessar seus processos e financeiro
- **Exportação de dados** — Exportação de clientes, processos e financeiro em CSV e PDF com respeito aos filtros e ordenação ativos
- **Ordenação de tabelas** — Ordenação por múltiplas colunas em todas as listagens, refletida nas exportações
- **Caixa de intimações** — Comunicações do DJEN das OABs monitoradas, buscadas por um job do backend e ligadas ao processo do Lawfy quando o número bate, com filtros por tribunal, período e prazo
- **Agenda de prazos** — Prazos abertos a partir da intimação em dias úteis ou corridos, com vencimento calculado pelo calendário forense do tribunal, os abertos agrupados por urgência e a marcação de cumprido ou perdido
- **Agenda** — Calendário do mês e lista dos próximos 30 dias com os prazos abertos, os compromissos e os feriados, e cadastro de compromissos por tipo (audiência, reunião, perícia, sustentação oral), com horário, local e vínculo a processo ou cliente
- **Dashboard** — Estatísticas clicáveis que levam às listas, prazos vencendo e carga de prazos por semana, recebíveis por faixa de vencimento com as próximas parcelas, que abrem o lançamento no Financeiro, mini-calendário do mês com os itens de hoje e o recebido nos últimos 6 meses
- **Interface responsiva** — Layout adaptado para dispositivos móveis com navegação inferior dedicada
- **Perfil do usuário** — Atualização de nome e troca de senha com confirmação da senha atual

---

## Stack Tecnológica

### Frontend
| Tecnologia | Uso |
|---|---|
| React 19 + TypeScript | Interface de usuário com tipagem estática |
| Vite 8 | Build tool e dev server |
| Tailwind CSS 4 | Estilização utilitária com design system customizado |
| React Router 7 | Roteamento client-side com filtros via URL params |
| React Hook Form + Zod | Formulários com validação declarativa |
| react-imask | Máscaras de CPF/CNPJ, telefone, CEP e número de processo |
| jsPDF + jspdf-autotable | Geração dos relatórios em PDF |
| Axios | Cliente HTTP com interceptors para auth e erros globais |
| react-hot-toast | Notificações de sucesso e erro |
| lucide-react | Ícones |

### Backend
| Tecnologia | Uso |
|---|---|
| Node.js + Express + TypeScript | API REST |
| Supabase JS SDK | Autenticação e acesso ao banco com suporte a RLS |
| Zod | Validação de entrada nas rotas que recebem dados |

### Infraestrutura
| Serviço | Uso |
|---|---|
| Supabase | Banco PostgreSQL gerenciado, Auth e Row Level Security |
| Vercel | Hospedagem do frontend e cabeçalhos de segurança HTTP |
| Railway | Hospedagem do backend |

---

## Arquitetura

No frontend, cada recurso segue a sequência service → hook → página. No backend, cada rota passa por autenticação e validação até um controller que acessa o Supabase com o token da própria usuária, de modo que o isolamento dos dados é garantido pelo RLS do PostgreSQL.

```
lawfy/
├── .github/
│   └── workflows/        # Integração contínua (GitHub Actions)
├── backend/
│   ├── scripts/          # Seed de demonstração (só o exemplo é versionado)
│   ├── src/
│   │   ├── @types/       # Extensão dos tipos do Express
│   │   ├── config/       # Clientes Supabase (admin e por usuária)
│   │   ├── controllers/  # Orquestração por recurso
│   │   ├── errors/       # Erro de aplicação com status HTTP
│   │   ├── jobs/         # Sincronização das intimações do DJEN
│   │   ├── middlewares/  # Autenticação JWT, validação Zod e erros centralizados
│   │   ├── routes/       # Definição dos endpoints
│   │   ├── schemas/      # Contratos de entrada com Zod
│   │   ├── services/     # Cliente do DJEN e cálculo de prazo com o calendário do banco
│   │   └── utils/        # Funções puras do domínio financeiro, de prazos e de intimações
│   └── test/             # Testes de integração contra o banco de teste
│
├── database/             # Migrations, políticas de RLS e funções do PostgreSQL
│
├── docs/                 # GIF de demonstração do README
│
├── tools/
│   ├── demo-gif/         # Gravação do GIF de demonstração
│   ├── migracoes/        # Aplicação das migrations em cada banco
│   └── seed/             # Seed da conta de visualização no banco de teste
│
└── frontend/
    ├── public/           # Logo, favicon e ícones
    ├── vercel.json       # Rewrite da SPA e cabeçalhos de segurança
    └── src/
        ├── assets/       # Imagens e recursos estáticos
        ├── components/   # Componentes reutilizáveis (UI, layout e autenticação)
        ├── contexts/     # Contexto de autenticação
        ├── hooks/        # Custom hooks com estado e chamadas à API por recurso
        ├── lib/          # Schemas de validação dos formulários
        ├── pages/        # Páginas da aplicação
        ├── services/     # Camada de abstração das chamadas HTTP
        ├── styles/       # Design system em Tailwind
        ├── types/        # Interfaces e tipos TypeScript
        └── utils/        # Exportação CSV/PDF e formatadores
```

---

## Segurança

- Todas as rotas de dados da API exigem JWT válido no header `Authorization: Bearer`; apenas login e health check são públicos
- O token é validado no Supabase a cada requisição — sem estado local no servidor
- **Row Level Security (RLS)** habilitado em todas as tabelas: cada usuário acessa apenas os próprios clientes e os compartilhados com ele, e processos, lançamentos e parcelas herdam esse acesso em cascata
- A verificação da senha atual na troca de senha usa uma instância Supabase descartável, sem sessão persistida, para que nenhuma autenticação vaze entre requisições de usuárias diferentes
- Erros são tratados de forma centralizada sem expor stack traces ao cliente
- Validação de entrada com Zod nas rotas que recebem dados
- CORS restrito aos domínios do frontend via variável de ambiente
- **Cabeçalhos de segurança HTTP** no frontend: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` e `Permissions-Policy` bloqueando câmera, microfone e geolocalização
- **Cabeçalhos de segurança na API**: `X-Frame-Options` e `X-Content-Type-Options` em todas as respostas, e remoção do cabeçalho `X-Powered-By`, que expunha o framework do servidor
- **Content Security Policy** publicada em modo Report-Only, restringindo scripts, estilos e conexões às origens do próprio app, da API e do ViaCEP, e bloqueando frames, para validação antes da ativação em modo bloqueante

---

## Qualidade e Testes

A estratégia segue o modelo Testing Trophy: prioriza testes de integração de alto valor em vez de cobertura de linha. O foco é blindar as duas superfícies onde um erro causa dano real, o isolamento de dados entre escritórios e a aritmética financeira. Mais de 1.700 casos automatizados, somando backend e frontend.

- **Testes de unidade** — A lógica financeira, do rateio de parcelas à conversão de valores e ao cálculo de vencimentos, vive em funções puras, cobertas por testes exaustivos de borda: arredondamento ao centavo, viradas de mês e de ano e entradas inválidas. Rodam offline, sem banco, em menos de um segundo.
- **Testes de integração contra PostgreSQL real** — As políticas de Row Level Security são testadas contra o banco de verdade, nunca com mocks, autenticando como usuárias reais via JWT. Os testes provam que uma usuária não acessa, edita nem exclui dados de outra, que o compartilhamento propaga o acesso corretamente e que ninguém consegue elevar o próprio acesso.
- **Integração contínua** — Um workflow no GitHub Actions roda as duas suítes a cada push e pull request, e a branch de produção exige os dois jobs verdes para aceitar merge.

---

## Decisões de Design

**Filtros via URL params** — Os filtros das páginas de listagem são persistidos na URL, o que permite que os cards clicáveis do dashboard naveguem diretamente para listas pré-filtradas sem estado compartilhado entre componentes.

**Exportação contextual** — Os botões de exportação CSV e PDF ficam nas próprias páginas de listagem, ao lado dos filtros ativos. Isso garante que o usuário exporte exatamente o que está visualizando — com filtros e ordenação já aplicados — sem precisar reconfigurar nada em uma tela separada.

**Ordenação client-side** — A ordenação das tabelas é feita via `useMemo` no frontend, sem round-trips ao banco. Dado o volume de dados típico de um escritório de advocacia, essa abordagem é suficiente e mantém a UI instantânea. A ordenação ativa é respeitada pelas exportações.

**Instâncias Supabase isoladas por requisição** — Um cliente administrativo centralizado cuida da autenticação, enquanto cada requisição autenticada cria sua própria instância com o token do usuário para operações no banco. Isso garante que o RLS seja aplicado corretamente para qualquer número de usuários, tornando a arquitetura naturalmente multi-tenant.

**Compartilhamento gerenciado pelo backend com a chave de serviço** — A tabela de permissões entre advogadas tem RLS habilitado e é consultada pelas políticas das demais tabelas para propagar o acesso compartilhado. As operações de compartilhar e remover acesso, porém, são executadas pelo backend com a chave de serviço do Supabase, que ignora o RLS. Por isso o backend valida, antes de cada operação, que a usuária é a responsável pelo cliente. Compartilhar substitui a lista de acessos numa única função transacional, evitando estados intermediários inconsistentes.

**Edição de parcelas cirúrgica por padrão** — Editar uma parcela altera apenas aquela parcela. A redistribuição de saldo acontece somente quando o valor muda, e a cascata de datas só é aplicada quando solicitada explicitamente. Parcelas pagas preservam valor e vencimento, aceitando apenas ajuste da data de pagamento.

**Skeleton loaders ao invés de spinners** — Reduz a percepção de latência ao preservar a estrutura visual da página durante o carregamento.

---

## Status do Projeto

Em desenvolvimento ativo. O sistema está sendo utilizado em ambiente de produção por um escritório de advocacia.

---

## Licença

Software proprietário. Copyright © 2026 Henrique Alves Campos. Todos os direitos reservados a Henrique Alves Campos.

O código está disponível publicamente apenas para consulta; não é concedida nenhuma permissão de uso, cópia, modificação ou distribuição. Consulte o arquivo [LICENSE](LICENSE).
