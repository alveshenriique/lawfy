import { describe, expect, it } from 'vitest';
import { prazoSchema } from './prazo';
import { DIAS_MAXIMOS } from '../../utils/prazo';

const valido = { dias: '15', tipoContagem: 'uteis', descricao: '', responsavel: '' } as const;

function errosDe(entrada: Record<string, unknown>) {
  const r = prazoSchema.safeParse(entrada);
  return r.success ? {} : Object.fromEntries(r.error.issues.map(i => [i.path[0], i.message]));
}

describe('prazoSchema', () => {
  it('converte os dias para número e apara os textos', () => {
    expect(prazoSchema.parse({ dias: ' 15 ', tipoContagem: 'corridos', descricao: '  Contestação ', responsavel: ' Ana ' }))
      .toEqual({ dias: 15, tipoContagem: 'corridos', descricao: 'Contestação', responsavel: 'Ana' });
  });

  it.each([
    { dias: '1', esperado: 1 },
    { dias: String(DIAS_MAXIMOS), esperado: DIAS_MAXIMOS },
    { dias: '007', esperado: 7 },
  ])('aceita $dias', ({ dias, esperado }) => {
    expect(prazoSchema.parse({ ...valido, dias }).dias).toBe(esperado);
  });

  it.each([
    { dias: '', mensagem: 'Informe os dias do prazo' },
    { dias: '   ', mensagem: 'Informe os dias do prazo' },
    { dias: '0', mensagem: 'O prazo deve ter pelo menos 1 dia' },
    { dias: String(DIAS_MAXIMOS + 1), mensagem: `O prazo deve ter no máximo ${DIAS_MAXIMOS} dias` },
    { dias: '99999999999999999999', mensagem: `O prazo deve ter no máximo ${DIAS_MAXIMOS} dias` },
    { dias: '-5', mensagem: 'Use um número inteiro de dias' },
    { dias: '1.5', mensagem: 'Use um número inteiro de dias' },
    { dias: '1,5', mensagem: 'Use um número inteiro de dias' },
    { dias: '1e3', mensagem: 'Use um número inteiro de dias' },
    { dias: 'quinze', mensagem: 'Use um número inteiro de dias' },
  ])('recusa dias "$dias"', ({ dias, mensagem }) => {
    expect(errosDe({ ...valido, dias })).toEqual({ dias: mensagem });
  });

  it('recusa contagem fora de úteis e corridos', () => {
    expect(errosDe({ ...valido, tipoContagem: 'semanas' }))
      .toEqual({ tipoContagem: 'Escolha a contagem em dias úteis ou corridos' });
  });

  it('descrição até 500 e responsável até 200 caracteres, contados depois de aparar', () => {
    expect(errosDe({ ...valido, descricao: 'a'.repeat(500), responsavel: 'b'.repeat(200) })).toEqual({});
    expect(errosDe({ ...valido, descricao: ` ${'a'.repeat(500)} ` })).toEqual({});
    expect(errosDe({ ...valido, descricao: 'a'.repeat(501), responsavel: 'b'.repeat(201) })).toEqual({
      descricao: 'A descrição deve ter no máximo 500 caracteres',
      responsavel: 'O responsável deve ter no máximo 200 caracteres',
    });
  });
});
