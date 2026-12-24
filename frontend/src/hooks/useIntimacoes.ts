import { useState, useEffect, useCallback, useRef } from 'react';
import { intimacoesService } from '../services/intimacoes';
import type { FiltrosDaCaixa, Intimacao, PrazoDaIntimacao } from '../types/intimacao';
import { FILTROS_VAZIOS } from '../utils/intimacao';

const POR_PAGINA = 20;

// Lista paginada pelo temMais da API: a primeira página carrega ao montar, e
// cada "carregar mais" acrescenta a seguinte ao fim da lista. Trocar os filtros
// (outro objeto) recomeça da primeira página, já filtrada pela API.
export function useIntimacoes(filtros: FiltrosDaCaixa = FILTROS_VAZIOS) {
  const [intimacoes, setIntimacoes] = useState<Intimacao[]>([]);
  const [pagina, setPagina] = useState(0);
  const [temMais, setTemMais] = useState(false);
  const [loading, setLoading] = useState(true);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [erroAoCarregarMais, setErroAoCarregarMais] = useState<string | null>(null);
  // Resultado do último "carregar mais", para a tela focar e anunciar.
  const [ultimaCarga, setUltimaCarga] = useState<{ novas: number; primeiraNova: string | null } | null>(null);
  // Só a carga inicial mais recente vale, e o "carregar mais" só vale para ela.
  // Uma resposta atrasada de outro filtro (ou a dupla do StrictMode do dev)
  // regravaria a lista com intimações de fora do filtro escolhido.
  const cargaAtual = useRef(0);

  const carregarPrimeiraPagina = useCallback(async () => {
    const carga = ++cargaAtual.current;
    try {
      setLoading(true);
      setError(null);
      setErroAoCarregarMais(null);
      setUltimaCarga(null);
      // Um "carregar mais" do filtro anterior, se no ar, já não vale.
      setCarregandoMais(false);
      const resposta = await intimacoesService.listar(1, POR_PAGINA, filtros);
      if (carga !== cargaAtual.current) return;
      setIntimacoes(resposta.dados);
      setPagina(1);
      setTemMais(resposta.temMais);
    } catch (err) {
      if (carga !== cargaAtual.current) return;
      setError('Não foi possível carregar as intimações.');
      console.error(err);
    } finally {
      if (carga === cargaAtual.current) setLoading(false);
    }
  }, [filtros]);

  async function carregarMais() {
    if (loading || carregandoMais || !temMais) return;
    const carga = cargaAtual.current;
    try {
      // O erro anterior fica na tela durante a nova tentativa, para o botão de
      // repetir não sumir com o foco; some só no sucesso.
      setCarregandoMais(true);
      const resposta = await intimacoesService.listar(pagina + 1, POR_PAGINA, filtros);
      if (carga !== cargaAtual.current) return;
      // A página entra no estado atual, não na cópia do clique: um prazo salvo
      // com a busca no ar já está em `atuais` e não some. Sem repetir: uma
      // intimação nova no topo empurra as outras uma página para baixo, e o
      // filtro contra `atuais` também segura uma chamada dupla da mesma página.
      setIntimacoes(atuais => {
        const vistos = new Set(atuais.map(i => i.id));
        return [...atuais, ...resposta.dados.filter(i => !vistos.has(i.id))];
      });
      // Só para o anúncio e o foco da tela; a lista já está protegida acima.
      const vistosNoClique = new Set(intimacoes.map(i => i.id));
      const novas = resposta.dados.filter(i => !vistosNoClique.has(i.id));
      setPagina(pagina + 1);
      setTemMais(resposta.temMais);
      setErroAoCarregarMais(null);
      setUltimaCarga({ novas: novas.length, primeiraNova: novas[0]?.id ?? null });
    } catch (err) {
      if (carga !== cargaAtual.current) return;
      setErroAoCarregarMais('Não foi possível carregar mais intimações.');
      // O sucesso anterior não vale mais: o aviso da tela passa a ser o erro.
      setUltimaCarga(null);
      console.error(err);
    } finally {
      if (carga === cargaAtual.current) setCarregandoMais(false);
    }
  }

  // Prazo recém-criado entra na intimação dele, e o selo da linha se atualiza.
  const adicionarPrazo = useCallback((intimacaoId: string, prazo: PrazoDaIntimacao) => {
    setIntimacoes(atuais => atuais.map(i => (
      i.id === intimacaoId ? { ...i, prazos: [...i.prazos, prazo] } : i
    )));
  }, []);

  // Prazo editado: as datas e o selo recalculados entram no lugar do antigo.
  const atualizarPrazo = useCallback((intimacaoId: string, prazo: PrazoDaIntimacao) => {
    setIntimacoes(atuais => atuais.map(i => (
      i.id === intimacaoId ? { ...i, prazos: i.prazos.map(p => (p.id === prazo.id ? prazo : p)) } : i
    )));
  }, []);

  // Prazo apagado sai da intimação, e o selo da linha se atualiza.
  const removerPrazo = useCallback((intimacaoId: string, prazoId: string) => {
    setIntimacoes(atuais => atuais.map(i => (
      i.id === intimacaoId ? { ...i, prazos: i.prazos.filter(p => p.id !== prazoId) } : i
    )));
  }, []);

  useEffect(() => {
    carregarPrimeiraPagina();
  }, [carregarPrimeiraPagina]);

  return {
    intimacoes,
    loading,
    carregandoMais,
    temMais,
    error,
    erroAoCarregarMais,
    ultimaCarga,
    pagina,
    refresh: carregarPrimeiraPagina,
    carregarMais,
    adicionarPrazo,
    atualizarPrazo,
    removerPrazo,
  };
}
