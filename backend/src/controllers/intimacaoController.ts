import { Request, Response } from 'express';
import { createUserClient } from '../config/supabase';
import { AppError } from '../errors/appError';
import { criarPrazoSchema, listarIntimacoesSchema } from '../schemas/intimacaoSchema';
import { faixaDaPagina, fecharPagina } from '../utils/paginacao';
import { anosSemFeriadoNacional, calcularPrazo, janelaDoCalendario, montarNaoUteis, normalizarUf } from '../utils/prazo';

// Intimações e abertura de prazo. Tudo pelo cliente com o JWT da usuária: o RLS
// de intimacao e prazo (migrations 006 e 007) limita cada uma às intimações das
// próprias OABs. raw, o item cru do DJEN, fica fora da listagem.
const CAMPOS_DA_LISTAGEM = `
  id, oab_id, numero_processo, numero_processo_mascara, sigla_tribunal, nome_orgao,
  tipo_comunicacao, tipo_documento, nome_classe, data_disponibilizacao, texto, link,
  processo_id, processos(id, numero_processo, clientes(nome)),
  prazos:prazo(id, descricao, dias, tipo_contagem, data_inicio, data_fim, status, responsavel)
`;

class IntimacaoController {

  async listar(req: Request, res: Response) {
    try {
      const supabase = createUserClient(req.token!);
      // A rota já validou; o parse aqui só aplica os padrões e a conversão de tipo.
      const { query } = listarIntimacoesSchema.parse({ query: req.query });

      const { data, error } = await supabase
        .from('intimacao')
        .select(CAMPOS_DA_LISTAGEM)
        .order('data_disponibilizacao', { ascending: false, nullsFirst: false })
        .order('id', { ascending: true })
        .range(...faixaDaPagina(query));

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

      // 1. A intimação e a UF da OAB dela. Se não for da usuária, o RLS não a
      //    enxerga e vira 404.
      const { data: intimacao, error: erroIntimacao } = await supabase
        .from('intimacao')
        .select('id, data_disponibilizacao, oab_monitorada(uf_oab)')
        .eq('id', params.id)
        .maybeSingle();

      if (erroIntimacao) throw new AppError(erroIntimacao.message, 400);
      if (!intimacao) throw new AppError('Intimação não encontrada', 404);
      if (!intimacao.data_disponibilizacao) {
        throw new AppError('A intimação não tem data de disponibilização; o prazo não pode ser calculado', 400);
      }

      // Escopo do v1: a UF do calendário é a da OAB. O certo é a do tribunal da
      // intimação, que fica para o trabalho de forense por tribunal. Hoje só os
      // feriados nacionais estão confirmados, e eles não dependem de UF, então
      // nenhum prazo muda por isso.
      // A uf_oab é digitada pela usuária e a tabela não valida o formato.
      const uf = normalizarUf((intimacao.oab_monitorada as unknown as { uf_oab: string | null }).uf_oab);
      if (!uf) {
        throw new AppError('A UF da OAB desta intimação é inválida; corrija o cadastro da OAB para calcular o prazo', 400);
      }

      // 2. Feriados confirmados na janela que o cálculo pode consultar, só os
      //    nacionais e os da UF: os das outras UFs não entram e não fazem a
      //    leitura crescer rumo ao corte de linhas. uf já validada contra as 27.
      //    Sem teste próprio: montarNaoUteis também descarta as outras UFs.
      //    O filtro só limita o número de linhas lidas.
      const janela = janelaDoCalendario(intimacao.data_disponibilizacao, body.dias);
      const { data: feriados, error: erroFeriados, count } = await supabase
        .from('feriado')
        .select('data, abrangencia, uf, confirmado', { count: 'exact' })
        .eq('confirmado', true)
        .or(`uf.is.null,uf.eq.${uf}`)
        .gte('data', janela.inicio)
        .lte('data', janela.fim);

      if (erroFeriados) throw new AppError(erroFeriados.message, 500);
      // Calendário cortado pelo limite de linhas daria um prazo errado sem aviso.
      if (count !== feriados.length) {
        throw new AppError('O calendário de feriados veio incompleto; o prazo não foi calculado', 500);
      }
      // 3. O cálculo, no domínio puro. Só é exato com o vencimento dentro da janela lida.
      const calculado = calcularPrazo(intimacao.data_disponibilizacao, body.dias, body.tipoContagem, montarNaoUteis(feriados, uf));
      if (calculado.dataVencimento > janela.fim) {
        throw new AppError('O vencimento passou da janela do calendário; o prazo não foi calculado', 500);
      }
      // Ano sem nenhum nacional confirmado é ano não cadastrado, não ano sem
      // feriado. Confere da disponibilização ao vencimento calculado, que é
      // exato. A semente vai até 2031; cada ano seguinte precisa estar
      // cadastrado antes de o primeiro prazo alcançá-lo (ver anosSemFeriadoNacional).
      const anosFaltando = anosSemFeriadoNacional(
        { inicio: intimacao.data_disponibilizacao, fim: calculado.dataVencimento },
        feriados,
      );
      if (anosFaltando.length) {
        throw new AppError(`Calendário de ${anosFaltando[0]} não cadastrado; o prazo não foi calculado`, 503);
      }

      // 4. Grava. O WITH CHECK do RLS confere de novo que a intimação é da usuária.
      const { data: prazo, error: erroPrazo } = await supabase
        .from('prazo')
        .insert([{
          intimacao_id: intimacao.id,
          descricao: body.descricao,
          responsavel: body.responsavel,
          dias: body.dias,
          tipo_contagem: body.tipoContagem,
          data_inicio: calculado.dataInicio,
          data_fim: calculado.dataVencimento,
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
