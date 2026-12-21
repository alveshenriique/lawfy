// DESCARTÁVEL. Só valida o harness do Vitest: prova que o runner carrega
// TypeScript e importa um módulo real de src. Será substituído pelos testes de
// verdade no Passo 1.
//
// devedorSchema foi escolhido por ser puro: importá-lo não lê .env, não cria
// cliente do Supabase e não abre conexão.
import { describe, it, expect } from 'vitest';
import { devedorSchema } from './schemas/devedorSchema';

describe('harness', () => {
  it('carrega TypeScript e importa um módulo real de src', () => {
    expect(devedorSchema).toBeDefined();
    expect(typeof devedorSchema.safeParse).toBe('function');
  });
});
