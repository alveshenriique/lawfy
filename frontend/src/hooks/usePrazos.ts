import { useState, useEffect, useCallback, useRef } from 'react';
import { prazosService } from '../services/prazos';
import type { PrazoDaAgenda, PrazoDaIntimacao, StatusPrazo } from '../types/intimacao';
import { juntarPagina } from '../utils/agenda';

// Os abertos vêm de uma vez, no limite da rota (POR_PAGINA_MAXIMO do backend):
// a agenda agrupa e conta tudo, e marcar um prazo não desloca página nenhuma.
// Os concluídos, só de consulta, paginam.
export const POR_PAGINA_ABERTOS = 100;
const POR_PAGINA_CONCLUIDOS = 20;

// Agenda de um filtro de situação, pela ordem da API (data_fim crescente).
// Trocar de filtro remonta quem usa o hook (key).
export function usePrazos(filtro: StatusPrazo) {
  const porPagina = filtro === 'aberto' ? POR_PAGINA_ABERTOS : POR_PAGINA_CONCLUIDOS;
  const [prazos, setPrazos] = useState<PrazoDaAgenda[]>([]);
  const [pagina, setPagina] = useState(0);
  const [temMais, setTemMais] = useState(false);
  const [loading, setLoading] = useState(true);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [erroAoCarregarMais, setErroAoCarregarMais] = useState<string | null>(null);
  // Resultado do último "carregar mais", para a tela focar e anunciar.
  const [ultimaCarga, setUltimaCarga] = useState<{ novos: number; primeiroNovo: string | null } | null>(null);
  // Só a carga inicial mais recente vale. Uma resposta atrasada de outra (o
  // StrictMode do dev pede duas vezes) regravaria a lista por cima de um prazo
  // já marcado na tela.
  const cargaAtual = useRef(0);

  const carregarPrimeiraPagina = useCallback(async () => {
    const carga = ++cargaAtual.current;
    try {
      setLoading(true);
      setError(null);
      setErroAoCarregarMais(null);
      setUltimaCarga(null);
      const resposta = await prazosService.listar(1, porPagina, filtro);
      if (carga !== cargaAtual.current) return;
      setPrazos(resposta.dados);
      setPagina(1);
      setTemMais(resposta.temMais);
    } catch (err) {
      if (carga !== cargaAtual.current) return;
      setError('Não foi possível carregar os prazos.');
      console.error(err);
    } finally {
      if (carga === cargaAtual.current) setLoading(false);
    }
  }, [filtro, porPagina]);

  async function carregarMais() {
    if (carregandoMais || !temMais) return;
    try {
      setCarregandoMais(true);
      const resposta = await prazosService.listar(pagina + 1, porPagina, filtro);
      // Sem repetir: um prazo concluído em outra aba empurra os outros uma posição.
      setPrazos(atuais => juntarPagina(atuais, resposta.dados));
      // Só para o anúncio e o foco da tela; a lista já está protegida acima.
      const vistos = new Set(prazos.map(p => p.id));
      const novos = resposta.dados.filter(p => !vistos.has(p.id));
      setPagina(pagina + 1);
      setTemMais(resposta.temMais);
      setErroAoCarregarMais(null);
      setUltimaCarga({ novos: novos.length, primeiroNovo: novos[0]?.id ?? null });
    } catch (err) {
      setErroAoCarregarMais('Não foi possível carregar mais prazos.');
      setUltimaCarga(null);
      console.error(err);
    } finally {
      setCarregandoMais(false);
    }
  }

  // O PATCH devolve só o prazo; o contexto da intimação fica o que já estava.
  const atualizarPrazo = useCallback((atualizado: PrazoDaIntimacao) => {
    setPrazos(atuais => atuais.map(p => (p.id === atualizado.id ? { ...p, ...atualizado } : p)));
  }, []);

  useEffect(() => {
    carregarPrimeiraPagina();
  }, [carregarPrimeiraPagina]);

  return {
    prazos,
    loading,
    carregandoMais,
    temMais,
    error,
    erroAoCarregarMais,
    ultimaCarga,
    refresh: carregarPrimeiraPagina,
    carregarMais,
    atualizarPrazo,
  };
}
