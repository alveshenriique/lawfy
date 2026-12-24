import { Request, Response } from 'express';
import { createUserClient } from '../config/supabase';
import { AppError } from '../errors/appError';
import { criarPrazoSchema, listarIntimacoesSchema } from '../schemas/intimacaoSchema';
import { calcularPrazoDaIntimacao } from '../services/calculoDoPrazo';
import { faixaDaPagina, fecharPagina } from '../utils/paginacao';

// Intimações e abertura de prazo. Tudo pelo cliente com o JWT da usuária: o RLS
// de intimacao e prazo (migrations 006 e 007) limita cada uma às intimações das
// próprias OABs. raw, o item cru do DJEN, fica fora da listagem.
const CAMPOS_DA_LISTAGEM = `
  id, oab_id, numero_processo, numero_processo_mascara, sigla_tribunal, nome_orgao,
  tipo_comunicacao, tipo_documento, nome_classe, data_disponibilizacao, texto, link,
  processo_id, processos(id, numero_processo, clientes(nome)),
  prazos:prazo(id, descricao, dias, tipo_contagem, data_inicio, data_fim, status, responsavel, calendario_confirmado)
`;

class IntimacaoController {

  async listar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      // A rota já validou; o parse aqui só aplica os padrões e a conversão de tipo.
      const { query } = listarIntimacoesSchema.parse({ query: req.query });

      // Filtros no banco, antes do range: as páginas e o temMais já são os do
      // filtro. Com ou sem prazo vai pelo filtro de nulo do PostgREST no prazo
      // embutido: not.is.null é o inner join, is.null o anti-join. Sem migração.
      let consulta = supabase
        .from('intimacao')
        .select(CAMPOS_DA_LISTAGEM)
        .order('data_disponibilizacao', { ascending: false, nullsFirst: false })
        .order('id', { ascending: true });
      if (query.tribunal) consulta = consulta.eq('sigla_tribunal', query.tribunal);
      if (query.inicio) consulta = consulta.gte('data_disponibilizacao', query.inicio);
      if (query.fim) consulta = consulta.lte('data_disponibilizacao', query.fim);
      if (query.prazo === 'com') consulta = consulta.not('prazos', 'is', null);
      if (query.prazo === 'sem') consulta = consulta.is('prazos', null);

      const { data, error } = await consulta.range(...faixaDaPagina(query));

      if (error) throw new AppError(error.message, 400);

      return res.json({ ...fecharPagina(data, query.porPagina), pagina: query.pagina, porPagina: query.porPagina });
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }

  async criarPrazo(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { params, body } = criarPrazoSchema.parse({ params: req.params, body: req.body });

      // 1. A intimação e o tribunal dela. Se não for da usuária, o RLS não a
      //    enxerga e vira 404.
      const { data: intimacao, error: erroIntimacao } = await supabase
        .from('intimacao')
        .select('id, data_disponibilizacao, sigla_tribunal')
        .eq('id', params.id)
        .maybeSingle();

      if (erroIntimacao) throw new AppError(erroIntimacao.message, 400);
      if (!intimacao) throw new AppError('Intimação não encontrada', 404);

      // 2. Calendário do tribunal, cálculo e guards (services/calculoDoPrazo).
      const calculado = await calcularPrazoDaIntimacao(supabase, intimacao, body.dias, body.tipoContagem);

      // 3. Grava. O WITH CHECK do RLS confere de novo que a intimação é da usuária.
      const { data: prazo, error: erroPrazo } = await supabase
        .from('prazo')
        .insert([{
          intimacao_id: intimacao.id,
          descricao: body.descricao,
          responsavel: body.responsavel,
          dias: body.dias,
          tipo_contagem: body.tipoContagem,
          ...calculado,
        }])
        .select()
        .single();

      if (erroPrazo) throw new AppError(erroPrazo.message, 400);

      return res.status(201).json(prazo);
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }
}

export default new IntimacaoController();
