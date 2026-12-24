#!/usr/bin/env node
// Linha de comando das migrações. Uso:
//   node migrar.mjs <teste|producao|local> status
//   node migrar.mjs <teste|producao|local> aplicar
//   node migrar.mjs <teste|producao|local> marcar-ate <000_nome>
//
// A URL vem da variável do alvo (LAWFY_TEST_DB_URL, LAWFY_PROD_DB_URL ou
// LAWFY_LOCAL_DB_URL) e nunca é impressa. Produção só roda à mão: recusa no CI
// antes de conectar, inclusive o status, e pede confirmação digitada antes de
// gravar. A do marcar-ate vem antes de conectar.

import { createInterface } from 'node:readline/promises';
import {
  ALVOS, aplicarPendentes, configurarConexao, marcarAte, situacao,
} from './migracoes.mjs';

const [alvo, comando, argumento] = process.argv.slice(2);
const COMANDOS = ['status', 'aplicar', 'marcar-ate'];

function imprimirSituacao(s) {
  if (!s.controleExiste) console.log('Tabela de controle: ainda não existe (banco não reconciliado).');
  else if (!s.aplicadas.length) console.log('Tabela de controle: existe, mas está vazia (banco não reconciliado).');
  console.log(`Aplicadas (${s.aplicadas.length}): ${s.aplicadas.join(', ') || 'nenhuma'}`);
  console.log(`Pendentes (${s.pendentes.length}): ${s.pendentes.join(', ') || 'nenhuma'}`);
  if (s.semArquivo.length) console.log(`Registradas sem arquivo: ${s.semArquivo.join(', ')}`);
}

// Cada resposta tem de bater exatamente com a esperada. A pergunta do nome da
// migração não mostra o valor, para a confirmação não virar cópia da tela.
// Entrada encerrada (Ctrl-D) no meio da pergunta também é recusa: sem isso, a
// pergunta ficava pendente e o processo saía com 0.
async function confirmar(perguntas) {
  const recusa = () => new Error('Não confirmado. Nada foi gravado.');
  const leitor = createInterface({ input: process.stdin, output: process.stdout });
  const encerrada = new Promise((_, rejeitar) => leitor.once('close', () => rejeitar(recusa())));
  encerrada.catch(() => {});
  try {
    for (const [pergunta, esperado] of perguntas) {
      const resposta = await Promise.race([leitor.question(`${pergunta} `), encerrada]);
      if (resposta.trim() !== esperado) throw recusa();
    }
  } finally {
    leitor.close();
  }
}

async function principal() {
  if (!ALVOS[alvo] || !COMANDOS.includes(comando) || (comando === 'marcar-ate' && !argumento)) {
    throw new Error(`Uso: node migrar.mjs <${Object.keys(ALVOS).join('|')}> <status|aplicar|marcar-ate 000_nome>`);
  }
  const grava = comando !== 'status';
  // Antes de ler a URL e de conectar: produção nunca no CI, nem para ler; e
  // gravar em produção exige alguém no terminal para confirmar.
  if (alvo === 'producao' && process.env.CI) throw new Error('Produção não roda no CI. Rode à mão, da sua máquina.');
  if (alvo === 'producao' && grava && !process.stdin.isTTY) {
    throw new Error('Gravar em produção pede confirmação num terminal interativo.');
  }

  const conexao = configurarConexao(alvo, process.env[ALVOS[alvo]]);
  console.log(`Alvo: ${alvo}`);

  // Marcar sem executar não tem volta pela ferramenta: em produção, confirma o
  // banco e, de novo, a última migração a marcar, antes de qualquer conexão.
  if (comando === 'marcar-ate' && alvo === 'producao') {
    await confirmar([
      ['Marcar como aplicadas, SEM executar, migrações EM PRODUÇÃO. Digite "producao" para confirmar:', 'producao'],
      ['Digite o nome completo da última migração a marcar (ex.: 000_nome):', argumento],
    ]);
  }

  const antes = await situacao(conexao);
  imprimirSituacao(antes);
  if (comando === 'status') return;

  if (comando === 'aplicar') {
    if (!antes.pendentes.length) return console.log('Nada a aplicar.');
    if (alvo === 'producao') {
      await confirmar([[`Aplicar ${antes.pendentes.join(', ')} EM PRODUÇÃO. Digite "producao" para confirmar:`, 'producao']]);
    }
    // Local pode partir do banco vazio; os remotos precisam estar reconciliados.
    const aplicadas = await aplicarPendentes(conexao, { exigirControle: alvo !== 'local', avisar: (m) => console.log(m) });
    console.log(`Aplicadas agora: ${aplicadas.join(', ') || 'nenhuma'}`);
    return;
  }

  const marcadas = await marcarAte(conexao, argumento);
  console.log(`Marcadas sem executar: ${marcadas.join(', ')}`);
  imprimirSituacao(await situacao(conexao));
}

principal().catch((erro) => {
  // Só a mensagem: o objeto de erro do pg pode trazer a configuração da conexão.
  console.error(`Erro: ${erro.message}`);
  process.exit(1);
});
