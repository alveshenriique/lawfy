import { Request, Response } from 'express';
import { createUserClient } from '../config/supabase';
import { AppError } from '../errors/appError';
import { centavosParaReais, hojeEmSaoPaulo, reaisParaCentavos } from '../utils/financeiro';
import { lerTodas } from '../utils/paginacao';
import {
  EdicaoInvalidaError,
  planejarCascataDatas,
  planejarContrato,
  planejarReequilibrio,
  planejarReescalaPagas,
  planejarRecriacaoNaoPagas,
} from '../utils/planejamentoFinanceiro';

// Borda do financeiro: o banco guarda reais (numeric(10,2)) e datas 'YYYY-MM-DD'.
// Ao ler, valores viram centavos com reaisParaCentavos; os planejadores decidem
// valores e vencimentos em centavos; ao gravar, voltam com centavosParaReais.
// Os planos são sempre calculados ANTES de qualquer escrita, para uma edição
// inválida (EdicaoInvalidaError -> 400) não deixar nada gravado pela metade.

class FinanceiroController {

  async gerarContrato(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { processo_id, tipo, valor_total, descricao, numero_parcelas } = req.body;

      // Plano antes de gravar: rateio em centavos com resíduo na primeira e
      // vencimentos a partir de hoje em Brasília, com fim de mês ajustado.
      const plano = planejarContrato(reaisParaCentavos(valor_total), Number(numero_parcelas), hojeEmSaoPaulo());

      const { data: financeiro, error: finError } = await supabase
        .from('financeiro')
        .insert([{ 
          processo_id, 
          tipo, 
          valor_total: Number(valor_total), 
          descricao, 
          status: 'pendente', 
          user_id: req.user!.id 
        }])
        .select()
        .single();

      if (finError) throw new AppError(finError.message, 400);

      const parcelasParaInserir = plano.map((parcela) => ({
        financeiro_id: financeiro.id,
        valor_parcela: centavosParaReais(parcela.valorCentavos),
        data_vencimento: parcela.vencimento,
        pago: false,
        user_id: req.user!.id,
      }));

      const { error: parcError } = await supabase
        .from('parcelas')
        .insert(parcelasParaInserir);

      if (parcError) throw new AppError(parcError.message, 400);

      return res.status(201).json({
        message: 'Financeiro e parcelas gerados com sucesso',
        id_financeiro: financeiro.id
      });
    } catch (error: any) {
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }

