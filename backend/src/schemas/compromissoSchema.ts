import { z } from 'zod';
import { somarDias } from '../utils/financeiro';
import { dataDeEntrada } from './dataSchema';

// Compromissos da agenda (migration 009). data é 'YYYY-MM-DD' de dia
// existente, com o ano de 1900 a 2100 (dataSchema); horas são 'HH:MM' de 00:00
// a 23:59. O banco confere o formato, pela coluna date, e as horas, pelas
// CHECK. Os corpos são estritos: chave desconhecida, como processo_id em vez
// de processoId, é recusada em vez de descartada.
export const TIPOS_DE_COMPROMISSO = ['audiencia', 'reuniao', 'pericia', 'sustentacao', 'outro'] as const;

// A agenda carrega um mês, que na grade chega a seis semanas, ou a lista dos
// próximos dias. O teto mantém a leitura longe do corte de 1000 linhas do
// PostgREST sem precisar de paginação.
export const PERIODO_MAXIMO_DIAS = 92;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

const tipo = z.enum(TIPOS_DE_COMPROMISSO);
const titulo = z.string().trim().min(1, 'Informe o título').max(200);
const data = dataDeEntrada('Data');
const hora = z.string().regex(HORA, 'Hora inválida, use HH:MM');
const textoOpcional = (max: number) => z.string().trim().max(max).nullable().optional();
const idDoVinculo = z.number().int().positive();
const lembreteDias = z.number().int('O lembrete deve ser um número inteiro de dias')
  .min(0, 'O lembrete não pode ser negativo').max(365, 'O lembrete deve ser de no máximo 365 dias');

const idDoCompromisso = z.object({
  id: z.uuid('ID do compromisso inválido'),
});

// Comuns a criar e a editar: as horas em ordem, quando vêm as duas, e no máximo
// um vínculo, processo ou cliente.
type ParDeHoras = { horaInicio?: string | null; horaFim?: string | null };
type Vinculo = { processoId?: number | null; clienteId?: number | null };

const horasEmOrdem = (c: ParDeHoras) => !c.horaInicio || !c.horaFim || c.horaFim >= c.horaInicio;
const umVinculoSo = (c: Vinculo) => c.processoId == null || c.clienteId == null;
// O Zod 4 roda o refine mesmo quando um campo já falhou no formato. when o
// limita ao corpo sem erro: evita a mensagem em dobro e o somarDias com data
// inexistente, que lança.
const semErroAntes = { when: (p: { issues: readonly unknown[] }) => p.issues.length === 0 };
const MSG_HORAS = { message: 'A hora final deve ser igual ou posterior à inicial', path: ['horaFim'], ...semErroAntes };
const MSG_VINCULO = { message: 'Vincule o compromisso a um processo ou a um cliente, não aos dois', path: ['clienteId'], ...semErroAntes };

export const criarCompromissoSchema = z.object({
  body: z.strictObject({
    tipo,
    titulo,
    data,
    horaInicio: hora.nullable().optional(),
    horaFim: hora.nullable().optional(),
    local: textoOpcional(300),
    descricao: textoOpcional(2000),
    processoId: idDoVinculo.nullable().optional(),
    clienteId: idDoVinculo.nullable().optional(),
    lembreteDias: lembreteDias.nullable().optional(),
  })
    .refine(horasEmOrdem, MSG_HORAS)
    .refine(umVinculoSo, MSG_VINCULO),
});

// inicio e fim obrigatórios, as duas pontas incluídas.
export const listarCompromissosSchema = z.object({
  query: z.object({
    inicio: dataDeEntrada('Data inicial'),
    fim: dataDeEntrada('Data final'),
  })
    .refine((q) => q.inicio <= q.fim, {
      message: 'A data inicial deve ser igual ou anterior à final',
      path: ['fim'],
      ...semErroAntes,
    })
    .refine((q) => q.fim <= somarDias(q.inicio, PERIODO_MAXIMO_DIAS - 1), {
      message: `O período deve ter no máximo ${PERIODO_MAXIMO_DIAS} dias`,
      path: ['fim'],
      ...semErroAntes,
    }),
});

// PATCH: só os campos enviados mudam. Os opcionais aceitam null, para apagar.
// O par de horas e o vínculo são conferidos aqui quando vêm no mesmo corpo; com
// o valor que já está gravado, quem confere é a CHECK do banco.
export const atualizarCompromissoSchema = z.object({
  params: idDoCompromisso,
  body: z.strictObject({
    tipo: tipo.optional(),
    titulo: titulo.optional(),
    data: data.optional(),
    horaInicio: hora.nullable().optional(),
    horaFim: hora.nullable().optional(),
    local: textoOpcional(300),
    descricao: textoOpcional(2000),
    processoId: idDoVinculo.nullable().optional(),
    clienteId: idDoVinculo.nullable().optional(),
    lembreteDias: lembreteDias.nullable().optional(),
  })
    .refine((c) => Object.values(c).some((v) => v !== undefined), { message: 'Nada para atualizar no compromisso', ...semErroAntes })
    .refine(horasEmOrdem, MSG_HORAS)
    .refine(umVinculoSo, MSG_VINCULO),
});

export const removerCompromissoSchema = z.object({
  params: idDoCompromisso,
});
