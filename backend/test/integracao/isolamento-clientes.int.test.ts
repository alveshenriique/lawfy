import { afterAll, describe, expect, it } from 'vitest';
import { adminParaLimpeza, clienteComo, cpfAleatorio } from './helpers';
import { MARCADOR, USUARIA_A, USUARIA_B, senhaDeTeste } from './usuarias';

describe('isolamento de clientes por usuária (RLS)', () => {
  const semeados: number[] = [];

  afterAll(async () => {
    if (semeados.length === 0) return;
    const { error } = await adminParaLimpeza.from('clientes').delete().in('id', semeados);
    if (error) throw new Error(`limpeza falhou: ${error.message}`);
  });

  it('a usuária B não enxerga o cliente cadastrado pela usuária A', async () => {
    // Arrange: A cadastra um cliente como o app faz (cliente dela, user_id dela)
    const senha = senhaDeTeste();
    const a = await clienteComo(USUARIA_A, senha);
    const b = await clienteComo(USUARIA_B, senha);

    const { data: doA, error: erroInsert } = await a.db
      .from('clientes')
      .insert([{ nome: `${MARCADOR} cliente da A`, cpf_cnpj: cpfAleatorio(), user_id: a.userId }])
      .select()
      .single();
    expect(erroInsert).toBeNull();
    semeados.push(doA!.id);

    // Pré-condição: a própria A enxerga o cliente, senão o teste passaria à toa
    const { data: vistosPelaA } = await a.db.from('clientes').select('id').eq('id', doA!.id);
    expect(vistosPelaA).toEqual([{ id: doA!.id }]);

    // Act: B lista os clientes, como o GET /clientes faz
    const { data: vistosPelaB, error: erroSelect } = await b.db.from('clientes').select('id');

    // Assert
    expect(erroSelect).toBeNull();
    expect(vistosPelaB!.map((c) => c.id)).not.toContain(doA!.id);
  });
});
