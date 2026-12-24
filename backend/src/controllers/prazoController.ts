import { Request, Response } from 'express';
import { createUserClient } from '../config/supabase';
import { AppError } from '../errors/appError';
import { removerPrazoSchema, atualizarPrazoSchema, listarPrazosSchema } from '../schemas/prazoSchema';
import { calcularPrazoDaIntimacao, type IntimacaoDoCalculo } from '../services/calculoDoPrazo';
import { faixaDaPagina, fecharPagina } from '../utils/paginacao';

// Agenda de prazos. Tudo pelo cliente com o JWT da usuária: o RLS de prazo
// (migration 007) limita cada uma aos prazos das intimações das próprias OABs.
const CAMPOS_DA_AGENDA = `
  id, intimacao_id, descricao, dias, tipo_contagem, data_inicio, data_fim, status, responsavel, criado_em,
  calendario_confirmado,
  intimacao(id, numero_processo, numero_processo_mascara, sigla_tribunal, nome_orgao, tipo_comunicacao,
    data_disponibilizacao, processos(id, numero_processo, clientes(nome)))
`;

class PrazoController {

  async listar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      // A rota já validou; o parse aqui só aplica os padrões e a conversão de tipo.
      const { query } = listarPrazosSchema.parse({ query: req.query });

      let consulta = supabase
        .from('prazo')
        .select(CAMPOS_DA_AGENDA)
        .order('data_fim', { ascending: true })
        .order('id', { ascending: true });
      if (query.status) consulta = consulta.eq('status', query.status);

      const { data, error } = await consulta.range(...faixaDaPagina(query));

      if (error) throw new AppError(error.message, 400);

      return res.json({ ...fecharPagina(data, query.porPagina), pagina: query.pagina, porPagina: query.porPagina });
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }

  // PATCH /prazos/:id: marca a situação ({ status }) ou edita o prazo.
  async atualizar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { params, body } = atualizarPrazoSchema.parse({ params: req.params, body: req.body });

      let campos: Record<string, unknown>;
      if (body.status !== undefined) {
        campos = { status: body.status };
      } else {
        // 1. O prazo como está e a intimação dele. Se não for da usuária, o RLS
        //    não o enxerga e vira 404.
        const { data: atual, error: erroAtual } = await supabase
          .from('prazo')
          .select('id, dias, tipo_contagem, intimacao(id, data_disponibilizacao, sigla_tribunal)')
          .eq('id', params.id)
          .maybeSingle();
        if (erroAtual) throw new AppError(erroAtual.message, 400);
        if (!atual) throw new AppError('Prazo não encontrado', 404);

        campos = {};
        if (body.descricao !== undefined) campos.descricao = body.descricao;
        if (body.responsavel !== undefined) campos.responsavel = body.responsavel;

        // 2. Datas e selo só se a contagem mudou de fato: reenviar os mesmos
        //    dias com outra descrição não recalcula, nem com o calendário de hoje.
        const dias = body.dias ?? atual.dias;
        const tipoContagem = body.tipoContagem ?? atual.tipo_contagem;
        if (dias !== atual.dias || tipoContagem !== atual.tipo_contagem) {
          const intimacao = atual.intimacao as unknown as IntimacaoDoCalculo | null;
          if (!intimacao) throw new AppError('Intimação do prazo não encontrada', 404);
          const calculado = await calcularPrazoDaIntimacao(supabase, intimacao, dias, tipoContagem);
          Object.assign(campos, { dias, tipo_contagem: tipoContagem, ...calculado });
        }
      }

      // 3. Grava. Prazo de outra usuária: o RLS não o enxerga e nada é alterado.
      const { data, error } = await supabase
        .from('prazo')
        .update(campos)
        .eq('id', params.id)
        .select()
        .maybeSingle();

      if (error) throw new AppError(error.message, 400);
      if (!data) throw new AppError('Prazo não encontrado', 404);

      return res.json(data);
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }

  async remover(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { params } = removerPrazoSchema.parse({ params: req.params });

      const { error, count } = await supabase
        .from('prazo')
        .delete({ count: 'exact' })
        .eq('id', params.id);

      if (error) throw new AppError(error.message, 400);
      // Prazo de outra usuária: o RLS não o enxerga e nada é apagado.
      if (count === 0) throw new AppError('Prazo não encontrado', 404);

      return res.status(204).end();
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }
}

export default new PrazoController();
