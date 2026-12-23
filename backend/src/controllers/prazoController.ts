import { Request, Response } from 'express';
import { createUserClient } from '../config/supabase';
import { AppError } from '../errors/appError';
import { atualizarStatusPrazoSchema, listarPrazosSchema } from '../schemas/prazoSchema';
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

  async atualizarStatus(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { params, body } = atualizarStatusPrazoSchema.parse({ params: req.params, body: req.body });

      const { data, error } = await supabase
        .from('prazo')
        .update({ status: body.status })
        .eq('id', params.id)
        .select()
        .maybeSingle();

      if (error) throw new AppError(error.message, 400);
      // Prazo de outra usuária: o RLS não o enxerga e nada é alterado.
      if (!data) throw new AppError('Prazo não encontrado', 404);

      return res.json(data);
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }
}

export default new PrazoController();
