import { Request, Response } from 'express';
import { z } from 'zod';
import { createUserClient } from '../config/supabase';
import { AppError } from '../errors/appError';
import {
  atualizarCompromissoSchema,
  criarCompromissoSchema,
  listarCompromissosSchema,
  removerCompromissoSchema,
} from '../schemas/compromissoSchema';

// Compromissos da agenda. Tudo pelo cliente com o JWT da usuária: o RLS de
// compromisso (migration 009) limita cada uma aos próprios.

type CorpoDoCompromisso = Partial<z.infer<typeof criarCompromissoSchema>['body']>;

// Nome do campo na API para a coluna no banco. Só entra o que veio no corpo:
// no PATCH, campo ausente não muda; null apaga.
const COLUNAS = {
  tipo: 'tipo',
  titulo: 'titulo',
  data: 'data',
  horaInicio: 'hora_inicio',
  horaFim: 'hora_fim',
  local: 'local',
  descricao: 'descricao',
  processoId: 'processo_id',
  clienteId: 'cliente_id',
  lembreteDias: 'lembrete_dias',
} as const;

function paraColunas(corpo: CorpoDoCompromisso): Record<string, unknown> {
  const linha: Record<string, unknown> = {};
  for (const [campo, coluna] of Object.entries(COLUNAS)) {
    const valor = corpo[campo as keyof CorpoDoCompromisso];
    if (valor !== undefined) linha[coluna] = valor;
  }
  // Local vazio é sem local: uma representação só, null.
  if (linha.local === '') linha.local = null;
  return linha;
}

// Erros do banco na gravação. O RLS de compromisso (42501 com a mensagem da
// política) só recusa no WITH CHECK, já que user_id não vem do corpo: processo
// ou cliente que a usuária não enxerga, ou que não existe. Inclui o vínculo
// cujo compartilhamento foi revogado: aí editar exige limpar o vínculo no mesmo
// pedido. 42501 sem essa mensagem é falta de permissão na tabela e segue como
// erro técnico. 23514 é CHECK que o Zod não alcança, como o par de horas ou o
// vínculo duplo quando um dos lados já está gravado.
function erroDaGravacao(error: { code?: string; message?: string }): AppError {
  const mensagem = error.message ?? '';
  if (error.code === '42501' && mensagem.includes('row-level security policy for table "compromisso"')) {
    return new AppError('Processo ou cliente não encontrado, ou sem permissão', 403);
  }
  if (error.code === '23514') {
    if (mensagem.includes('compromisso_horas_check')) {
      return new AppError('A hora final deve ser igual ou posterior à inicial', 400);
    }
    if (mensagem.includes('compromisso_vinculo_check')) {
      return new AppError('Vincule o compromisso a um processo ou a um cliente, não aos dois', 400);
    }
  }
  return new AppError(mensagem || 'Erro ao gravar o compromisso', 400);
}

class CompromissoController {

  async criar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { body } = criarCompromissoSchema.parse({ body: req.body });

      // user_id fica com o default auth.uid() do banco.
      const { data, error } = await supabase
        .from('compromisso')
        .insert([paraColunas(body)])
        .select()
        .single();

      if (error) throw erroDaGravacao(error);

      return res.status(201).json(data);
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }

  // GET /compromissos?inicio=&fim=: o período da agenda, as duas pontas
  // incluídas. Datas em texto 'YYYY-MM-DD' comparam como data. No mesmo dia,
  // pela hora de início; sem hora vem por último, o padrão do Postgres.
  async listar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { query } = listarCompromissosSchema.parse({ query: req.query });

      const { data, error } = await supabase
        .from('compromisso')
        .select('*')
        .gte('data', query.inicio)
        .lte('data', query.fim)
        .order('data', { ascending: true })
        .order('hora_inicio', { ascending: true })
        .order('id', { ascending: true });

      if (error) throw new AppError(error.message, 400);

      return res.json(data);
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }

  async atualizar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { params, body } = atualizarCompromissoSchema.parse({ params: req.params, body: req.body });

      const { data, error } = await supabase
        .from('compromisso')
        .update(paraColunas(body))
        .eq('id', params.id)
        .select()
        .maybeSingle();

      if (error) throw erroDaGravacao(error);
      // Compromisso de outra usuária: o RLS não o enxerga e nada é alterado.
      if (!data) throw new AppError('Compromisso não encontrado', 404);

      return res.json(data);
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }

  async remover(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { params } = removerCompromissoSchema.parse({ params: req.params });

      const { error, count } = await supabase
        .from('compromisso')
        .delete({ count: 'exact' })
        .eq('id', params.id);

      if (error) throw new AppError(error.message, 400);
      // Compromisso de outra usuária: o RLS não o enxerga e nada é apagado.
      if (count === 0) throw new AppError('Compromisso não encontrado', 404);

      return res.status(204).end();
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }
}

export default new CompromissoController();
