import { Request, Response } from 'express';
import { createUserClient } from '../config/supabase';
import { AppError } from '../errors/appError';

class DevedorController {

  async cadastrar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { nome, cpf_cnpj, telefone, cep, logradouro, numero, complemento, bairro, cidade, estado } = req.body;

      const { data, error } = await supabase
        .from('devedores')
        .insert([{
          nome,
          cpf_cnpj,
          telefone,
          cep,
          logradouro,
          numero,
          complemento,
          bairro,
          cidade,
          estado,
          user_id: req.user!.id
        }])
        .select()
        .single();

      if (error) throw new AppError(error.message, 400);

      return res.status(201).json({
        message: 'Devedor cadastrado com sucesso',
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
        .from('devedores')
        .select('*')
        .order('id', { ascending: true });

      if (error) throw new AppError(error.message, 400);

      return res.json(data);
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }

  async editar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { id } = req.params;
      const { nome, cpf_cnpj, telefone, cep, logradouro, numero, complemento, bairro, cidade, estado } = req.body;

      const { data, error } = await supabase
        .from('devedores')
        .update({ nome, cpf_cnpj, telefone, cep, logradouro, numero, complemento, bairro, cidade, estado })
        .eq('id', id)
        .select()
        .maybeSingle();

      if (error) throw new AppError(error.message, 400);

      if (!data) {
        // O RLS só deixa editar quem cadastrou: o update não afeta nenhuma linha.
        // Se a usuária ainda enxerga o registro (vinculado a um processo visível
        // para ela), é falta de permissão; se não enxerga, não existe para ela.
        const { data: visivel } = await supabase
          .from('devedores')
          .select('id')
          .eq('id', id)
          .maybeSingle();

        if (visivel) {
          throw new AppError('Essa parte contrária foi cadastrada por outra usuária', 403);
        }
        throw new AppError('Parte contrária não encontrada', 404);
      }

      return res.json({
        message: 'Devedor atualizado com sucesso',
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

      const { error, count } = await supabase
        .from('devedores')
        .delete({ count: 'exact' })
        .eq('id', id);

      if (error) throw new AppError(error.message, 400);

      if (count === 0) {
        throw new AppError("Devedor não encontrado ou sem permissão para excluir", 404);
      }

      return res.json({ message: 'Devedor removido com sucesso' });
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }
}

export default new DevedorController();
