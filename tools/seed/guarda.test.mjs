import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { exigirLawfyTest, REF_LAWFY_TEST, REF_PRODUCAO } from './guarda.mjs';
import { semear } from './semear.mjs';

// Offline: a guarda roda antes de criar o cliente. O fetch deste processo
// falha o teste se alguém o chamar.

const TESTE = `https://${REF_LAWFY_TEST}.supabase.co`;
const PRODUCAO = `https://${REF_PRODUCAO}.supabase.co`;
const CHAVE = 'chave-que-nao-pode-vazar';
const SENHA = 'senha-de-teste-123';
const ambiente = (url, extra = {}) => ({
  LAWFY_TEST_SUPABASE_URL: url, LAWFY_TEST_SUPABASE_KEY: CHAVE, LAWFY_TEST_SEED_SENHA: SENHA, ...extra,
});

const recusa = (url) => {
  try {
    exigirLawfyTest(url);
  } catch (erro) {
    expect(erro.message).toMatch(/^\[guarda\] ABORTADO/);
    return erro.message;
  }
  throw new Error(`esperava recusa para ${url}`);
};

describe('exigirLawfyTest', () => {
  it('aceita a URL do lawfy-test, com ou sem a barra final, e devolve a canônica', () => {
    expect(exigirLawfyTest(TESTE)).toBe(TESTE);
    expect(exigirLawfyTest(`${TESTE}/`)).toBe(TESTE);
    expect(exigirLawfyTest(TESTE.toUpperCase().replace('HTTPS', 'https'))).toBe(TESTE);
  });

  it('recusa a produção com mensagem própria, em qualquer forma', () => {
    for (const url of [PRODUCAO, `${PRODUCAO}/`, `${PRODUCAO}/rest/v1`, `http://${REF_PRODUCAO}.supabase.co`,
      `https://${REF_PRODUCAO}.supabase.co:443`, `https://db.${REF_PRODUCAO}.supabase.co`]) {
      expect(recusa(url)).toContain('PRODUÇÃO');
    }
  });

  it('recusa vazia, ausente ou inválida', () => {
    for (const url of [undefined, null, '', '   ', 'lawfy-test', `${REF_LAWFY_TEST}.supabase.co`]) {
      expect(recusa(url)).toContain('vazia ou inválida');
    }
  });

  it('recusa qualquer outro alvo, mesmo que contenha o ref do lawfy-test', () => {
    for (const url of [
      'https://abcdefghijklmnopqrst.supabase.co',
      `https://${REF_LAWFY_TEST}.supabase.co.evil.example`,
      `https://${REF_LAWFY_TEST}.supabase.co.`,
      `https://evil.example/${REF_LAWFY_TEST}.supabase.co`,
      `https://evil.example?${REF_LAWFY_TEST}.supabase.co`,
      `https://x.${REF_LAWFY_TEST}.supabase.co`,
      `https://${REF_LAWFY_TEST}.supabase.com`,
      'http://localhost:54321',
    ]) {
      expect(recusa(url)).not.toContain('PRODUÇÃO');
    }
  });

  it('recusa o host certo com qualquer desvio: http, porta, credencial, caminho, query, fragmento', () => {
    for (const url of [
      `http://${REF_LAWFY_TEST}.supabase.co`,
      `${TESTE}:8443`,
      `https://user:pass@${REF_LAWFY_TEST}.supabase.co`,
      `https://user@${REF_LAWFY_TEST}.supabase.co`,
      `${TESTE}/rest/v1`,
      `${TESTE}/?apikey=x`,
      `${TESTE}#x`,
    ]) {
      recusa(url);
    }
  });

  it('a recusa nomeia o host recebido, nunca a URL inteira', () => {
    const mensagem = recusa(`https://user:${CHAVE}@outro.example/caminho`);
    expect(mensagem).toContain('outro.example');
    expect(mensagem).not.toContain(CHAVE);
  });
});

describe('semear: a guarda vem antes de qualquer conexão', () => {
  afterEach(() => vi.unstubAllGlobals());

  const semRede = () => {
    const fetch = vi.fn(() => { throw new Error('TESTE: rede cortada'); });
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('com a URL da produção, recusa sem criar o cliente nem tocar na rede', async () => {
    const fetch = semRede();
    const criarCliente = vi.fn(createClient);
    await expect(semear({ env: ambiente(PRODUCAO), criarCliente, log: () => {} })).rejects.toThrow('PRODUÇÃO');
    expect(criarCliente).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('com outra URL, recusa sem criar o cliente nem tocar na rede', async () => {
    const fetch = semRede();
    const criarCliente = vi.fn(createClient);
    await expect(semear({ env: ambiente('https://abcdefghijklmnopqrst.supabase.co'), criarCliente, log: () => {} }))
      .rejects.toThrow('[guarda] ABORTADO');
    expect(criarCliente).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sem a chave ou sem a senha, recusa antes de criar o cliente', async () => {
    const criarCliente = vi.fn();
    await expect(semear({ env: ambiente(TESTE, { LAWFY_TEST_SUPABASE_KEY: '' }), criarCliente }))
      .rejects.toThrow('LAWFY_TEST_SUPABASE_KEY');
    await expect(semear({ env: ambiente(TESTE, { LAWFY_TEST_SEED_SENHA: undefined }), criarCliente }))
      .rejects.toThrow('LAWFY_TEST_SEED_SENHA');
    await expect(semear({ env: ambiente(TESTE, { LAWFY_TEST_SEED_SENHA: '1234567' }), criarCliente }))
      .rejects.toThrow('LAWFY_TEST_SEED_SENHA');
    expect(criarCliente).not.toHaveBeenCalled();
  });

  it('com a URL certa, o cliente nasce da URL canônica, não da string do ambiente', async () => {
    const criarCliente = vi.fn(() => { throw new Error('parou aqui'); });
    await expect(semear({ env: ambiente(`${TESTE}/`), criarCliente })).rejects.toThrow('parou aqui');
    expect(criarCliente).toHaveBeenCalledWith(TESTE, CHAVE, { auth: { autoRefreshToken: false, persistSession: false } });
  });
});
