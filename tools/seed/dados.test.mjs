import { describe, expect, it } from 'vitest';
import { diaDoMes, diasEntre, hojeEmSaoPaulo, somarDias } from './datas.mjs';
import { montarDados } from './dados.mjs';

const HOJE = '2026-12-24';
const dados = montarDados(HOJE);

// A mesma regra do frontend (utils/agenda.ts, urgenciaDoPrazo).
const faixa = (dataFim) => {
  if (dataFim < HOJE) return 'vencidos';
  if (dataFim === HOJE) return 'hoje';
  if (dataFim <= somarDias(HOJE, 7)) return 'semana';
  return 'depois';
};

const cpfValido = (cpf) => {
  const d = [...cpf].map(Number);
  return [9, 10].every((n) => {
    const soma = d.slice(0, n).reduce((s, x, i) => s + x * (n + 1 - i), 0);
    return ((soma * 10) % 11) % 10 === d[n];
  });
};
const cnpjValido = (cnpj) => {
  const d = [...cnpj].map(Number);
  const pesos = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  return [12, 13].every((n) => {
    const p = pesos.slice(13 - n);
    const resto = d.slice(0, n).reduce((s, x, i) => s + x * p[i], 0) % 11;
    return (resto < 2 ? 0 : 11 - resto) === d[n];
  });
};
const cnjValido = (numero) => {
  const m = /^(\d{7})-(\d{2})\.(\d{4})\.(\d)\.(\d{2})\.(\d{4})$/.exec(numero);
  if (!m) return false;
  const base = BigInt(`${m[1]}${m[3]}${m[4]}${m[5]}${m[6]}00`);
  return Number(98n - (base % 97n)) === Number(m[2]);
};

describe('montarDados: volume e modelo', () => {
  it('tem o volume pedido', () => {
    expect(dados.clientes).toHaveLength(8);
    expect(dados.processos).toHaveLength(12);
    expect(dados.intimacoes).toHaveLength(15);
    expect(dados.prazos).toHaveLength(25);
    expect(dados.compromissos).toHaveLength(30);
    expect(dados.financeiro).toHaveLength(4);
    expect(dados.financeiro.flatMap((f) => f.parcelas)).toHaveLength(17);
  });

  it('documentos fictícios válidos e únicos, CPF e CNPJ, só dígitos', () => {
    const docs = [...dados.clientes, ...dados.devedores].map((x) => x.linha.cpf_cnpj);
    expect(new Set(docs).size).toBe(docs.length);
    for (const doc of docs) {
      expect(doc).toMatch(/^(\d{11}|\d{14})$/);
      expect(doc.length === 11 ? cpfValido(doc) : cnpjValido(doc)).toBe(true);
    }
    expect(dados.clientes.some((c) => c.linha.cpf_cnpj.length === 11)).toBe(true);
    expect(dados.clientes.some((c) => c.linha.cpf_cnpj.length === 14)).toBe(true);
  });

  it('processos: com e sem número, os dois tipos, os três status, com e sem devedores, ligados a clientes do seed', () => {
    const chavesDeCliente = new Set(dados.clientes.map((c) => c.chave));
    const chavesDeDevedor = new Set(dados.devedores.map((d) => d.chave));
    const p = dados.processos;
    expect(new Set(p.map((x) => x.linha.tipo))).toEqual(new Set(['judicial', 'extrajudicial']));
    expect(new Set(p.map((x) => x.linha.status))).toEqual(new Set(['ativo', 'arquivado', 'encerrado']));
    expect(p.some((x) => x.linha.numero_processo === null)).toBe(true);
    expect(p.some((x) => x.devedores.length > 0)).toBe(true);
    expect(p.some((x) => x.devedores.length === 0)).toBe(true);
    for (const x of p) {
      expect(chavesDeCliente.has(x.cliente)).toBe(true);
      for (const d of x.devedores) expect(chavesDeDevedor.has(d)).toBe(true);
    }
  });

  it('números de processo válidos, únicos e fora da origem 0024 dos testes de integração', () => {
    const numeros = [
      ...dados.processos.map((x) => x.linha.numero_processo).filter(Boolean),
      ...dados.intimacoes.map((i) => i.linha.numero_processo_mascara),
    ];
    for (const n of numeros) {
      expect(cnjValido(n)).toBe(true);
      expect(n.endsWith('.0024')).toBe(false);
    }
    const dosProcessos = dados.processos.map((x) => x.linha.numero_processo).filter(Boolean);
    expect(new Set(dosProcessos).size).toBe(dosProcessos.length);
  });

  it('a OAB é inativa, para o job de sincronização nunca a percorrer', () => {
    expect(dados.oab.ativo).toBe(false);
  });
});

