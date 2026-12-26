import { useState, useMemo, useEffect, useRef, Fragment } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Wallet, FileDown, ArrowUpDown, ArrowUp, ArrowDown, CalendarRange } from 'lucide-react';
import { exportarFinanceiroCSV, exportarFinanceiroPDF } from '../utils/exportar';
import { Layout } from '../components/layout/Layout';
import { Modal } from '../components/ui/Modal';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { FinanceiroForm } from '../components/ui/FinanceiroForm';
import { ParcelaForm } from '../components/ui/ParcelaForm';
import { TableSkeleton } from '../components/ui/TableSkeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { useFinanceiro } from '../hooks/useFinanceiro';
import { useProcessos } from '../hooks/useProcessos';
import type { Financeiro, Parcela } from '../types/financeiro';
import type { FinanceiroFormData } from '../lib/validations/financeiro';
import type { ParcelaFormData } from '../lib/validations/parcela';
import { lancamentoDaBusca } from '../utils/financeiro';

type ParcelaRelatorio = Parcela & { _financeiro: Financeiro };

export function Financeiro() {
  const { financeiros, loading, saving, error, createFinanceiro, updateFinanceiro, deleteFinanceiro, quitarParcela, editarParcela } = useFinanceiro();
  const { processos } = useProcessos();

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [financeiroToEdit, setFinanceiroToEdit] = useState<Financeiro | null>(null);
  const [financeiroToDelete, setFinanceiroToDelete] = useState<Financeiro | null>(null);
  const [parcelaToEdit, setParcelaToEdit] = useState<Parcela | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  function toggleExpanded(id: number) {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  const [searchParams, setSearchParams] = useSearchParams();

  // Vindo do dashboard (?lancamento=id): quando a lista chega, o lançamento abre
  // com as parcelas, fica destacado e recebe o foco. Id malformado ou fora da
  // lista é ignorado. Lido uma vez: o parâmetro sai do endereço, sem entrada
  // nova no histórico, como o ?intimacao= da caixa.
  const [lancamentoPedido, setLancamentoPedido] = useState(() => lancamentoDaBusca(searchParams.get('lancamento')));
  const [destacado, setDestacado] = useState<number | null>(null);
  if (lancamentoPedido !== null && !loading) {
    setLancamentoPedido(null);
    if (financeiros.some(f => f.id === lancamentoPedido)) {
      setDestacado(lancamentoPedido);
      setExpandedIds(prev => new Set(prev).add(lancamentoPedido));
    }
  }
  useEffect(() => {
    if (!searchParams.has('lancamento')) return;
    setSearchParams(atuais => {
      const nova = new URLSearchParams(atuais);
      nova.delete('lancamento');
      return nova;
    }, { replace: true });
  }, [searchParams, setSearchParams]);
  const linhaDestacadaRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    linhaDestacadaRef.current?.focus();
  }, [destacado]);
  const [search, setSearch] = useState('');
  const [filtroTipo, setFiltroTipo] = useState(searchParams.get('tipo') ?? '');
  const [filtroStatus, setFiltroStatus] = useState(searchParams.get('status') ?? '');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [sortField, setSortField] = useState<'cliente' | 'valor' | 'vencimento' | 'descricao' | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  function handleSort(field: 'cliente' | 'valor' | 'vencimento' | 'descricao') {
    if (sortField === field) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  }

  function sortIcon(field: 'cliente' | 'valor' | 'vencimento' | 'descricao') {
    if (sortField !== field) return <ArrowUpDown size={13} className="opacity-40 shrink-0" />;
    return sortDir === 'asc' ? <ArrowUp size={13} className="shrink-0" /> : <ArrowDown size={13} className="shrink-0" />;
  }

  const financeirosFiltrados = useMemo(() => {
    return financeiros.filter(item => {
      const matchSearch = !search.trim() ||
        item.descricao.toLowerCase().includes(search.toLowerCase()) ||
        (item.processos?.clientes?.nome ?? '').toLowerCase().includes(search.toLowerCase());

      const matchTipo = !filtroTipo || item.tipo === filtroTipo;
      const matchStatus = !filtroStatus || item.status === filtroStatus;

      const matchPeriodo = (!dataInicio && !dataFim) || (item.parcelas ?? []).some(p => {
        if (filtroStatus === 'pago' && !p.pago) return false;
        if (filtroStatus === 'pendente' && p.pago) return false;
        const dataRef = filtroStatus === 'pago' ? p.data_pagamento : p.data_vencimento;
        if (!dataRef) return false;
        return (!dataInicio || dataRef >= dataInicio) && (!dataFim || dataRef <= dataFim);
      });

      return matchSearch && matchTipo && matchStatus && matchPeriodo;
    });
  }, [financeiros, search, filtroTipo, filtroStatus, dataInicio, dataFim]);

  const financeirosSorted = useMemo(() => {
    if (!sortField) return financeirosFiltrados;
    return [...financeirosFiltrados].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'cliente') {
        cmp = (a.processos?.clientes?.nome ?? '').localeCompare(b.processos?.clientes?.nome ?? '', 'pt-BR');
      } else if (sortField === 'valor') {
        cmp = a.valor_total - b.valor_total;
      } else if (sortField === 'descricao') {
        cmp = a.descricao.localeCompare(b.descricao, 'pt-BR');
      } else if (sortField === 'vencimento') {
        const aData = [...(a.parcelas ?? [])].sort((x, y) => x.data_vencimento.localeCompare(y.data_vencimento))[0]?.data_vencimento ?? '';
        const bData = [...(b.parcelas ?? [])].sort((x, y) => x.data_vencimento.localeCompare(y.data_vencimento))[0]?.data_vencimento ?? '';
        cmp = aData.localeCompare(bData);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [financeirosFiltrados, sortField, sortDir]);

  const modoRelatorio = !!(dataInicio || dataFim);

  const parcelasRelatorio = useMemo((): ParcelaRelatorio[] => {
    if (!modoRelatorio) return [];
    const result: ParcelaRelatorio[] = [];
    for (const f of financeirosSorted) {
      const parcelasOrdem = [...(f.parcelas ?? [])].sort((a, b) =>
        a.data_vencimento.localeCompare(b.data_vencimento)
      );
      for (const p of parcelasOrdem) {
        if (filtroStatus === 'pago' && !p.pago) continue;
        if (filtroStatus === 'pendente' && p.pago) continue;
        const dataRef = filtroStatus === 'pago' ? p.data_pagamento : p.data_vencimento;
        if (!dataRef) continue;
        if (dataInicio && dataRef < dataInicio) continue;
        if (dataFim && dataRef > dataFim) continue;
        result.push({ ...p, _financeiro: f });
      }
    }
    const sortByPag = filtroStatus === 'pago';
    result.sort((a, b) => {
      const da = sortByPag ? (a.data_pagamento ?? a.data_vencimento) : a.data_vencimento;
      const db = sortByPag ? (b.data_pagamento ?? b.data_vencimento) : b.data_vencimento;
      return da.localeCompare(db);
    });
    return result;
  }, [financeirosSorted, filtroStatus, dataInicio, dataFim, modoRelatorio]);

  async function handleCreateFinanceiro(data: FinanceiroFormData) {
    try {
      await createFinanceiro(data);
      setIsCreateModalOpen(false);
    } catch { /* erro tratado no hook */ }
  }

  async function handleUpdateFinanceiro(data: FinanceiroFormData) {
    if (!financeiroToEdit) return;
    try {
      await updateFinanceiro(financeiroToEdit.id, data);
      setFinanceiroToEdit(null);
    } catch { /* erro tratado no hook */ }
  }

  async function handleDeleteFinanceiro() {
    if (!financeiroToDelete) return;
    try {
      await deleteFinanceiro(financeiroToDelete.id);
      setFinanceiroToDelete(null);
    } catch { /* erro tratado no hook */ }
  }

  async function handleTogglePagamento(parcelaId: number, statusAtual: boolean) {
    try {
      await quitarParcela(parcelaId, !statusAtual);
    } catch { /* erro tratado no hook */ }
  }

  async function handleEditarParcela(data: ParcelaFormData) {
    if (!parcelaToEdit) return;
    try {
      await editarParcela(parcelaToEdit.id, data);
      setParcelaToEdit(null);
    } catch { /* erro tratado no hook */ }
  }

  return (
    <Layout className="botoes-neutros-realcados">
      <header className="page-header-actions">
        <div>
          <h2 className="page-title">Financeiro</h2>
          <p className="page-subtitle">Controle de receitas, despesas e honorários.</p>
        </div>
        <button className="btn-new-entity w-44" onClick={() => setIsCreateModalOpen(true)}>
          Novo Lançamento
        </button>
      </header>

      {error && <div className="alert-error">{error}</div>}

      <div className="mb-6">
        <div className="search-bar">
          <input
            type="text"
            className="search-input"
            placeholder="Buscar por descrição ou cliente..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <select
            className="search-filter"
            value={filtroTipo}
            onChange={e => setFiltroTipo(e.target.value)}
          >
            <option value="">Todos os tipos</option>
            <option value="receita">Receita</option>
            <option value="despesa">Despesa</option>
          </select>
          <select
            className="search-filter"
            value={filtroStatus}
            onChange={e => setFiltroStatus(e.target.value)}
          >
            <option value="">Todos os status</option>
            <option value="pendente">Aberto</option>
            <option value="pago">Pago</option>
          </select>
          <div className="flex items-center gap-2 shrink-0">
            <CalendarRange size={15} className="text-lawfy-text-soft shrink-0" />
            <input
              type="date"
              className="search-filter"
              value={dataInicio}
              onChange={e => setDataInicio(e.target.value)}
            />
            <span className="text-lawfy-text-soft text-sm shrink-0">até</span>
            <input
              type="date"
              className="search-filter"
              value={dataFim}
              onChange={e => setDataFim(e.target.value)}
            />
            {(dataInicio || dataFim) && (
              <button
                className="text-xs text-lawfy-text-soft hover:text-lawfy-primary-strong transition-colors shrink-0"
                onClick={() => { setDataInicio(''); setDataFim(''); }}
              >
                ✕
              </button>
            )}
          </div>
          <div className="flex gap-2 w-full sm:w-44">
            <button className="btn-export flex-1 justify-center" onClick={() => exportarFinanceiroCSV(financeirosSorted, filtroStatus, dataInicio, dataFim)}>
              <FileDown size={14} className="mr-1" />CSV
            </button>
            <button className="btn-export flex-1 justify-center" onClick={() => exportarFinanceiroPDF(financeirosSorted, filtroStatus, dataInicio, dataFim)}>
              <FileDown size={14} className="mr-1" />PDF
            </button>
          </div>
        </div>

        {(search || filtroTipo || filtroStatus || dataInicio || dataFim) && (
          <div className="mt-2 px-1">
            <span className="search-results font-medium">
              {modoRelatorio
                ? `${parcelasRelatorio.length} parcela${parcelasRelatorio.length !== 1 ? 's' : ''} encontrada${parcelasRelatorio.length !== 1 ? 's' : ''}`
                : `${financeirosFiltrados.length} resultado${financeirosFiltrados.length !== 1 ? 's' : ''} encontrado${financeirosFiltrados.length !== 1 ? 's' : ''}`}
            </span>
          </div>
        )}
      </div>

      <section className="table-container">
        {loading ? (
          <TableSkeleton rows={5} />
        ) : modoRelatorio ? (
          <table className="lawfy-table table-fixed">
            <thead className="table-header">
              <tr>
                <th className="table-header-cell">Cliente</th>
                <th className="table-header-cell cursor-pointer select-none" onClick={() => handleSort('descricao')}>
                  <span className="inline-flex items-center gap-1">Descrição{sortIcon('descricao')}</span>
                </th>
                <th className="table-header-cell w-24">Tipo</th>
                <th className="table-header-cell w-32">Vencimento</th>
                <th className="table-header-cell w-32">Pagamento</th>
                <th className="table-header-cell w-32 text-right">Valor</th>
                <th className="table-header-cell w-28 text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              {parcelasRelatorio.length > 0 ? (
                parcelasRelatorio.map(p => (
                  <tr key={p.id} className="table-row">
                    <td className="table-cell-secondary">{p._financeiro.processos?.clientes?.nome ?? '—'}</td>
                    <td className="table-cell-main">{p._financeiro.descricao}</td>
                    <td className="table-cell-secondary capitalize">{p._financeiro.tipo}</td>
                    <td className="table-cell">{new Date(p.data_vencimento + 'T00:00:00').toLocaleDateString('pt-BR')}</td>
                    <td className="table-cell">{p.data_pagamento ? new Date(p.data_pagamento + 'T00:00:00').toLocaleDateString('pt-BR') : '—'}</td>
                    <td className="table-cell text-right font-semibold">
                      {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(p.valor_parcela)}
                    </td>
                    <td className="table-cell text-center">
                      <span className={`badge-status-processo ${p.pago ? 'badge-status-pago' : 'badge-status-pendente'}`}>
                        {p.pago ? 'PAGO' : 'ABERTO'}
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      icon={Wallet}
                      title="Nenhuma parcela encontrada"
                      description="Tente ajustar os filtros ou o período selecionado."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <table className="lawfy-table table-fixed">
            <thead className="table-header">
              <tr>
                <th className="table-header-cell cursor-pointer select-none" onClick={() => handleSort('descricao')}>
                  <span className="inline-flex items-center gap-1">Descrição{sortIcon('descricao')}</span>
                </th>
                <th className="table-header-cell w-36 cursor-pointer select-none" onClick={() => handleSort('cliente')}>
                  <span className="inline-flex items-center gap-1">Cliente {sortIcon('cliente')}</span>
                </th>
                <th className="table-header-cell w-24">Tipo</th>
                <th className="table-header-cell w-36 text-right cursor-pointer select-none" onClick={() => handleSort('valor')}>
                  <span className="inline-flex items-center gap-1">Valor Total{sortIcon('valor')}</span>
                </th>
                <th className="table-header-cell w-24 text-center cursor-pointer select-none" onClick={() => handleSort('vencimento')}>
                  <span className="inline-flex items-center justify-center gap-1">Parcelas {sortIcon('vencimento')}</span>
                </th>
                <th className="table-header-cell w-28 text-center">Status</th>
                <th className="table-header-cell w-44 text-center">Ações</th>
              </tr>
            </thead>
            <tbody>
              {financeirosSorted.length > 0 ? (
                financeirosSorted.map((item) => {
                  const parcelasOrdemCronologica = [...(item.parcelas ?? [])].sort((a, b) =>
                    new Date(a.data_vencimento).getTime() - new Date(b.data_vencimento).getTime()
                  );
                  return (
                  <Fragment key={item.id}>
                    <tr
                      className={`table-row${item.id === destacado ? ' financeiro-destacado' : ''}`}
                      ref={item.id === destacado ? linhaDestacadaRef : undefined}
                      tabIndex={item.id === destacado ? -1 : undefined}
                      aria-current={item.id === destacado ? 'true' : undefined}
                    >
                      <td className="table-cell-main">{item.descricao}</td>
                      <td className="table-cell-secondary">
                        {item.processos?.clientes?.nome ?? '—'}
                      </td>
                      <td className="table-cell-secondary capitalize">{item.tipo}</td>
                      <td className="table-cell-data text-right font-bold">
                        {new Intl.NumberFormat('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        }).format(item.valor_total)}
                      </td>
                      <td className="table-cell text-center">
                        <button
                          className="btn-table-edit"
                          onClick={() => toggleExpanded(item.id)}
                        >
                          {expandedIds.has(item.id) ? 'Ocultar' : `Ver ${item.parcelas?.length ?? 0}`}
                        </button>
                      </td>
                      <td className="table-cell text-center">
                        <span className={`badge-status-processo badge-status-${item.status}`}>
                          {item.status === 'pendente' ? 'ABERTO' : item.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="table-cell text-center">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            className="btn-table-edit"
                            onClick={() => setFinanceiroToEdit(item)}
                          >
                            Editar
                          </button>
                          <button
                            className="btn-table-delete"
                            onClick={() => setFinanceiroToDelete(item)}
                          >
                            Excluir
                          </button>
                        </div>
                      </td>
                    </tr>

                    {expandedIds.has(item.id) && item.parcelas && (
                      <>
                        <tr className="bg-lawfy-surface-muted/60 border-t border-lawfy-border-soft">
                          <td className="table-cell pl-8 text-xs text-lawfy-text-soft font-medium">Parcela</td>
                          <td className="table-cell text-xs text-lawfy-text-soft font-medium">Vencimento</td>
                          <td className="table-cell text-xs text-lawfy-text-soft font-medium">Pagamento</td>
                          <td className="table-cell text-xs text-lawfy-text-soft font-medium text-right">Valor</td>
                          <td />
                          <td className="table-cell text-xs text-lawfy-text-soft font-medium text-center">Status</td>
                          <td className="table-cell text-xs text-lawfy-text-soft font-medium text-center">Ações</td>
                        </tr>
                        {item.parcelas.map((parcela) => {
                          const numeroParcela = parcelasOrdemCronologica.findIndex(p => p.id === parcela.id) + 1;
                          return (
                            <tr key={parcela.id} className="parcelas-row bg-lawfy-surface-muted/40">
                              <td className="table-cell pl-8 text-lawfy-text-soft">
                                {numeroParcela}/{item.parcelas!.length}
                              </td>
                              <td className="table-cell">
                                {new Date(parcela.data_vencimento + 'T00:00:00').toLocaleDateString('pt-BR')}
                              </td>
                              <td className="table-cell">
                                {parcela.pago && parcela.data_pagamento
                                  ? new Date(parcela.data_pagamento + 'T00:00:00').toLocaleDateString('pt-BR')
                                  : '—'}
                              </td>
                              <td className="table-cell text-right font-semibold">
                                {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(parcela.valor_parcela)}
                              </td>
                              <td />
                              <td className="table-cell text-center">
                                <span className={`badge-status-processo ${parcela.pago ? 'badge-status-pago' : 'badge-status-pendente'}`}>
                                  {parcela.pago ? 'PAGO' : 'ABERTO'}
                                </span>
                              </td>
                              <td className="table-cell text-center">
                                <div className="flex items-center justify-center gap-2">
                                  <button className="btn-table-edit w-20" onClick={() => setParcelaToEdit(parcela)} disabled={saving}>
                                    Editar
                                  </button>
                                  <button className="btn-table-edit w-20" onClick={() => handleTogglePagamento(parcela.id, parcela.pago)} disabled={saving}>
                                    {parcela.pago ? 'Desfazer' : 'Quitar'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </>
                    )}
                  </Fragment>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      icon={Wallet}
                      title={filtroTipo || filtroStatus ? 'Nenhum lançamento encontrado' : 'Nenhum lançamento cadastrado'}
                      description={filtroTipo || filtroStatus ? 'Tente ajustar os filtros.' : 'Clique em "Novo Lançamento" para adicionar o primeiro.'}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </section>

      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Novo Lançamento"
      >
        <FinanceiroForm
          onSubmit={handleCreateFinanceiro}
          isLoading={saving}
          processos={processos}
        />
      </Modal>

      <Modal
        isOpen={!!financeiroToEdit}
        onClose={() => setFinanceiroToEdit(null)}
        title="Editar Lançamento"
      >
        <FinanceiroForm
          onSubmit={handleUpdateFinanceiro}
          isLoading={saving}
          processos={processos}
          defaultValues={financeiroToEdit ?? undefined}
        />
      </Modal>

      <Modal
        isOpen={!!parcelaToEdit}
        onClose={() => setParcelaToEdit(null)}
        title="Editar Parcela"
      >
        <ParcelaForm
          onSubmit={handleEditarParcela}
          isLoading={saving}
          defaultValues={parcelaToEdit ?? undefined}
        />
      </Modal>

      <ConfirmModal
        isOpen={!!financeiroToDelete}
        onClose={() => setFinanceiroToDelete(null)}
        onConfirm={handleDeleteFinanceiro}
        title="Excluir Lançamento"
        message={`Deseja excluir o lançamento "${financeiroToDelete?.descricao}"? Todas as parcelas vinculadas também serão excluídas.`}
        isLoading={saving}
      />

    </Layout>
  );
}