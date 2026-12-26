import { AlertCircle, Scale, TrendingUp, Users } from 'lucide-react';
import { Layout } from '../components/layout/Layout';
import { PainelDeCargaDePrazos } from '../components/ui/CargaDePrazos';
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
import { mesDe, nomeDoMes } from '../utils/calendario';
import { cargaDePrazos } from '../utils/cargaDePrazos';
import {
  clientesNovosNoMes, dataPorExtenso, formatarCentavos, formatarCentavosNoCard, proximasParcelas, recebiveisPorFaixa, resumoDeHoje,
  resumoDosRecebiveis, saudacao,
} from '../utils/dashboard';
import { hojeEmSaoPaulo } from '../utils/formatters';

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function Dashboard() {
  const { user } = useAuth();
  const hoje = hojeEmSaoPaulo();
  const primeiroNome = user?.nome?.trim().split(/\s+/)[0];

  // Cada fonte carrega e falha por conta própria: o card dela mostra o estado.
  const { resumo, loading: carregandoResumo, error: erroDoResumo } = useDashboard();
  const financeiro = useFinanceiro();
  const clientes = useClientes();
  const compromissosDeHoje = useCompromissos(hoje, hoje);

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
  const audienciasDeHoje = compromissosDeHoje.loading || compromissosDeHoje.error
    ? null
    : compromissosDeHoje.compromissos.filter(c => c.tipo === 'audiencia').length;
  // O resumo do dia só aparece com as três fontes: sem uma, a contagem mentiria.
  const resumoDoDia = estadoDosPrazos.resumo && recebiveis && audienciasDeHoje !== null
    ? resumoDeHoje({ prazos: estadoDosPrazos.resumo.vencemHoje, audiencias: audienciasDeHoje, parcelas: recebiveis.parcelasDeHoje })
    : null;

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
          sublinha={`${plural(clientesNovosNoMes(clientes.clientes, hoje), 'novo', 'novos')} em ${nomeDoMes(mesDe(hoje))}`}
          erro={clientes.error}
        />
      </section>

      <div className="dashboard-grade">
        <div className="dashboard-coluna dashboard-coluna-larga">
          <p className="dashboard-section-label">Prazos vencendo em breve</p>
          <PainelDePrazosEmBreve {...estadoDosPrazos} hoje={hoje} onTentarDeNovo={agenda.refresh} />
        </div>
        <div className="dashboard-coluna">
          <p className="dashboard-section-label">Carga de prazos</p>
          <PainelDeCargaDePrazos carga={carga} loading={agenda.loading} error={agenda.error} onTentarDeNovo={agenda.refresh} />
        </div>
      </div>

      <div className="dashboard-grade">
        <div className="dashboard-coluna dashboard-coluna-larga">
          <p className="dashboard-section-label">Recebíveis</p>
          <PainelDeRecebiveis
            faixas={faixas}
            proximas={proximas}
            hoje={hoje}
            loading={financeiro.loading}
            error={financeiro.error}
            onTentarDeNovo={financeiro.refresh}
          />
        </div>
      </div>
    </Layout>
  );
}