describe('montarDados: intimações e prazos', () => {
  const dataDaIntimacao = Object.fromEntries(dados.intimacoes.map((i) => [i.chave, i.linha.data_disponibilizacao]));

  it('intimações nas últimas semanas, algumas com processo, com o número dele, e hashes únicos', () => {
    const processos = Object.fromEntries(dados.processos.map((p) => [p.chave, p.linha.numero_processo]));
    for (const i of dados.intimacoes) {
      expect(i.linha.data_disponibilizacao < HOJE).toBe(true);
      expect(diasEntre(i.linha.data_disponibilizacao, HOJE)).toBeLessThanOrEqual(35);
      expect(i.linha.numero_processo).toBe(i.linha.numero_processo_mascara.replace(/\D/g, ''));
      if (i.processo) expect(i.linha.numero_processo_mascara).toBe(processos[i.processo]);
    }
    expect(dados.intimacoes.some((i) => i.processo)).toBe(true);
    expect(dados.intimacoes.some((i) => !i.processo)).toBe(true);
    expect(new Set(dados.intimacoes.map((i) => i.linha.hash)).size).toBe(15);
  });

  it('prazos cobrem todas as faixas, com vários vencidos em aberto, e há cumpridos e perdidos', () => {
    const abertos = dados.prazos.filter((p) => p.linha.status === 'aberto');
    const porFaixa = (f) => abertos.filter((p) => faixa(p.linha.data_fim) === f).length;
    expect(porFaixa('vencidos')).toBeGreaterThanOrEqual(3);
    expect(porFaixa('hoje')).toBeGreaterThanOrEqual(1);
    expect(porFaixa('semana')).toBeGreaterThanOrEqual(1);
    expect(porFaixa('depois')).toBeGreaterThanOrEqual(1);
    expect(dados.prazos.some((p) => p.linha.status === 'cumprido')).toBe(true);
    expect(dados.prazos.some((p) => p.linha.status === 'perdido')).toBe(true);
  });

  it('cada prazo vem de uma intimação do seed, começa depois dela e cumpre as constraints da tabela', () => {
    for (const p of dados.prazos) {
      const intimacao = dataDaIntimacao[p.intimacao];
      expect(intimacao).toBeDefined();
      expect(p.linha.data_inicio > intimacao).toBe(true);
      expect(p.linha.data_fim >= p.linha.data_inicio).toBe(true);
      expect(p.linha.dias).toBe(diasEntre(p.linha.data_inicio, p.linha.data_fim) + 1);
      expect(p.linha.dias).toBeGreaterThan(0);
      expect(['aberto', 'cumprido', 'perdido']).toContain(p.linha.status);
      expect(['uteis', 'corridos']).toContain(p.linha.tipo_contagem);
    }
  });

  it('há intimação sem prazo, para o filtro "sem prazo"', () => {
    const comPrazo = new Set(dados.prazos.map((p) => p.intimacao));
    expect(dados.intimacoes.some((i) => !comPrazo.has(i.chave))).toBe(true);
  });
});

