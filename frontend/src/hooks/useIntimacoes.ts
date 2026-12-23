import { useState, useEffect, useCallback } from 'react';
import { intimacoesService } from '../services/intimacoes';
import type { Intimacao } from '../types/intimacao';

const POR_PAGINA = 20;

// Lista paginada pelo temMais da API: a primeira página carrega ao montar, e
// cada "carregar mais" acrescenta a seguinte ao fim da lista.
export function useIntimacoes() {
  const [intimacoes, setIntimacoes] = useState<Intimacao[]>([]);
  const [pagina, setPagina] = useState(0);
  const [temMais, setTemMais] = useState(false);
  const [loading, setLoading] = useState(true);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [erroAoCarregarMais, setErroAoCarregarMais] = useState<string | null>(null);
  // Resultado do último "carregar mais", para a tela focar e anunciar.
  const [ultimaCarga, setUltimaCarga] = useState<{ novas: number; primeiraNova: string | null } | null>(null);

  const carregarPrimeiraPagina = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setErroAoCarregarMais(null);
      setUltimaCarga(null);
      const resposta = await intimacoesService.listar(1, POR_PAGINA);
      setIntimacoes(resposta.dados);
      setPagina(1);
      setTemMais(resposta.temMais);
    } catch (err) {
      setError('Não foi possível carregar as intimações.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  async function carregarMais() {
    if (carregandoMais || !temMais) return;
    try {
      // O erro anterior fica na tela durante a nova tentativa, para o botão de
      // repetir não sumir com o foco; some só no sucesso.
      setCarregandoMais(true);
      const resposta = await intimacoesService.listar(pagina + 1, POR_PAGINA);
      // Sem repetir: uma intimação nova no topo empurra as outras uma página para baixo.
      const vistos = new Set(intimacoes.map(i => i.id));
      const novas = resposta.dados.filter(i => !vistos.has(i.id));
      setIntimacoes([...intimacoes, ...novas]);
      setPagina(pagina + 1);
      setTemMais(resposta.temMais);
      setErroAoCarregarMais(null);
      setUltimaCarga({ novas: novas.length, primeiraNova: novas[0]?.id ?? null });
    } catch (err) {
      setErroAoCarregarMais('Não foi possível carregar mais intimações.');
      // O sucesso anterior não vale mais: o aviso da tela passa a ser o erro.
      setUltimaCarga(null);
      console.error(err);
    } finally {
      setCarregandoMais(false);
    }
  }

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
    refresh: carregarPrimeiraPagina,
    carregarMais,
  };
}