  async listar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);

      // Todos os lançamentos, em leituras de 1000: uma leitura só viria cortada
      // no max rows do PostgREST, sem aviso, e o valor a receber sairia menor.
      // Lê por id crescente, para um lançamento criado no meio da leitura entrar
      // no fim sem deslocar as páginas já lidas, e devolve em id decrescente,
      // como sempre.
      const data = (await lerTodas<any>('lançamentos', (de, ate) => supabase
        .from('financeiro')
        .select('*, parcelas(*), processos(id, numero_processo, nome_partes, clientes(id, nome))')
        .order('id', { ascending: true })
        .range(de, ate))).reverse();

      const dataOrdenada = data.map(financeiro => ({
        ...financeiro,
        parcelas: (financeiro.parcelas ?? []).sort((a: any, b: any) => {
          if (a.pago !== b.pago) return a.pago ? 1 : -1;
          return new Date(a.data_vencimento).getTime() - new Date(b.data_vencimento).getTime();
        })
      }));

      return res.json(dataOrdenada);
    } catch (error: any) {
      return res.status(500).json({ erro: error.message });
    }
  }

  async editar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { id } = req.params;
      const { processo_id, tipo, valor_total, descricao, status, numero_parcelas } = req.body;

      // Guarda de entrada: sem ela, total <= 0 ou não numérico chegaria aos
      // planejadores como RangeError (500) em vez de dado inválido (400).
      const valorTotalNumero = Number(valor_total);
      if (valor_total === null || valor_total === undefined || valor_total === ''
        || !Number.isFinite(valorTotalNumero) || valorTotalNumero <= 0) {
        throw new AppError('O valor total deve ser um número maior que zero', 400);
      }
      const totalCentavos = reaisParaCentavos(valorTotalNumero);

      // 1. Lê as parcelas e calcula o plano, sem escrever nada ainda.
      const { data: parcelas } = await supabase
        .from('parcelas')
        .select('*')
        .eq('financeiro_id', id)
        .order('data_vencimento', { ascending: true })
        .order('id', { ascending: true });

      const pagas = (parcelas ?? []).filter((p: any) => p.pago);
      const naoPagas = (parcelas ?? []).filter((p: any) => !p.pago);
      const pagasCentavos = pagas.map((p: any) => reaisParaCentavos(p.valor_parcela));

      let novasParcelas: { valorCentavos: number; vencimento: string }[] = [];
      let reescaladas: number[] | null = null;
      let novasNaoPagas = 0;

      if (numero_parcelas) {
        novasNaoPagas = Number(numero_parcelas) - pagas.length;

        if (novasNaoPagas < 0) {
          throw new AppError('O número de parcelas não pode ser menor que as já pagas.', 400);
        }

        if (novasNaoPagas > 0) {
          // Trecho 2: saldo rateado entre as novas, vencendo a partir da última paga
          // (ou de hoje, sem nenhuma paga). Saldo negativo: EdicaoInvalidaError.
          const ultimaPagaVencimento = pagas.length > 0 ? pagas[pagas.length - 1].data_vencimento : null;
          novasParcelas = planejarRecriacaoNaoPagas(
            totalCentavos,
            pagasCentavos,
            novasNaoPagas,
            ultimaPagaVencimento,
            hojeEmSaoPaulo(),
          );
        } else if (pagas.length > 0) {
          // Trecho 3: todas pagas e o total mudou: reescala proporcional, soma exata.
          const somaPagas = pagasCentavos.reduce((acc: number, v: number) => acc + v, 0);
          if (somaPagas !== totalCentavos) {
            reescaladas = planejarReescalaPagas(pagasCentavos, totalCentavos);
          }
        }
      }

      // 2. Planos ok: agora grava.
      const { data, error } = await supabase
        .from('financeiro')
        .update({ processo_id, tipo, valor_total: centavosParaReais(totalCentavos), descricao, status })
        .eq('id', id)
        .select()
        .single();

      if (error) throw new AppError(error.message, 400);
      if (!data) throw new AppError('Registro não encontrado ou sem permissão', 404);

      if (numero_parcelas) {
        if (naoPagas.length > 0) {
          const { error: errDel } = await supabase
            .from('parcelas')
            .delete()
            .in('id', naoPagas.map((p: any) => p.id));
          if (errDel) throw new AppError(errDel.message, 400);
        }

        if (novasParcelas.length > 0) {
          const { error: errIns } = await supabase.from('parcelas').insert(
            novasParcelas.map((parcela) => ({
              financeiro_id: Number(id),
              valor_parcela: centavosParaReais(parcela.valorCentavos),
              data_vencimento: parcela.vencimento,
              pago: false,
              user_id: req.user!.id,
            })),
          );
          if (errIns) throw new AppError(errIns.message, 400);
        }

        if (reescaladas) {
          for (const [i, p] of pagas.entries()) {
            const { error: errUpd } = await supabase
              .from('parcelas')
              .update({ valor_parcela: centavosParaReais(reescaladas[i]) })
              .eq('id', p.id);
            if (errUpd) throw new AppError(errUpd.message, 400);
          }
        }
      }

      return res.json({
        message: 'Lançamento atualizado com sucesso',
        data,
      });
    } catch (error: any) {
      if (error instanceof EdicaoInvalidaError) {
        return res.status(400).json({ erro: error.message });
      }
      const statusCode = error instanceof AppError ? error.statusCode : 500;
      return res.status(statusCode).json({ erro: error.message });
    }
  }

  async quitarParcela(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { id } = req.params;
      const { pago, data_pagamento } = req.body;

      // Data de pagamento padrão: hoje em Brasília, não em UTC.
      const hoje = hojeEmSaoPaulo();

      const { data, error } = await supabase
        .from('parcelas')
        .update({
          pago: pago,
          data_pagamento: pago ? (data_pagamento ?? hoje) : null
        })
        .eq('id', id)
        .select()
        .single();

      if (error) throw new AppError(error.message, 400);
      if (!data) throw new AppError("Parcela não encontrada ou sem permissão", 404);

      const { data: parcelas, error: parcError } = await supabase
        .from('parcelas')
        .select('pago')
        .eq('financeiro_id', data.financeiro_id);

      if (parcError) throw new AppError(parcError.message, 400);

      const todasPagas = parcelas?.every(p => p.pago);
      const novoStatusFinanceiro = todasPagas ? 'pago' : 'pendente';

      await supabase
        .from('financeiro')
        .update({ status: novoStatusFinanceiro })
        .eq('id', data.financeiro_id);

      return res.json({
        message: pago ? 'Pagamento registrado com sucesso' : 'Pagamento desfeito com sucesso',
        data,
        financeiro_status: novoStatusFinanceiro
      });
    } catch (error: any) {
      return res.status(400).json({ erro: error.message });
    }
  }

  async editarParcela(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { id } = req.params;
      const { valor_parcela, data_vencimento, data_pagamento, recalcular_seguintes } = req.body;

      // 1. Busca dados da parcela e do financeiro pai
      const { data: atual, error: errBusca } = await supabase
        .from('parcelas')
        .select('*, financeiro(valor_total)')
        .eq('id', id)
        .single();

      if (errBusca || !atual) throw new AppError("Parcela não encontrada", 404);

      // Parcelas pagas só permitem editar a data de pagamento
      if (atual.pago) {
        // Parcela paga sem data de pagamento não tem mês: o vazio do formulário
        // não apaga a data dela.
        if (data_pagamento === '') throw new AppError('Informe a data de pagamento da parcela paga', 400);
        const { error } = await supabase
          .from('parcelas')
          .update({ data_pagamento: data_pagamento ?? atual.data_pagamento })
          .eq('id', id);

        if (error) throw new AppError(error.message, 400);
        return res.json({ message: 'Data de pagamento atualizada', reequilibrado: false });
      }

      // O valor realmente mudou? Comparado em centavos: o banco guarda 2 casas, e
      // o formulário devolve o mesmo valor; só a data mudando não reequilibra.
      const valorNovoCentavos = reaisParaCentavos(valor_parcela);
      const valorAlterado = reaisParaCentavos(atual.valor_parcela) !== valorNovoCentavos;

      // 2. Calcula TODOS os planos antes de gravar qualquer coisa.

      // Trecho 4, reequilíbrio: o que sobra do contrato depois das pagas e da
      // editada é rateado entre as outras abertas (resíduo na primeira).
      let ajustes: { id: number; valorCentavos: number }[] = [];
      if (valorAlterado) {
        const { data: todas, error: errTodas } = await supabase
          .from('parcelas')
          .select('id, valor_parcela, pago, data_vencimento')
          .eq('financeiro_id', atual.financeiro_id)
          .order('data_vencimento', { ascending: true })
          .order('id', { ascending: true });

        if (errTodas || !todas) throw new AppError("Erro ao buscar parcelas para reequilíbrio", 400);

        const somaPagasSemEditada = todas
          .filter(p => p.pago && p.id !== Number(id))
          .reduce((acc, p) => acc + reaisParaCentavos(p.valor_parcela), 0);
        const parcelasParaAjustar = todas.filter(p => !p.pago && p.id !== Number(id));

        const novos = planejarReequilibrio(
          reaisParaCentavos(atual.financeiro.valor_total),
          somaPagasSemEditada,
          valorNovoCentavos,
          parcelasParaAjustar.length,
        );
        ajustes = parcelasParaAjustar.map((p, i) => ({ id: p.id, valorCentavos: novos[i] }));
      }

      // Trecho 5, cascata de datas: só quando pedido explicitamente. As seguintes
      // (não pagas, vencimento estritamente posterior à nova data da âncora) vencem
      // uma por mês a partir da âncora, com o fim de mês ajustado. Não toca pagas,
      // nem anteriores/iguais à âncora, nem valores.
      let cascata: { id: number; vencimento: string }[] = [];
      if (recalcular_seguintes === true) {
        const { data: seguintes, error: errSeguintes } = await supabase
          .from('parcelas')
          .select('id, data_vencimento')
          .eq('financeiro_id', atual.financeiro_id)
          .eq('pago', false)
          .gt('data_vencimento', data_vencimento)
          .neq('id', Number(id))
          .order('data_vencimento', { ascending: true })
          .order('id', { ascending: true });

        if (errSeguintes) throw new AppError("Erro ao buscar parcelas seguintes para recalcular", 400);

        const datas = planejarCascataDatas(data_vencimento, (seguintes ?? []).length);
        cascata = (seguintes ?? []).map((p, i) => ({ id: p.id, vencimento: datas[i] }));
      }

      // 3. Planos ok: grava a editada, as ajustadas e as datas da cascata.
      const { error: errEditada } = await supabase
        .from('parcelas')
        .update({ valor_parcela: centavosParaReais(valorNovoCentavos), data_vencimento })
        .eq('id', id);
      if (errEditada) throw new AppError(errEditada.message, 400);

      for (const ajuste of ajustes) {
        const { error: errAjuste } = await supabase
          .from('parcelas')
          .update({ valor_parcela: centavosParaReais(ajuste.valorCentavos) })
          .eq('id', ajuste.id);
        if (errAjuste) throw new AppError(errAjuste.message, 400);
      }

      for (const item of cascata) {
        const { error: errCascata } = await supabase
          .from('parcelas')
          .update({ data_vencimento: item.vencimento })
          .eq('id', item.id);
        if (errCascata) throw new AppError(errCascata.message, 400);
      }
      const recalculadas = cascata.length;

      return res.json({
        message: valorAlterado ? 'Parcela e saldo atualizados' : 'Data da parcela atualizada',
        reequilibrado: valorAlterado,
        recalculadas,
      });
    } catch (error: any) {
      if (error instanceof EdicaoInvalidaError) {
        return res.status(400).json({ erro: error.message });
      }
      const statusCode = error instanceof AppError ? error.statusCode : 400;
      return res.status(statusCode).json({ erro: error.message });
    }
  }

  async remover(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      const { id } = req.params;

      const { error } = await supabase
        .from('financeiro')
        .delete()
        .eq('id', id);

      if (error) throw new AppError(error.message, 400);

      return res.json({ message: 'Registro financeiro removido com sucesso' });
    } catch (error: any) {
      return res.status(400).json({ erro: error.message });
    }
  }
}

export default new FinanceiroController();