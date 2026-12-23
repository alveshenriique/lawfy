import { beforeEach, describe, expect, it, vi } from 'vitest';

const { patch, get } = vi.hoisted(() => ({ patch: vi.fn(), get: vi.fn() }));
vi.mock('./api', () => ({ api: { patch, get } }));

import { prazosService } from './prazos';

// O interceptor real com a flag está em api.test.ts; aqui, que a agenda a passa.
describe('prazosService', () => {
  beforeEach(() => {
    patch.mockReset().mockResolvedValue({ data: { id: 'p1' } });
    get.mockReset().mockResolvedValue({ data: { dados: [] } });
  });

  it('o PATCH de marcar pede para o interceptor não mostrar o toast global', async () => {
    await prazosService.atualizarStatus('p1', 'cumprido');
    expect(patch).toHaveBeenCalledWith('/prazos/p1', { status: 'cumprido' }, { semToastDeErro: true });
  });

  it('a listagem manda página, tamanho e situação', async () => {
    await prazosService.listar(2, 20, 'perdido');
    expect(get).toHaveBeenCalledWith('/prazos', { params: { pagina: 2, porPagina: 20, status: 'perdido' } });
  });
});
