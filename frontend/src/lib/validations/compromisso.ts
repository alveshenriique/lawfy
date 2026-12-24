import { z } from 'zod';
import { MSG_HORA_FINAL, MSG_HORA_INVALIDA, TIPOS_DE_COMPROMISSO } from '../../utils/compromisso';

// Form de compromisso. Espelha criarCompromissoSchema de
// backend/src/schemas/compromissoSchema.ts, com as mesmas regras e mensagens.
// Os campos chegam como texto do form; texto vazio é "sem valor" e sai como null,
// a forma que a API grava.
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const LEMBRETE_MAXIMO = 365;

const vazioComoNulo = (v: string) => (v === '' ? null : v);

const horaOpcional = z.string()
  .trim()
  .refine(v => v === '' || HORA.test(v), MSG_HORA_INVALIDA)
  .transform(vazioComoNulo);

const textoOpcional = (max: number, mensagem: string) => z.string().trim().max(max, mensagem).transform(vazioComoNulo);

// O id vem do value do select: vazio é sem vínculo.
const idDoVinculo = z.string()
  .trim()
  .refine(v => v === '' || /^[1-9]\d*$/.test(v), 'Vínculo inválido')
  .transform(v => (v === '' ? null : Number(v)));

const lembreteDias = z.string()
  .trim()
  .refine(v => v === '' || /^-?\d+$/.test(v), 'O lembrete deve ser um número inteiro de dias')
  .transform(v => (v === '' ? null : Number(v)))
  .pipe(z.number()
    .min(0, 'O lembrete não pode ser negativo')
    .max(LEMBRETE_MAXIMO, `O lembrete deve ser de no máximo ${LEMBRETE_MAXIMO} dias`)
    .nullable());

// As regras entre campos só rodam quando os campos delas passaram: hora fora do
// formato já tem a mensagem dela, sem a de ordem em dobro. Um erro em outro
// campo, como o título vazio, não esconde estas.
const semErroEm = (...campos: string[]) => ({
  when: (p: { issues: readonly { path?: readonly PropertyKey[] }[] }) =>
    !p.issues.some(i => campos.includes(String(i.path?.[0]))),
});

export const compromissoSchema = z.object({
  // Texto na entrada, para o form começar sem tipo escolhido.
  tipo: z.string().pipe(z.enum(TIPOS_DE_COMPROMISSO, { message: 'Escolha o tipo do compromisso' })),
  titulo: z.string().trim().min(1, 'Informe o título').max(200, 'O título deve ter no máximo 200 caracteres'),
  data: z.string()
    .trim()
    // abort: campo vazio dá só este erro, sem o do formato logo abaixo.
    .min(1, { message: 'Informe a data', abort: true })
    .pipe(z.iso.date('Data inválida, use AAAA-MM-DD')),
  horaInicio: horaOpcional,
  horaFim: horaOpcional,
  local: textoOpcional(300, 'O local deve ter no máximo 300 caracteres'),
  descricao: textoOpcional(2000, 'A descrição deve ter no máximo 2000 caracteres'),
  processoId: idDoVinculo,
  clienteId: idDoVinculo,
  lembreteDias,
})
  .refine(c => !c.horaInicio || !c.horaFim || c.horaFim >= c.horaInicio, {
    message: MSG_HORA_FINAL,
    path: ['horaFim'],
    ...semErroEm('horaInicio', 'horaFim'),
  })
  .refine(c => c.processoId === null || c.clienteId === null, {
    message: 'Vincule o compromisso a um processo ou a um cliente, não aos dois',
    path: ['clienteId'],
    ...semErroEm('processoId', 'clienteId'),
  });

export type CompromissoFormData = z.input<typeof compromissoSchema>;
export type CompromissoValidado = z.output<typeof compromissoSchema>;
export type CampoDoCompromisso = keyof CompromissoFormData;
