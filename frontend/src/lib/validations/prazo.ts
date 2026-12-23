import { z } from 'zod';
import { DIAS_MAXIMOS } from '../../utils/prazo';

// Form de abrir prazo. Os campos chegam como texto; os dias saem como número.
// Sem preset de tipo de prazo: dias, descrição e responsável são livres.
export const prazoSchema = z.object({
  dias: z.string()
    .trim()
    // abort: campo vazio dá só este erro, sem o do formato logo abaixo.
    .min(1, { message: 'Informe os dias do prazo', abort: true })
    .regex(/^\d+$/, 'Use um número inteiro de dias')
    .transform(Number)
    .pipe(z.number()
      .min(1, 'O prazo deve ter pelo menos 1 dia')
      .max(DIAS_MAXIMOS, `O prazo deve ter no máximo ${DIAS_MAXIMOS} dias`)),
  tipoContagem: z.enum(['uteis', 'corridos'], { message: 'Escolha a contagem em dias úteis ou corridos' }),
  descricao: z.string().trim().max(500, 'A descrição deve ter no máximo 500 caracteres'),
  responsavel: z.string().trim().max(200, 'O responsável deve ter no máximo 200 caracteres'),
});

export type PrazoFormData = z.input<typeof prazoSchema>;
export type PrazoValidado = z.output<typeof prazoSchema>;
