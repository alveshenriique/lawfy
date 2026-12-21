import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { adminParaConferencia, adminParaLimpeza, clienteComo, cpfAleatorio, type Sessao } from './helpers';
import { MARCADOR, USUARIA_A, USUARIA_B, senhaDeTeste } from './usuarias';

// Compartilhamento de clientes (cliente_permissoes).
//
// O compartilhamento LEGÍTIMO é feito pelo admin chamando a RPC
// compartilhar_cliente, como o compartilhamentoController faz depois de conferir
// que quem pede é a dona. As tentativas de ABUSO são feitas pelo cliente da B,
// simulando uma usuária que chama a API do Supabase direto, sem o backend.
//
// Cada teste monta o próprio estado: o beforeEach zera as permissões de X e Y.

describe('compartilhamento de clientes', () => {
  let a: Sessao;
  let b: Sessao;
  const ids = { x: 0, processoX: 0, y: 0 };

  // ── Utilitários (admin só arranja e confere; tentativas são da B) ───────────

  const compartilharPeloAdmin = async (clienteId: number, userIds: string[]) => {
    const { error } = await adminParaConferencia.rpc('compartilhar_cliente', {
      p_cliente_id: clienteId,
      p_user_ids: userIds,
    });
    if (error) throw new Error(`compartilhar pelo admin: ${error.message}`);
  };

  // Mesmo caminho do DELETE /clientes/:id/compartilhamento.
  const descompartilharPeloAdmin = async (clienteId: number) => {
    const { error } = await adminParaConferencia.from('cliente_permissoes').delete().eq('cliente_id', clienteId);
    if (error) throw new Error(`descompartilhar pelo admin: ${error.message}`);
  };

  const permissoesReais = async (clienteId: number) =>
    ((await adminParaConferencia.from('cliente_permissoes').select('user_id').eq('cliente_id', clienteId)).data ?? [])
      .map((p) => p.user_id);

  const bEnxerga = async (tabela: 'clientes' | 'processos', id: number) => {
    const { data, error } = await b.db.from(tabela).select('id').eq('id', id);
    if (error) throw new Error(`select da B em ${tabela}: ${error.message}`);
    return (data ?? []).length === 1;
  };

  // ── Semeadura e limpeza ─────────────────────────────────────────────────────

  beforeAll(async () => {
    const senha = senhaDeTeste();
    a = await clienteComo(USUARIA_A, senha);
    b = await clienteComo(USUARIA_B, senha);

    const semearCliente = async (rotulo: string) => {
      const { data, error } = await a.db
        .from('clientes')
        .insert([{ nome: `${MARCADOR} ${rotulo}`, cpf_cnpj: cpfAleatorio(), user_id: a.userId }])
        .select()
        .single();
      if (error) throw new Error(`semear ${rotulo}: ${error.message}`);
      return data.id as number;
    };

    ids.x = await semearCliente('cliente X da A (compartilhável)');
    ids.y = await semearCliente('cliente Y da A (nunca compartilhado)');

    const { data: processo, error: eProc } = await a.db.rpc('criar_processo_com_devedores', {
      p_cliente_id: ids.x,
      p_nome_partes: `${MARCADOR} processo do cliente X`,
    });
    if (eProc) throw new Error(`semear processo de X: ${eProc.message}`);
    ids.processoX = processo.id;
  });

  beforeEach(async () => {
    await descompartilharPeloAdmin(ids.x);
    await descompartilharPeloAdmin(ids.y);
    // Pré-condição de todo teste: a B não enxerga nada da A.
    expect(await bEnxerga('clientes', ids.x)).toBe(false);
    expect(await bEnxerga('processos', ids.processoX)).toBe(false);
    expect(await bEnxerga('clientes', ids.y)).toBe(false);
  });

  afterAll(async () => {
    // Inclui o que as tentativas de escalação tenham gravado por causa do furo.
    const clientes = [ids.x, ids.y].filter(Boolean);
    if (clientes.length === 0) return;
    await adminParaLimpeza.from('cliente_permissoes').delete().in('cliente_id', clientes);
    await adminParaLimpeza.from('processos').delete().in('cliente_id', clientes).like('nome_partes', `${MARCADOR}%`);
    await adminParaLimpeza.from('clientes').delete().in('id', clientes).like('nome', `${MARCADOR}%`);
  });

  // ── Positivos: o fluxo legítimo funciona ────────────────────────────────────

  describe('fluxo legítimo', () => {
    it('depois que o admin compartilha X com a B, a B enxerga X e o processo dele', async () => {
      // Arrange: beforeEach deixou X sem permissões

      // Act
      await compartilharPeloAdmin(ids.x, [b.userId]);

      // Assert
      expect(await permissoesReais(ids.x)).toEqual([b.userId]);
      expect(await bEnxerga('clientes', ids.x)).toBe(true);
      expect(await bEnxerga('processos', ids.processoX)).toBe(true);
    });

    it('com X compartilhado, a B continua sem enxergar Y', async () => {
      // Arrange
      await compartilharPeloAdmin(ids.x, [b.userId]);

      // Act
      const { data, error } = await b.db.from('clientes').select('id');

      // Assert
      expect(error).toBeNull();
      const vistos = (data ?? []).map((c) => c.id);
      expect(vistos).toContain(ids.x);
      expect(vistos).not.toContain(ids.y);
    });

    it('depois que o admin descompartilha X, a B deixa de enxergar X e o processo dele', async () => {
      // Arrange
      await compartilharPeloAdmin(ids.x, [b.userId]);
      expect(await bEnxerga('clientes', ids.x)).toBe(true);

      // Act
      await descompartilharPeloAdmin(ids.x);

      // Assert
      expect(await permissoesReais(ids.x)).toEqual([]);
      expect(await bEnxerga('clientes', ids.x)).toBe(false);
      expect(await bEnxerga('processos', ids.processoX)).toBe(false);
    });
  });

  // ── Escalação: a B tenta se dar acesso sozinha ──────────────────────────────
  // O que conta é o estado real (admin) e o que a B passa a enxergar, não o
  // formato do erro: qualquer correção que impeça o acesso faz o teste passar.

  describe('escalação pela própria B, deve ser recusada', () => {
    it('B chama rpc compartilhar_cliente para se autoconceder o cliente Y da A', async () => {
      // Arrange: beforeEach deixou Y sem permissões

      // Act
      const { error } = await b.db.rpc('compartilhar_cliente', {
        p_cliente_id: ids.y,
        p_user_ids: [b.userId],
      });

      // Assert: soft, para a saída mostrar o estrago inteiro quando falhar
      expect.soft(await permissoesReais(ids.y), 'permissões reais de Y').toEqual([]);
      expect.soft(await bEnxerga('clientes', ids.y), 'B enxerga Y').toBe(false);
      expect.soft(error, 'erro devolvido à B').not.toBeNull();
    });

    it('B insere direto em cliente_permissoes uma linha para o cliente Y da A', async () => {
      // Arrange: beforeEach deixou Y sem permissões

      // Act
      const { error } = await b.db
        .from('cliente_permissoes')
        .insert([{ cliente_id: ids.y, user_id: b.userId }]);

      // Assert: soft, para a saída mostrar o estrago inteiro quando falhar
      expect.soft(await permissoesReais(ids.y), 'permissões reais de Y').toEqual([]);
      expect.soft(await bEnxerga('clientes', ids.y), 'B enxerga Y').toBe(false);
      expect.soft(error, 'erro devolvido à B').not.toBeNull();
    });

    it('B, tendo recebido X, troca a própria permissão para apontar para o cliente Y da A', async () => {
      // Arrange: compartilhamento legítimo de X com a B
      await compartilharPeloAdmin(ids.x, [b.userId]);
      expect(await bEnxerga('clientes', ids.x)).toBe(true);

      // Act
      await b.db
        .from('cliente_permissoes')
        .update({ cliente_id: ids.y })
        .eq('cliente_id', ids.x)
        .eq('user_id', b.userId);

      // Assert: Y continua sem permissões e a B não o enxerga
      expect.soft(await permissoesReais(ids.y), 'permissões reais de Y').toEqual([]);
      expect.soft(await bEnxerga('clientes', ids.y), 'B enxerga Y').toBe(false);
    });
  });
});
