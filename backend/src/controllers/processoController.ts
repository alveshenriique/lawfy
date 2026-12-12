import { Request, Response } from 'express';
import { createUserClient } from '../config/supabase';
import { AppError } from '../errors/appError';

// Traduz os erros da função definir_devedores_do_processo (migration 003) em
// mensagens para o usuário, em vez de repassar o texto técnico do Postgres.
function erroDosVinculos(error: { code?: string; message?: string }): AppError {
  const mensagem = error.message ?? '';

  // Conferência de visibilidade do processo dentro da função.
  if (error.code === 'P0002' || mensagem.includes('não encontrado ou sem permissão')) {
    return new AppError('Processo não encontrado ou sem permissão', 404);
  }

  // RLS de processo_devedores: devedor que não existe ou que a usuária não vê.
  if (error.code === '42501' || mensagem.includes('row-level security policy')) {
    return new AppError('Um dos devedores informados não foi encontrado ou você não tem acesso a ele', 403);
  }

  return new AppError(mensagem || 'Erro ao gravar os devedores do processo', 400);
}

// Traduz os erros da função criar_processo_com_devedores (migration 004).
// Trata só o que existe apenas na criação e repassa o resto para
// erroDosVinculos, que já cobre a recusa de devedor.
function erroDaCriacao(error: { code?: string; message?: string }): AppError {
  const mensagem = error.message ?? '';

  // UNIQUE de numero_processo, a única constraint única de processos.
  if (error.code === '23505') {
    return new AppError('Já existe um processo com este número', 400);
  }

  // RLS de processos: cliente que não existe ou que a usuária não vê.
  // Precisa vir antes de erroDosVinculos, que trata todo 42501 como devedor.
  if (error.code === '42501' && mensagem.includes('table "processos"')) {
    return new AppError('Cliente não encontrado ou sem permissão', 403);
  }

  // RLS de processo_devedores e demais erros.
  return erroDosVinculos(error);
}

class ProcessoController {

  async cadastrar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { numero_processo, nome_partes, cliente_id, tipo, status, devedor_ids } = req.body;

      // Cria o processo e os vínculos de devedor numa única transação
      // (migration 004). Se algum vínculo for recusado pelo RLS, o processo
      // também não é criado. Roda com o token da usuária, então o RLS valida
      // o cliente e cada devedor. O user_id vem de auth.uid() dentro da função.
      // Campos ausentes são omitidos e assumem os padrões da função; um
      // devedor_ids ausente é tratado como lista vazia.
      const { data, error } = await supabase.rpc('criar_processo_com_devedores', {
        p_cliente_id: cliente_id,
        p_numero_processo: numero_processo,
        p_nome_partes: nome_partes,
        p_tipo: tipo,
        p_status: status,
        p_devedor_ids: devedor_ids,
      });

      if (error) throw erroDaCriacao(error);

      return res.status(201).json({
        message: 'Registro de processo criado com sucesso',
        data
      });
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }

  async listar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);

      const { data, error } = await supabase
        .from('processos')
        .select('*, clientes(nome), devedores(*)')
        .order('id', { ascending: true });

      if (error) throw new AppError(error.message, 400);

      return res.json(data);
    } catch (error: any) {
      return res.status(500).json({ erro: error.message });
    }
  }

  async editar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { id } = req.params;
      const { numero_processo, nome_partes, cliente_id, tipo, status, devedor_ids } = req.body;

      const { data, error } = await supabase
        .from('processos')
        .update({ numero_processo, nome_partes, cliente_id, tipo, status })
        .eq('id', id)
        .select()
        .single();

      if (error) throw new AppError(error.message, 400);

      // Se o RLS bloqueou ou o ID não existe, data virá nulo
      if (!data) {
        throw new AppError("Registro não encontrado ou você não tem permissão para editá-lo", 404);
      }

      // Vínculos de devedor: só quando devedor_ids veio no body. A função roda
      // com o token da usuária, então o RLS valida processo e devedores.
      if (devedor_ids !== undefined) {
        const { error: erroVinculos } = await supabase.rpc('definir_devedores_do_processo', {
          p_processo_id: Number(id),
          p_devedor_ids: devedor_ids,
        });

        if (erroVinculos) throw erroDosVinculos(erroVinculos);
      }

      return res.json({
        message: 'Registro de processo atualizado com sucesso',
        data
      });
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }

  async remover(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { id } = req.params;

      // No delete com RLS, se o ID não for do usuário, nada acontece.
      const { error, count } = await supabase
        .from('processos')
        .delete({ count: 'exact' }) // Pede a contagem para saber se deletou algo
        .eq('id', id);

      if (error) throw new AppError(error.message, 400);
      
      if (count === 0) {
        throw new AppError("Registro não encontrado ou sem permissão para excluir", 404);
      }

      return res.json({ message: 'Registro de processo removido com sucesso' });
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }
}

export default new ProcessoController();