describe('montarDados: compromissos', () => {
  const c = dados.compromissos;
  const HORA = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

  it('os cinco tipos, com e sem horas, e cumprem as constraints da tabela', () => {
    expect(new Set(c.map((x) => x.linha.tipo))).toEqual(new Set(['audiencia', 'reuniao', 'pericia', 'sustentacao', 'outro']));
    expect(c.some((x) => x.linha.hora_inicio && x.linha.hora_fim)).toBe(true);
    expect(c.some((x) => x.linha.hora_inicio && !x.linha.hora_fim)).toBe(true);
    expect(c.some((x) => !x.linha.hora_inicio && x.linha.hora_fim)).toBe(true);
    expect(c.some((x) => !x.linha.hora_inicio && !x.linha.hora_fim)).toBe(true);
    for (const { linha } of c) {
      expect(linha.titulo.trim()).not.toBe('');
      if (linha.hora_inicio) expect(linha.hora_inicio).toMatch(HORA);
      if (linha.hora_fim) expect(linha.hora_fim).toMatch(HORA);
      if (linha.hora_inicio && linha.hora_fim) expect(linha.hora_fim >= linha.hora_inicio).toBe(true);
      if (linha.lembrete_dias !== null) expect(linha.lembrete_dias).toBeGreaterThanOrEqual(0);
    }
    expect(new Set(c.map((x) => x.linha.lembrete_dias)).size).toBeGreaterThanOrEqual(4);
  });

  it('vínculo com processo, com cliente ou nenhum, nunca os dois, e só com chaves do seed', () => {
    const processos = new Set(dados.processos.map((p) => p.chave));
    const clientes = new Set(dados.clientes.map((x) => x.chave));
    expect(c.some((x) => x.processo)).toBe(true);
    expect(c.some((x) => x.cliente)).toBe(true);
    expect(c.some((x) => !x.processo && !x.cliente)).toBe(true);
    for (const x of c) {
      expect(x.processo && x.cliente).toBeFalsy();
      if (x.processo) expect(processos.has(x.processo)).toBe(true);
      if (x.cliente) expect(clientes.has(x.cliente)).toBe(true);
    }
  });

  it('em umas 6 semanas em volta de hoje, com dias de vários e dias vazios', () => {
    const offsets = c.map((x) => diasEntre(HOJE, x.linha.data));
    expect(Math.min(...offsets)).toBeLessThan(0);
    expect(Math.max(...offsets) - Math.min(...offsets)).toBeGreaterThanOrEqual(35);
    expect(Math.max(...offsets) - Math.min(...offsets)).toBeLessThanOrEqual(45);
    const porDia = new Map();
    for (const o of offsets) porDia.set(o, (porDia.get(o) ?? 0) + 1);
    expect([...porDia.values()].some((n) => n >= 3)).toBe(true);
    expect(porDia.size).toBeLessThan(Math.max(...offsets) - Math.min(...offsets) + 1);
  });
});

describe('montarDados: datas ancoradas em hoje, nunca fixas', () => {
  it('mudar o hoje desloca todas as datas pelo mesmo número de dias, inclusive na virada de ano', () => {
    const outro = montarDados('2027-02-27');
    const desloc = diasEntre(HOJE, '2027-02-27');
    const datas = (d) => [
      ...d.intimacoes.map((i) => i.linha.data_disponibilizacao),
      ...d.prazos.flatMap((p) => [p.linha.data_inicio, p.linha.data_fim]),
      ...d.compromissos.map((x) => x.linha.data),
    ];
    const antes = datas(dados);
    const depois = datas(outro);
    expect(depois).toHaveLength(antes.length);
    antes.forEach((data, i) => expect(depois[i]).toBe(somarDias(data, desloc)));
  });
});

