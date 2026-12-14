import { z } from 'zod';

export const processoSchema = z.object({
  tipo: z.enum(['judicial', 'extrajudicial']),
  status: z.enum(['ativo', 'arquivado', 'encerrado']),
  numero_processo: z.string().optional().nullable(),
  // "Observações sobre as partes": opcional; se preenchido, mínimo de 3 caracteres.
  nome_partes: z.string()
    .refine(v => v.trim() === '' || v.trim().length >= 3, "As observações devem ter no mínimo 3 caracteres")
    .optional()
    .nullable(),
  devedor_ids: z.array(z.number()).optional(),
  cliente_id: z.number({
    message: "Selecione um cliente",
  }).min(1, "Selecione um cliente"),
}).refine(data => {
  if (data.tipo === 'judicial' && !data.numero_processo) {
    return false;
  }
  return true;
}, {
  message: "O número do processo é obrigatório para processos judiciais",
  path: ["numero_processo"],
});

export type ProcessoFormData = z.infer<typeof processoSchema>;