export function formatCpfCnpj(value: string): string {
  const digits = value.replace(/\D/g, '');

  if (digits.length === 11) {
    return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  }

  if (digits.length === 14) {
    return digits.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  }

  return value;
}

export function formatTelefone(value: string): string {
  const digits = value.replace(/\D/g, '');

  if (digits.length === 11) {
    return digits.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  }

  if (digits.length === 10) {
    return digits.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  }

  return value;
}

// 'YYYY-MM-DD' para 'DD/MM/AAAA' só com texto, sem Date: sem fuso nem
// transbordo de dia. Valor fora do formato volta como veio.
export function formatarDataIso(data: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : data;
}

const FORMATO_DATA_SAO_PAULO = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// Hoje em America/Sao_Paulo, como texto 'YYYY-MM-DD', no mesmo molde do
// backend. As partes vêm por tipo, então a ordem do locale não importa.
// `agora` é injetável para testes.
export function hojeEmSaoPaulo(agora: Date = new Date()): string {
  const partes = Object.fromEntries(
    FORMATO_DATA_SAO_PAULO.formatToParts(agora).map(p => [p.type, p.value]),
  );
  return `${partes.year}-${partes.month}-${partes.day}`;
}

const FORMATO_HORA_SAO_PAULO = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// Hora 'HH:MM' de um instante em America/Sao_Paulo, de 00:00 a 23:59.
export function horaEmSaoPaulo(instante: Date): string {
  const partes = Object.fromEntries(
    FORMATO_HORA_SAO_PAULO.formatToParts(instante).map(p => [p.type, p.value]),
  );
  return `${partes.hour}:${partes.minute}`;
}
