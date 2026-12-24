import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REF_LAWFY_TEST, REF_PRODUCAO } from './migracoes.mjs';

// Offline. O CLI roda num processo filho com a rede cortada por sem-rede.mjs:
// qualquer tentativa de conectar ou de resolver nome sai com MARCA_SEM_REDE e o
// código 97. As URLs passam nas guardas, para uma recusa que escorregasse para
// depois da conexão chegar até a tentativa de conectar, mas apontam para um host
// que não existe. Nenhum teste depende de alcançar um host.

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(AQUI, 'migrar.mjs');
// O corte vale no processo filho, onde o CLI roda; aqui só se monta o caminho.
const SEM_REDE = pathToFileURL(path.join(AQUI, 'sem-rede.mjs')).href;
const MARCA_SEM_REDE = 'TESTE: tentativa de conexão bloqueada';
const CODIGO_SEM_REDE = 97;

const HOST_INEXISTENTE = 'lawfy-teste-sem-rede.pooler.supabase.com';
const URL_PRODUCAO = `postgresql://postgres.${REF_PRODUCAO}:x@${HOST_INEXISTENTE}:5432/postgres`;
const URL_TESTE = `postgresql://postgres.${REF_LAWFY_TEST}:x@${HOST_INEXISTENTE}:5432/postgres`;

const argumentos = (args) => ['--import', SEM_REDE, CLI, ...args];

// stdin por pipe: o processo filho nunca tem terminal interativo.
function rodar(args, env) {
  const r = spawnSync(process.execPath, argumentos(args), {
    env: { PATH: process.env.PATH, ...env }, encoding: 'utf8', input: '', timeout: 15_000,
  });
  return { codigo: r.status, saida: r.stdout, erro: r.stderr };
}

// Com terminal fingido: responde a cada pergunta ("Digite ...") quando ela
// aparece, como uma pessoa. Sem resposta para dar, fecha a entrada (Ctrl-D).
function rodarNoTerminal(args, env, respostas) {
  return new Promise((resolver) => {
    const filho = spawn(process.execPath, argumentos(args), {
      env: { PATH: process.env.PATH, LAWFY_TESTE_TERMINAL: '1', ...env },
    });
    const limite = setTimeout(() => filho.kill(), 15_000);
    let saida = '';
    let erro = '';
    let respondidas = 0;
    filho.stdin.on('error', () => {});
    filho.stdout.on('data', (pedaco) => {
      saida += pedaco;
      const perguntas = saida.split('Digite').length - 1;
      for (; respondidas < perguntas; respondidas++) {
        if (respondidas < respostas.length) filho.stdin.write(`${respostas[respondidas]}\n`);
        else filho.stdin.end();
      }
    });
    filho.stderr.on('data', (pedaco) => { erro += pedaco; });
    filho.on('close', (codigo) => {
      clearTimeout(limite);
      resolver({ codigo, saida, erro, perguntas: respondidas });
    });
  });
}

describe('migrar.mjs', () => {
  it('controle: com a rede cortada, um comando que conecta para na tentativa', () => {
    // Act: alvo teste, URL que passa na guarda
    const r = rodar(['teste', 'status'], { LAWFY_TEST_DB_URL: URL_TESTE });

    // Assert: sem isto, o "não tentou conectar" dos outros testes não provaria nada
    expect(r.codigo).toBe(CODIGO_SEM_REDE);
    expect(r.erro).toContain(MARCA_SEM_REDE);
  });

  it.each([
    ['status'], ['aplicar'], ['marcar-ate', '008_calendario_forense'],
  ])('produção %s recusa no CI antes de ler a URL e de conectar', (...args) => {
    // Act
    const semUrl = rodar(['producao', ...args], { CI: 'true' });
    const comUrl = rodar(['producao', ...args], { CI: 'true', LAWFY_PROD_DB_URL: URL_PRODUCAO });

    // Assert
    for (const r of [semUrl, comUrl]) {
      expect(r.codigo).toBe(1);
      expect(r.erro).toContain('Produção não roda no CI');
      expect(r.erro).not.toContain(MARCA_SEM_REDE);
      expect(r.saida).not.toContain('Alvo:');
    }
  });

  it.each([['aplicar'], ['marcar-ate', '008_calendario_forense']])(
    'produção %s sem terminal interativo recusa antes de conectar',
    (...args) => {
      // Act
      const r = rodar(['producao', ...args], { LAWFY_PROD_DB_URL: URL_PRODUCAO });

      // Assert
      expect(r.codigo).toBe(1);
      expect(r.erro).toContain('terminal interativo');
      expect(r.erro).not.toContain(MARCA_SEM_REDE);
      expect(r.saida).not.toContain('Alvo:');
    },
  );

  describe('confirmação do marcar-ate em produção, antes de conectar', () => {
    const marcar009 = (respostas) =>
      rodarNoTerminal(['producao', 'marcar-ate', '009_compromissos'], { LAWFY_PROD_DB_URL: URL_PRODUCAO }, respostas);

    it.each([
      ['nome de outra migração', ['producao', '008_calendario_forense'], 2],
      ['nome em branco', ['producao', ''], 2],
      ['nome parecido', ['producao', '009_compromisso'], 2],
      ['banco errado na primeira pergunta', ['produção', '009_compromissos'], 1],
      ['banco em maiúsculas: a comparação é exata', ['PRODUCAO', '009_compromissos'], 1],
      ['nome em maiúsculas: a comparação é exata', ['producao', '009_COMPROMISSOS'], 2],
      ['entrada encerrada antes do nome (Ctrl-D)', ['producao'], 2],
      ['entrada encerrada logo de início (Ctrl-D)', [], 1],
    ])('%s: recusa, sai com 1 e não tenta conectar', async (_caso, respostas, perguntas) => {
      // Act
      const r = await marcar009(respostas);

      // Assert
      expect(r.perguntas).toBe(perguntas);
      expect(r.codigo).toBe(1);
      expect(r.erro).toContain('Não confirmado. Nada foi gravado.');
      expect(r.erro).not.toContain(MARCA_SEM_REDE);
    });

    it('com o banco e o nome certos, só então tenta conectar', async () => {
      // Act
      const r = await marcar009(['producao', '009_compromissos']);

      // Assert: as duas perguntas vieram antes da primeira tentativa de conexão
      expect(r.perguntas).toBe(2);
      expect(r.codigo).toBe(CODIGO_SEM_REDE);
      expect(r.erro).toContain(MARCA_SEM_REDE);
      expect(r.saida).toContain('EM PRODUÇÃO');
      // A pergunta do nome não mostra o valor a copiar.
      expect(r.saida).not.toContain('009_compromissos');
    });
  });

  it('comando ou alvo inválido mostra o uso e sai com 1', () => {
    expect(rodar(['teste', 'apagar'], {}).erro).toContain('Uso:');
    expect(rodar(['homologacao', 'status'], {}).erro).toContain('Uso:');
    expect(rodar(['teste', 'marcar-ate'], {}).codigo).toBe(1);
  });

  it('a mensagem de erro não imprime a URL', () => {
    // Act: guarda recusa a URL de produção no alvo teste
    const r = rodar(['teste', 'status'], { LAWFY_TEST_DB_URL: URL_PRODUCAO });

    // Assert
    expect(r.codigo).toBe(1);
    expect(r.erro).toContain('não é do lawfy-test');
    expect(r.erro + r.saida).not.toContain(HOST_INEXISTENTE);
    expect(r.erro).not.toContain(MARCA_SEM_REDE);
  });
});
