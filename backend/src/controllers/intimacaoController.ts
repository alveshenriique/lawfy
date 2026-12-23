import { Request, Response } from 'express';
import { createUserClient } from '../config/supabase';
import { AppError } from '../errors/appError';
import { criarPrazoSchema, listarIntimacoesSchema } from '../schemas/intimacaoSchema';
import { faixaDaPagina, fecharPagina } from '../utils/paginacao';
import {
  anosSemCoberturaForense, anosSemFeriadoNacional, calcularPrazo, janelaDoCalendario, montarNaoUteis, normalizarTribunal,
} from '../utils/prazo';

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

      // 1. A intimação e o tribunal dela. Se não for da usuária, o RLS não a
      //    enxerga e vira 404.
      const { data: intimacao, error: erroIntimacao } = await supabase
        .from('intimacao')
        .select('id, data_disponibilizacao, sigla_tribunal')
        .eq('id', params.id)
        .maybeSingle();

      if (erroIntimacao) throw new AppError(erroIntimacao.message, 400);
      if (!intimacao) throw new AppError('Intimação não encontrada', 404);
      if (!intimacao.data_disponibilizacao) {
        throw new AppError('A intimação não tem data de disponibilização; o prazo não pode ser calculado', 400);
      }

      // O calendário forense é o do tribunal da intimação: 'TJMG', 'TRF6' ou
      // null, que conta só com o nacional e deixa o prazo preliminar.
      const tribunal = normalizarTribunal(intimacao.sigla_tribunal);
      if (!tribunal) {
        // A sigla crua, para saber o que o DJEN manda de fato.
        console.warn(
          `[prazos] siglaTribunal sem calendário forense: ${JSON.stringify(intimacao.sigla_tribunal)}; `
          + `prazo preliminar, só com o nacional (intimação ${intimacao.id})`,
        );
      }

      // 2. Feriados confirmados na janela que o cálculo pode consultar, só os
      //    nacionais e os do tribunal: os outros não entram e não fazem a
      //    leitura crescer rumo ao corte de linhas. tribunal vem da lista
      //    fechada de normalizarTribunal. O filtro só limita o número de
      //    linhas lidas; montarNaoUteis descarta os outros tribunais de novo.
      const janela = janelaDoCalendario(intimacao.data_disponibilizacao, body.dias);
      const leitura = supabase
        .from('feriado')
        .select('data, abrangencia, tribunal, confirmado', { count: 'exact' })
        .eq('confirmado', true)
        .gte('data', janela.inicio)
        .lte('data', janela.fim);
      const { data: feriados, error: erroFeriados, count } = tribunal
        ? await leitura.or(`abrangencia.eq.nacional,tribunal.eq.${tribunal}`)
        : await leitura.eq('abrangencia', 'nacional');

      if (erroFeriados) throw new AppError(erroFeriados.message, 500);
      // Calendário cortado pelo limite de linhas daria um prazo errado sem aviso.
      if (count !== feriados.length) {
        throw new AppError('O calendário de feriados veio incompleto; o prazo não foi calculado', 500);
      }
      // 3. O cálculo, no domínio puro. Só é exato com o vencimento dentro da janela lida.
      const calculado = calcularPrazo(intimacao.data_disponibilizacao, body.dias, body.tipoContagem, montarNaoUteis(feriados, tribunal));
      if (calculado.dataVencimento > janela.fim) {
        throw new AppError('O vencimento passou da janela do calendário; o prazo não foi calculado', 500);
      }
      // Ano sem nenhum nacional confirmado é ano não cadastrado, não ano sem
      // feriado. Confere da disponibilização ao vencimento calculado, que é
      // exato. A semente vai até 2031; cada ano seguinte precisa estar
      // cadastrado antes de o primeiro prazo alcançá-lo (ver anosSemFeriadoNacional).
      const intervalo = { inicio: intimacao.data_disponibilizacao, fim: calculado.dataVencimento };
      const anosFaltando = anosSemFeriadoNacional(intervalo, feriados);
      if (anosFaltando.length) {
        throw new AppError(`Calendário de ${anosFaltando[0]} não cadastrado; o prazo não foi calculado`, 503);
      }

      // Confirmado só com o calendário oficial do tribunal em cada ano da
      // disponibilização ao vencimento. Forense descoberto não recusa: o prazo
      // já foi calculado com o nacional, que no máximo adianta o vencimento, e
      // fica preliminar.
      let calendarioConfirmado = false;
      if (tribunal) {
        const { data: cobertura, error: erroCobertura } = await supabase
          .from('calendario_cobertura')
          .select('tribunal, ano')
          .eq('tribunal', tribunal)
          .gte('ano', Number(intervalo.inicio.slice(0, 4)))
          .lte('ano', Number(intervalo.fim.slice(0, 4)));
        if (erroCobertura) throw new AppError(erroCobertura.message, 500);
        calendarioConfirmado = anosSemCoberturaForense(intervalo, tribunal, cobertura).length === 0;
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
          tribunal,
          calendario_confirmado: calendarioConfirmado,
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
