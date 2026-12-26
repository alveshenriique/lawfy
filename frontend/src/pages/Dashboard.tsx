import { AlertCircle, Scale, TrendingUp, Users } from 'lucide-react';
import { Layout } from '../components/layout/Layout';
import { PainelDaAgenda } from '../components/ui/AgendaNoDashboard';
import { PainelDeCargaDePrazos } from '../components/ui/CargaDePrazos';
import { PainelDeRecebidos } from '../components/ui/HistoricoNoDashboard';
import { CardDeEstatistica } from '../components/ui/CardDeEstatistica';
import { PainelDePrazosEmBreve, StatDePrazos } from '../components/ui/PrazosNoDashboard';
import { PainelDeRecebiveis } from '../components/ui/RecebiveisNoDashboard';
import { useAuth } from '../hooks/useAuth';
import { useClientes } from '../hooks/useClientes';
import { useCompromissos } from '../hooks/useCompromissos';
import { useDashboard } from '../hooks/useDashboard';
import { useFinanceiro } from '../hooks/useFinanceiro';
import { usePrazos } from '../hooks/usePrazos';
import { prazosEmBreve } from '../utils/agenda';
import { casasDoMes, itensDeHoje } from '../utils/agendaNoDashboard';
import { itensDaAgenda, mesDe, nomeDoMes, periodoDoMes, prazosCompletosAte } from '../utils/calendario';
import { cargaDePrazos } from '../utils/cargaDePrazos';
import {
  clientesNovosNoMes, dataPorExtenso, formatarCentavos, formatarCentavosNoCard, proximasParcelas, recebiveisPorFaixa, resumoDeHoje,
  resumoDosRecebiveis, saudacao,
} from '../utils/dashboard';
import { hojeEmSaoPaulo } from '../utils/formatters';
import { historicoDeRecebidos } from '../utils/historicoDeRecebidos';

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function Dashboard() {
  const { user } = useAuth();
  const hoje = hojeEmSaoPaulo();
  const primeiroNome = user?.nome?.trim().split(/\s+/)[0];

  // Cada fonte carrega e falha por conta própria: o card dela mostra o estado.
  const { resumo, loading: carregandoResumo, error: erroDoResumo } = useDashboard();
  const financeiro = useFinanceiro();
  const clientes = useClientes();
  // Os compromissos do mês de hoje: o mini-calendário marca o mês, e o resumo
  // e o painel do dia filtram os de hoje.
  const mes = mesDe(hoje);
  const periodoDoMesDeHoje = periodoDoMes(mes);
  const compromissos = useCompromissos(periodoDoMesDeHoje.inicio, periodoDoMesDeHoje.fim);

  // Prazos abertos da agenda (GET /prazos), com a urgência da agenda e o hoje
  // de São Paulo.
  const agenda = usePrazos('aberto');
  const estadoDosPrazos = {
    resumo: agenda.loading || agenda.error ? null : prazosEmBreve(agenda.prazos, hoje, agenda.temMais, agenda.fronteira),
    loading: agenda.loading,
    error: agenda.error,
  };
  const carga = agenda.loading || agenda.error ? null : cargaDePrazos(agenda.prazos, hoje, agenda.temMais, agenda.fronteira);

  const financeiroPronto = !financeiro.loading && !financeiro.error;
  const recebiveis = financeiroPronto ? resumoDosRecebiveis(financeiro.financeiros, hoje) : null;
  // O mesmo total do card, por vencimento, e as próximas parcelas.
  const faixas = financeiroPronto ? recebiveisPorFaixa(financeiro.financeiros, hoje) : null;
  const proximas = financeiroPronto ? proximasParcelas(financeiro.financeiros) : null;
  // O recebido, pelo mês de pagamento, nos seis meses até o de hoje.
  const historico = financeiroPronto ? historicoDeRecebidos(financeiro.financeiros, hoje) : null;
  const audienciasDeHoje = compromissos.loading || compromissos.error
    ? null
    : compromissos.compromissos.filter(c => c.data === hoje && c.tipo === 'audiencia').length;
  // O resumo do dia só aparece com as três fontes: sem uma, a contagem mentiria.
  const resumoDoDia = estadoDosPrazos.resumo && recebiveis && audienciasDeHoje !== null
    ? resumoDeHoje({ prazos: estadoDosPrazos.resumo.vencemHoje, audiencias: audienciasDeHoje, parcelas: recebiveis.parcelasDeHoje })
    : null;

  // Painel da agenda: prazos abertos e compromissos do mês, juntos como na
  // página Agenda, com um aviso só quando falham.
  const carregandoAgenda = agenda.loading || compromissos.loading;
  const erroDaAgenda = agenda.error && compromissos.error
    ? 'Não foi possível carregar os prazos nem os compromissos.'
    : agenda.error ?? compromissos.error;
  const itensDoMes = carregandoAgenda || erroDaAgenda ? null : itensDaAgenda(agenda.prazos, compromissos.compromissos, hoje);
  function repetirAgenda() {
    if (agenda.error) agenda.refresh();
    if (compromissos.error) compromissos.refresh();
  }

  return (
    <Layout>
      <header className="dashboard-header">
        <h2 className="page-title">
          {saudacao()}{primeiroNome ? `, ${primeiroNome}` : ''}
        </h2>
        <p className="page-subtitle">
          {dataPorExtenso(hoje)}{resumoDoDia && ` · ${resumoDoDia}.`}
        </p>
      </header>

      <section className="stats-grid" aria-label="Visão geral">
        <StatDePrazos {...estadoDosPrazos} />
        <CardDeEstatistica
          icone={<AlertCircle size={18} />}
          cor="red"
          rotulo="Parcelas vencendo"
          destino={{ para: '/financeiro?status=pendente', nome: 'Financeiro' }}
          loading={financeiro.loading}
          valor={recebiveis?.parcelasVencendo ?? null}
          sublinha="Próximos 30 dias"
          erro={financeiro.error}
        />
        <CardDeEstatistica
          icone={<TrendingUp size={18} />}
          cor="green"
          rotulo="Valor a receber"
          destino={{ para: '/financeiro?tipo=receita&status=pendente', nome: 'Financeiro, receitas pendentes' }}
          loading={financeiro.loading}
          valor={recebiveis ? formatarCentavosNoCard(recebiveis.aReceber) : null}
          sublinha={recebiveis && (
            <>
              {recebiveis.emAtraso > 0
                ? <strong className="stat-destaque">{formatarCentavos(recebiveis.emAtraso)}</strong>
                : formatarCentavos(0)}
              {' em atraso'}
            </>
          )}
          erro={financeiro.error}
        />
        <CardDeEstatistica
          icone={<Scale size={18} />}
          cor="blue"
          rotulo="Processos ativos"
          destino={{ para: '/processos?status=ativo', nome: 'Processos ativos' }}
          loading={carregandoResumo}
          valor={resumo?.processosAtivos ?? null}
          sublinha={`${resumo?.totalProcessos ?? 0} no total`}
          erro={erroDoResumo}
        />
        <CardDeEstatistica
          icone={<Users size={18} />}
          cor="blue"
          rotulo="Clientes"
          destino={{ para: '/clientes', nome: 'Clientes' }}
          loading={clientes.loading}
          valor={clientes.error ? null : clientes.clientes.length}
          sublinha={`${plural(clientesNovosNoMes(clientes.clientes, hoje), 'novo', 'novos')} em ${nomeDoMes(mes)}`}
          erro={clientes.error}
        />
      </section>

      <div className="dashboard-grade">
        <section className="dashboard-coluna dashboard-coluna-larga" aria-labelledby="titulo-prazos">
          <p className="dashboard-section-label" id="titulo-prazos">Prazos vencendo em breve</p>
          <PainelDePrazosEmBreve {...estadoDosPrazos} hoje={hoje} onTentarDeNovo={agenda.refresh} />
        </section>
        <section className="dashboard-coluna" aria-labelledby="titulo-carga">
          <p className="dashboard-section-label" id="titulo-carga">Carga de prazos</p>
          <PainelDeCargaDePrazos carga={carga} loading={agenda.loading} error={agenda.error} onTentarDeNovo={agenda.refresh} />
        </section>
      </div>

      {/* Duas colunas de altura natural: o dinheiro à esquerda, recebíveis e o
          histórico empilhados; a agenda à direita. Cada uma acaba no fim do
          conteúdo, e o rodapé fica desigual. */}
      <div className="dashboard-grade dashboard-grade-natural">
        <div className="dashboard-coluna dashboard-coluna-larga">
          <section aria-labelledby="titulo-recebiveis">
            <p className="dashboard-section-label" id="titulo-recebiveis">Recebíveis</p>
            <PainelDeRecebiveis
              faixas={faixas}
              proximas={proximas}
              hoje={hoje}
              loading={financeiro.loading}
              error={financeiro.error}
              onTentarDeNovo={financeiro.refresh}
            />
          </section>
          <section aria-labelledby="titulo-recebidos">
            <p className="dashboard-section-label" id="titulo-recebidos">Recebido nos últimos 6 meses</p>
            <PainelDeRecebidos
              historico={historico}
              loading={financeiro.loading}
              error={financeiro.error}
              onTentarDeNovo={financeiro.refresh}
            />
          </section>
        </div>
        <section className="dashboard-coluna" aria-labelledby="titulo-agenda">
          <p className="dashboard-section-label" id="titulo-agenda">Agenda</p>
          <PainelDaAgenda
            mes={mes}
            hoje={hoje}
            casas={itensDoMes && casasDoMes(mes, itensDoMes, hoje, agenda.temMais, agenda.fronteira)}
            deHoje={itensDoMes && itensDeHoje(itensDoMes, hoje)}
            mesCompleto={prazosCompletosAte(periodoDoMesDeHoje.fim, agenda.temMais, agenda.fronteira)}
            hojeCompleto={prazosCompletosAte(hoje, agenda.temMais, agenda.fronteira)}
            loading={carregandoAgenda}
            error={erroDaAgenda}
            onTentarDeNovo={repetirAgenda}
          />
        </section>
      </div>
    </Layout>
  );
}
