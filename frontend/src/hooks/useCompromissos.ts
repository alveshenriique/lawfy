import { useState, useEffect, useCallback, useRef } from 'react';
import { compromissosService } from '../services/compromissos';
import type { DadosDoCompromisso, Compromisso } from '../types/compromisso';
import {
  erroAoRemoverCompromisso, erroAoSalvarCompromisso, type ResultadoDaGravacao, type ResultadoDaRemocao,
} from '../utils/compromisso';
import { respostaDoErro } from '../utils/prazo';

// periodo: o período mudou; a lista começa vazia. repetir: o "tentar de novo"
// depois de um erro. sincronizar: depois de uma gravação, sem loading e sem
// esvaziar, para a tela não piscar.
type ModoDaCarga = 'periodo' | 'repetir' | 'sincronizar';

// Como a carga terminou: a lista veio; falhou; ou outra carga mais nova a
// superou e a resposta foi ignorada.
export type FimDaCarga = 'ok' | 'falhou' | 'superada';

// A lista, o loading e os erros valem para um período só, o da chave.
interface EstadoDaAgenda {
  chave: string;
  compromissos: Compromisso[];
  loading: boolean;
  // A lista do período não carregou: não há o que mostrar.
  error: string | null;
  // A lista carregou, mas a recarga depois de uma gravação falhou: a lista
  // fica na tela, talvez desatualizada. Separado de error porque o retry desta
  // falha não pode trocar a agenda pelo carregamento.
  erroAoRecarregar: string | null;
}

const chaveDo = (p: { inicio: string; fim: string }) => `${p.inicio}|${p.fim}`;
// Uma lista vazia só, para a identidade não mudar a cada renderização.
const NENHUM: Compromisso[] = [];
const carregando = (chave: string): EstadoDaAgenda => ({
  chave, compromissos: NENHUM, loading: true, error: null, erroAoRecarregar: null,
});
const ERRO_DA_CARGA = 'Não foi possível carregar os compromissos.';
const ERRO_DA_RECARGA = 'Não foi possível atualizar os compromissos. A agenda pode estar desatualizada.';

// Compromissos de um período da agenda ('YYYY-MM-DD', as duas pontas incluídas),
// na ordem da API.
//
// Depois de cada gravação a lista vem de novo do servidor: o compromisso entra
// no período certo, e uma carga que estava no ar com o retrato de antes não
// tira da tela o que acabou de ser criado nem devolve o que foi removido.
//
// criar, atualizar e remover devolvem o resultado ou o erro já traduzido; a
// trava do envio e a mensagem moram em quem os usa, como no prazo.
export function useCompromissos(inicio: string, fim: string) {
  const chave = chaveDo({ inicio, fim });
  const [estado, setEstado] = useState<EstadoDaAgenda>(() => carregando(chave));
  // O estado é de outro período até a carga deste começar: na mesma renderização
  // em que o período muda, devolve vazio e carregando, nunca o mês anterior. O
  // effect que pede o período novo só roda depois dela.
  const doPeriodo = estado.chave === chave ? estado : carregando(chave);
  // Só a carga mais recente vale: a resposta de uma superada (outro período, o
  // retrato de antes de uma gravação ou a dupla do StrictMode) é ignorada.
  const cargaAtual = useRef(0);
  // O período na tela. A carga lê daqui, e não da closure, para a sincronização
  // de uma gravação que volta depois de trocar o período pedir o período novo.
  const periodo = useRef({ inicio, fim });

  const carregar = useCallback(async (modo: ModoDaCarga): Promise<FimDaCarga> => {
    const carga = ++cargaAtual.current;
    const pedido = periodo.current;
    const chaveDoPedido = chaveDo(pedido);
    if (modo === 'periodo') setEstado(carregando(chaveDoPedido));
    if (modo === 'repetir') {
      setEstado(e => (e.chave === chaveDoPedido ? { ...e, loading: true, error: null, erroAoRecarregar: null } : carregando(chaveDoPedido)));
    }
    try {
      const lista = await compromissosService.listar(pedido.inicio, pedido.fim);
      if (carga !== cargaAtual.current) return 'superada';
      setEstado({ chave: chaveDoPedido, compromissos: lista, loading: false, error: null, erroAoRecarregar: null });
      return 'ok';
    } catch (err) {
      if (carga !== cargaAtual.current) return 'superada';
      setEstado(e => {
        // Uma sincronização sobre uma lista já carregada deste período: a lista
        // fica, e o erro é o da recarga. Sem lista carregada (a primeira carga
        // falhou ou foi superada pela sincronização), é o erro da carga.
        const carregada = e.chave === chaveDoPedido && !e.loading && e.error === null;
        if (modo === 'sincronizar' && carregada) return { ...e, erroAoRecarregar: ERRO_DA_RECARGA };
        return {
          chave: chaveDoPedido,
          compromissos: e.chave === chaveDoPedido ? e.compromissos : NENHUM,
          loading: false,
          error: ERRO_DA_CARGA,
          erroAoRecarregar: null,
        };
      });
      console.error(err);
      return 'falhou';
    }
  }, []);

  const refresh = useCallback(() => carregar('repetir'), [carregar]);
  // Tentar de novo a recarga que falhou, sem tirar a lista da tela. Não é o
  // refresh: aquele liga o loading, e este retry não pode trocar a agenda pelo carregamento.
  // Diz como terminou, para a tela só anunciar "atualizados" num sucesso real.
  // Nunca rejeita: o carregar captura a falha e devolve 'falhou'. A trava do
  // retry na Agenda conta com isso e não tem try/finally; se este contrato
  // mudar, a trava prende para sempre.
  const recarregar = useCallback(() => carregar('sincronizar'), [carregar]);

  const criar = useCallback(async (dados: DadosDoCompromisso): Promise<ResultadoDaGravacao> => {
    try {
      return { ok: true, compromisso: await compromissosService.criar(dados) };
    } catch (err) {
      console.error(err);
      return { ok: false, erro: erroAoSalvarCompromisso('criar', respostaDoErro(err), dados) };
    } finally {
      // Também na falha: sem resposta, o compromisso pode ter sido gravado.
      void carregar('sincronizar');
    }
  }, [carregar]);

  const atualizar = useCallback(async (id: string, mudancas: Partial<DadosDoCompromisso>): Promise<ResultadoDaGravacao> => {
    try {
      return { ok: true, compromisso: await compromissosService.atualizar(id, mudancas) };
    } catch (err) {
      console.error(err);
      return { ok: false, erro: erroAoSalvarCompromisso('editar', respostaDoErro(err), mudancas) };
    } finally {
      void carregar('sincronizar');
    }
  }, [carregar]);

  const remover = useCallback(async (id: string): Promise<ResultadoDaRemocao> => {
    try {
      await compromissosService.remover(id);
      return { ok: true };
    } catch (err) {
      console.error(err);
      return { ok: false, erro: erroAoRemoverCompromisso(respostaDoErro(err)) };
    } finally {
      // Também na falha: sem resposta, o compromisso pode ter sido excluído.
      void carregar('sincronizar');
    }
  }, [carregar]);

  useEffect(() => {
    periodo.current = { inicio, fim };
    carregar('periodo');
  }, [inicio, fim, carregar]);

  return {
    compromissos: doPeriodo.compromissos,
    loading: doPeriodo.loading,
    error: doPeriodo.error,
    erroAoRecarregar: doPeriodo.erroAoRecarregar,
    refresh,
    recarregar,
    criar,
    atualizar,
    remover,
  };
}
