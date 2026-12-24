// Só para os testes offline. Corta a rede do processo que o carrega: qualquer
// tentativa de conexão ou de resolver nome escreve MARCA_SEM_REDE no stderr e
// encerra com o código 97, antes de sair qualquer pacote. Assim o teste enxerga
// se uma recusa veio depois da tentativa de conectar, e nenhum teste depende de
// alcançar um host. Dois usos:
// - cli.test.mjs carrega com --import no processo filho onde o CLI roda;
// - guardas.test.mjs importa direto, no próprio processo do vitest, que
//   transforma o process.exit(97) em falha do teste.
//
// Com LAWFY_TESTE_TERMINAL=1, finge que o stdin é um terminal interativo, para
// o teste exercitar a confirmação digitada de produção.

import dns from 'node:dns';
import { writeSync } from 'node:fs';
import net from 'node:net';
import tls from 'node:tls';

export const MARCA_SEM_REDE = 'TESTE: tentativa de conexão bloqueada';
export const CODIGO_SEM_REDE = 97;

function bloquear() {
  writeSync(2, `${MARCA_SEM_REDE}\n`);
  process.exit(CODIGO_SEM_REDE);
}

net.Socket.prototype.connect = bloquear;
tls.connect = bloquear;
dns.lookup = bloquear;
dns.promises.lookup = bloquear;

if (process.env.LAWFY_TESTE_TERMINAL === '1') {
  Object.defineProperty(process.stdin, 'isTTY', { value: true });
}
