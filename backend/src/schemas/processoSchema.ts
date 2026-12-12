import { z } from 'zod';

export const processoSchema = z.object({
  body: z.object({
    numero_processo: z.string().min(5, "O número do processo deve ser válido").optional().nullable(),
    // Campo legado: opcional. Se vier preenchido, continua exigindo 3 caracteres.
    nome_partes: z.string().min(3, "Informe o nome das partes envolvidas").optional().nullable(),
    cliente_id: z.number().int().positive("ID do cliente inválido"),
    tipo: z.enum(['judicial', 'extrajudicial']).default('extrajudicial'),
    status: z.enum(['ativo', 'arquivado', 'encerrado']).default('ativo'),
    // Devedores a vincular ao processo. Ausente: os vínculos não são tocados.
    // Lista vazia: o processo fica sem devedores.
    devedor_ids: z.array(z.number().int().positive("ID de devedor inválido")).optional(),
  })
});