describe('montarDados: financeiro', () => {
  // As regras do frontend: as faixas de utils/dashboard.ts (faixaDoVencimento) e
  // os 6 meses de utils/historicoDeRecebidos.ts, pelo mês do pagamento.
  const faixaDoVencimento = (venc, hoje) => {
    if (venc < hoje) return 'atraso';
    if (venc <= somarDias(hoje, 30)) return 'ate30';
    if (venc <= somarDias(hoje, 90)) return 'ate90';
    return 'depois';
  };
  const centavos = (reais) => Math.round(Number(reais) * 100);
  const mesesDoHistorico = (hoje) => [-5, -4, -3, -2, -1, 0].map((m) => diaDoMes(hoje, m, 1).slice(0, 7));

  // Hoje de dia 1 e de fim de mês, virada de ano e fevereiro: o pagamento do mês
  // corrente nunca passa de hoje, e cada faixa continua com a sua parcela.
  describe.each(['2026-12-24', '2026-12-01', '2027-01-01', '2027-03-31', '2028-02-29'])('com hoje = %s', (hoje) => {
    const { financeiro, processos } = montarDados(hoje);
    const parcelas = financeiro.flatMap((f) => f.parcelas);
    const abertas = parcelas.filter((p) => !p.pago);
    const pagas = parcelas.filter((p) => p.pago);

    it('só receitas, cada uma num processo do seed, com o total igual à soma das parcelas em centavos', () => {
      const chaves = new Set(processos.map((p) => p.chave));
      for (const f of financeiro) {
        expect(f.linha.tipo).toBe('receita');
        expect(chaves.has(f.processo)).toBe(true);
        expect(centavos(f.linha.valor_total)).toBe(f.parcelas.reduce((soma, p) => soma + centavos(p.valor_parcela), 0));
        expect(f.linha.status).toBe(f.parcelas.every((p) => p.pago) ? 'pago' : 'pendente');
        for (const p of f.parcelas) expect(p.valor_parcela).toMatch(/^\d+\.\d{2}$/);
      }
      expect(financeiro.some((f) => f.linha.status === 'pago')).toBe(true);
    });

    it('uma parcela em aberto em cada faixa dos recebíveis, e a soma das faixas é o valor a receber', () => {
      const porFaixa = {};
      for (const p of abertas) {
        const f = faixaDoVencimento(p.data_vencimento, hoje);
        porFaixa[f] = (porFaixa[f] ?? 0) + centavos(p.valor_parcela);
      }
      expect(Object.keys(porFaixa).sort()).toEqual(['ate30', 'ate90', 'atraso', 'depois']);
      expect(abertas).toHaveLength(4);
      const aReceber = abertas.reduce((soma, p) => soma + centavos(p.valor_parcela), 0);
      expect(Object.values(porFaixa).reduce((a, b) => a + b, 0)).toBe(aReceber);
      expect(aReceber).toBe(740000);
      for (const p of abertas) expect(p.data_pagamento).toBeNull();
    });

    it('pagas em cada um dos 6 meses do histórico, nunca depois de hoje, com totais que variam e terminam no maior', () => {
      const meses = mesesDoHistorico(hoje);
      const porMes = Object.fromEntries(meses.map((m) => [m, 0]));
      for (const p of pagas) {
        expect(p.data_pagamento <= hoje).toBe(true);
        const mes = p.data_pagamento.slice(0, 7);
        expect(meses).toContain(mes);
        porMes[mes] += centavos(p.valor_parcela);
      }
      const totais = meses.map((m) => porMes[m]);
      expect(totais.every((t) => t > 0)).toBe(true);
      expect(new Set(totais).size).toBe(6);
      expect(totais[5]).toBe(Math.max(...totais));
      expect(totais[0]).toBe(Math.min(...totais));
    });

    it('uma paga em atraso, com o pagamento depois do vencimento; as outras pagas, em dia', () => {
      const atrasadas = pagas.filter((p) => p.data_pagamento > p.data_vencimento);
      expect(atrasadas).toHaveLength(1);
      expect(diasEntre(atrasadas[0].data_vencimento, atrasadas[0].data_pagamento)).toBe(14);
    });
  });
});

describe('montarDados: cadastro dos clientes', () => {
  // A regra do card "Clientes" do frontend (utils/dashboard.ts, clientesNovosNoMes):
  // o mês de São Paulo do criado_em. A coluna é timestamp sem fuso, gravada em
  // hora de UTC; o mês tem de ser o mesmo lido como UTC ou como São Paulo.
  const mesEmSaoPaulo = (instante) => hojeEmSaoPaulo(new Date(`${instante}Z`)).slice(0, 7);

  describe.each(['2026-12-26', '2026-12-01', '2027-01-01', '2027-03-31', '2028-02-29'])('com hoje = %s', (hoje) => {
    const criados = montarDados(hoje).clientes.map((c) => c.linha.criado_em);

    it('dois no mês de hoje e o resto em meses anteriores, nenhum no futuro', () => {
      const mes = hoje.slice(0, 7);
      for (const c of criados) {
        expect(c).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:00:00$/);
        expect(mesEmSaoPaulo(c)).toBe(c.slice(0, 7));
        expect(hojeEmSaoPaulo(new Date(`${c}Z`)) <= hoje).toBe(true);
      }
      expect(criados.filter((c) => mesEmSaoPaulo(c) === mes)).toHaveLength(2);
      expect(criados.filter((c) => mesEmSaoPaulo(c) < mes)).toHaveLength(6);
      expect(new Set(criados.map((c) => c.slice(0, 7))).size).toBeGreaterThanOrEqual(6);
    });
  });
});
