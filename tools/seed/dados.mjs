// Os dados fictícios do seed, montados a partir do "hoje" de São Paulo. Puro:
// sem banco. As referências entre tabelas vão por chave (c1, p1, i1), que o
// semear.mjs troca pelos ids gravados.
//
// Documentos e números de processo são fictícios, com dígitos verificadores
// válidos. Nenhum aparece no repositório, e os números de processo não usam a
// origem 0024 dos testes de integração: cpf_cnpj e numero_processo são únicos
// na tabela inteira, e uma colisão quebraria o seed ou o CI.

import { diaDoMes, diasEntre, somarDias } from './datas.mjs';

// cadastro: mês (0 = o de hoje, -10 = dez meses atrás) e dia do criado_em, ou
// 'hoje'. Dois no mês de hoje e o resto espalhado nos meses anteriores, para o
// card "Clientes" mostrar um número realista de novos no mês.
const CLIENTES = [
  { chave: 'c1', nome: 'Marina Albuquerque Teixeira', cpf_cnpj: '41872359060', telefone: '31991234501', cidade: 'Belo Horizonte', cadastro: { mes: -10, dia: 5 } },
  { chave: 'c2', nome: 'Rafael Nogueira Prado', cpf_cnpj: '60318425726', telefone: '31991234502', cidade: 'Contagem', cadastro: { mes: -9, dia: 14 } },
  { chave: 'c3', nome: 'Padaria Pão de Ouro Ltda', cpf_cnpj: '27184936000176', telefone: '3133334503', cidade: 'Belo Horizonte', cadastro: { mes: -8, dia: 3 } },
  { chave: 'c4', nome: 'Lúcia Helena Fonseca', cpf_cnpj: '27593041670', telefone: '31991234504', cidade: 'Betim', cadastro: { mes: -6, dia: 22 } },
  { chave: 'c5', nome: 'Transportes Serra Azul Ltda', cpf_cnpj: '53810672000129', telefone: '3133334505', cidade: 'Contagem', cadastro: { mes: -5, dia: 9 } },
  { chave: 'c6', nome: 'Otávio Ramos Bittencourt', cpf_cnpj: '85026173462', telefone: '31991234506', cidade: 'Nova Lima', cadastro: { mes: -3, dia: 17 } },
  { chave: 'c7', nome: 'Clínica Bem Viver Ltda', cpf_cnpj: '90417358000107', telefone: '3133334507', cidade: 'Belo Horizonte', cadastro: { mes: 0, dia: 1 } },
  { chave: 'c8', nome: 'Juliana Costa Meireles', cpf_cnpj: '13957468264', telefone: '31991234508', cidade: 'Belo Horizonte', cadastro: 'hoje' },
];

// criado_em é timestamp sem fuso, gravado em hora de UTC (o padrão
// CURRENT_TIMESTAMP do banco). No mês de hoje, 03:00, a meia-noite de São Paulo:
// nunca no futuro e no mesmo dia lido como UTC ou como São Paulo. Antes, 13:00.
function criadoEm(cadastro, hoje) {
  if (cadastro === 'hoje') return `${hoje}T03:00:00`;
  return `${diaDoMes(hoje, cadastro.mes, cadastro.dia)}T${cadastro.mes === 0 ? '03' : '13'}:00:00`;
}

// Partes contrárias.
const DEVEDORES = [
  { chave: 'd1', nome: 'Marcos Vinícius Lopes', cpf_cnpj: '73104582653' },
  { chave: 'd2', nome: 'Fernanda Araújo Lima', cpf_cnpj: '29461837003' },
  { chave: 'd3', nome: 'Gilberto Souza Campos', cpf_cnpj: '66209315453' },
  { chave: 'd4', nome: 'Patrícia Mendes Rocha', cpf_cnpj: '18530742923' },
  { chave: 'd5', nome: 'Eduardo Peixoto Vaz', cpf_cnpj: '40726193887' },
];

const PROCESSOS = [
  { chave: 'p1', cliente: 'c1', numero_processo: '5012837-56.2024.8.13.0702', tipo: 'judicial', status: 'ativo', devedores: ['d1'] },
  { chave: 'p2', cliente: 'c2', numero_processo: '5104772-46.2025.8.13.0702', tipo: 'judicial', status: 'ativo', devedores: ['d2'] },
  { chave: 'p3', cliente: 'c3', numero_processo: '1009384-80.2023.8.13.0145', tipo: 'judicial', status: 'ativo', devedores: ['d3', 'd4'] },
  { chave: 'p4', cliente: 'c4', numero_processo: '5003915-77.2026.8.13.0145', tipo: 'judicial', status: 'ativo', devedores: [] },
  { chave: 'p5', cliente: 'c5', numero_processo: '6002741-11.2024.4.06.3800', tipo: 'judicial', status: 'ativo', devedores: ['d5'] },
  { chave: 'p6', cliente: 'c6', numero_processo: '1007583-85.2025.4.06.3800', tipo: 'judicial', status: 'arquivado', devedores: [] },
  { chave: 'p7', cliente: 'c7', numero_processo: '5021649-53.2025.8.13.0702', tipo: 'judicial', status: 'encerrado', devedores: ['d2'] },
  { chave: 'p8', cliente: 'c8', numero_processo: '0013872-32.2022.8.13.0145', tipo: 'judicial', status: 'ativo', devedores: [] },
  { chave: 'p9', cliente: 'c1', numero_processo: null, nome_partes: 'Notificação extrajudicial ao locatário', tipo: 'extrajudicial', status: 'ativo', devedores: ['d1'] },
  { chave: 'p10', cliente: 'c3', numero_processo: null, nome_partes: 'Cobrança de duplicatas em aberto', tipo: 'extrajudicial', status: 'ativo', devedores: ['d4'] },
  { chave: 'p11', cliente: 'c5', numero_processo: null, nome_partes: 'Acordo de parcelamento', tipo: 'extrajudicial', status: 'encerrado', devedores: [] },
  { chave: 'p12', cliente: 'c7', numero_processo: null, nome_partes: 'Revisão contratual com fornecedor', tipo: 'extrajudicial', status: 'arquivado', devedores: ['d3'] },
];

// Uma OAB só, INATIVA: o job de sincronização (inclusive o que os testes de
// integração rodam) percorre só as ativas, e nunca toca nas intimações do seed.
// A listagem de intimações não filtra por OAB ativa.
//
// NÃO ATIVAR. O número 100200/MG é fictício, mas pode ser o de uma advogada
// real: ativada, o job puxaria do DJEN as intimações dela para o lawfy-test.
export const OAB = { numero_oab: '100200', uf_oab: 'MG', nome: 'OAB de visualização (seed)', ativo: false };

const ORGAOS = {
  TJMG: ['1ª Vara Cível da Comarca de Contagem', '2ª Vara Cível da Comarca de Betim', '5ª Câmara Cível'],
  TRF6: ['3ª Vara Federal Cível de Belo Horizonte', '2ª Turma'],
};

// Intimações nos últimos 34 dias. Com processo: o número dele. Sem processo: um
// número que a usuária não cadastrou.
const INTIMACOES = [
  { chave: 'i1', dias: -34, processo: 'p1', tribunal: 'TJMG', documento: 'Despacho' },
  { chave: 'i2', dias: -30, processo: 'p2', tribunal: 'TJMG', documento: 'Decisão' },
  { chave: 'i3', dias: -28, processo: 'p3', tribunal: 'TJMG', documento: 'Despacho' },
  { chave: 'i4', dias: -26, processo: 'p5', tribunal: 'TRF6', documento: 'Decisão' },
  { chave: 'i5', dias: -24, processo: null, numero: '5030118-88.2025.8.13.0702', tribunal: 'TJMG', documento: 'Despacho' },
  { chave: 'i6', dias: -21, processo: 'p4', tribunal: 'TJMG', documento: 'Sentença' },
  { chave: 'i7', dias: -19, processo: 'p6', tribunal: 'TRF6', documento: 'Despacho' },
  { chave: 'i8', dias: -17, processo: 'p8', tribunal: 'TJMG', documento: 'Decisão' },
  { chave: 'i9', dias: -14, processo: 'p1', tribunal: 'TJMG', documento: 'Sentença' },
  { chave: 'i10', dias: -12, processo: null, numero: '1002270-12.2026.4.06.3800', tribunal: 'TRF6', documento: 'Despacho' },
  { chave: 'i11', dias: -10, processo: 'p7', tribunal: 'TJMG', documento: 'Acórdão' },
  { chave: 'i12', dias: -8, processo: 'p2', tribunal: 'TJMG', documento: 'Despacho' },
  { chave: 'i13', dias: -5, processo: 'p3', tribunal: 'TJMG', documento: 'Decisão' },
  { chave: 'i14', dias: -3, processo: null, numero: '5007731-38.2024.8.13.0145', tribunal: 'TJMG', documento: 'Despacho' },
  { chave: 'i15', dias: -1, processo: 'p5', tribunal: 'TRF6', documento: 'Decisão' },
];

// Prazos por faixa, pelo vencimento (data_fim) em dias a partir de hoje. As
// intimações i10 e i14 ficam sem prazo, para o filtro "sem prazo".
const PRAZOS = [
  // Vencidos em aberto.
  { intimacao: 'i1', fim: -12, status: 'aberto', descricao: 'Réplica à contestação', responsavel: 'Ana' },
  { intimacao: 'i2', fim: -7, status: 'aberto', descricao: 'Especificar provas', responsavel: 'Bruno' },
  { intimacao: 'i3', fim: -4, status: 'aberto', descricao: 'Manifestação sobre o laudo', responsavel: 'Ana' },
  { intimacao: 'i4', fim: -3, status: 'aberto', descricao: 'Contrarrazões', responsavel: null },
  { intimacao: 'i6', fim: -2, status: 'aberto', descricao: 'Embargos de declaração', responsavel: 'Bruno' },
  { intimacao: 'i8', fim: -1, status: 'aberto', descricao: 'Juntar documentos', responsavel: 'Ana' },
  // Hoje.
  { intimacao: 'i5', fim: 0, status: 'aberto', descricao: 'Emendar a inicial', responsavel: 'Ana' },
  { intimacao: 'i7', fim: 0, status: 'aberto', descricao: 'Manifestação sobre o arquivamento', responsavel: null },
  // Esta semana (de 1 a 7 dias).
  { intimacao: 'i9', fim: 1, status: 'aberto', descricao: 'Recurso de apelação', responsavel: 'Bruno' },
  { intimacao: 'i3', fim: 2, status: 'aberto', descricao: 'Quesitos complementares', responsavel: 'Ana' },
  { intimacao: 'i11', fim: 3, status: 'aberto', descricao: 'Cumprimento de sentença', responsavel: 'Bruno' },
  { intimacao: 'i11', fim: 5, status: 'aberto', descricao: 'Planilha de cálculo', responsavel: null },
  { intimacao: 'i6', fim: 7, status: 'aberto', descricao: 'Recurso de apelação', responsavel: 'Ana' },
  // Depois.
  { intimacao: 'i12', fim: 9, status: 'aberto', descricao: 'Rol de testemunhas', responsavel: 'Bruno' },
  { intimacao: 'i13', fim: 14, status: 'aberto', descricao: 'Alegações finais', responsavel: 'Ana' },
  { intimacao: 'i1', fim: 20, status: 'aberto', descricao: 'Memoriais', responsavel: null },
  { intimacao: 'i2', fim: 30, status: 'aberto', descricao: 'Manifestação sobre a penhora', responsavel: 'Bruno' },
  { intimacao: 'i15', fim: 45, status: 'aberto', descricao: 'Recurso especial', responsavel: 'Ana' },
  { intimacao: 'i12', fim: 60, status: 'aberto', descricao: 'Impugnação ao cumprimento', responsavel: null },
  // Cumpridos.
  { intimacao: 'i1', fim: -20, status: 'cumprido', descricao: 'Contestação', responsavel: 'Ana' },
  { intimacao: 'i2', fim: -10, status: 'cumprido', descricao: 'Juntar procuração', responsavel: 'Bruno' },
  { intimacao: 'i9', fim: -2, status: 'cumprido', descricao: 'Ciência da sentença', responsavel: 'Ana' },
  { intimacao: 'i13', fim: 4, status: 'cumprido', descricao: 'Recolher custas', responsavel: 'Bruno' },
  // Perdidos.
  { intimacao: 'i3', fim: -15, status: 'perdido', descricao: 'Impugnar o valor da causa', responsavel: null },
  { intimacao: 'i4', fim: -9, status: 'perdido', descricao: 'Agravo de instrumento', responsavel: 'Bruno' },
];

// Compromissos em umas 6 semanas em volta de hoje, de -14 a +27 dias. Vínculo
// com um processo, com um cliente, ou nenhum, nunca os dois.
const COMPROMISSOS = [
  { dias: -14, tipo: 'reuniao', titulo: 'Reunião inicial com Marina Albuquerque', inicio: '10:00', fim: '11:00', local: 'Escritório', cliente: 'c1', lembrete: null },
  { dias: -12, tipo: 'audiencia', titulo: 'Audiência de conciliação', inicio: '09:30', fim: '10:30', local: 'Fórum de Contagem, sala 3', processo: 'p1', lembrete: 2 },
  { dias: -12, tipo: 'outro', titulo: 'Protocolar petição de juntada', processo: 'p3', lembrete: null },
  { dias: -9, tipo: 'pericia', titulo: 'Perícia contábil', inicio: '14:00', fim: '16:00', local: 'Escritório do perito', processo: 'p3', lembrete: 3, descricao: 'Levar os balanços de 2024 e 2025.' },
  { dias: -7, tipo: 'reuniao', titulo: 'Alinhamento com a Padaria Pão de Ouro', inicio: '16:00', local: 'Videochamada', cliente: 'c3', lembrete: 1 },
  { dias: -5, tipo: 'sustentacao', titulo: 'Sustentação oral na 5ª Câmara Cível', inicio: '13:30', local: 'TJMG, sede', processo: 'p2', lembrete: 7 },
  { dias: -3, tipo: 'outro', titulo: 'Organizar documentos do inventário', lembrete: null },
  { dias: -2, tipo: 'audiencia', titulo: 'Audiência de instrução', inicio: '14:00', fim: '15:30', local: 'Fórum de Betim', processo: 'p4', lembrete: 2 },
  { dias: -1, tipo: 'reuniao', titulo: 'Reunião com a Transportes Serra Azul', inicio: '09:00', fim: '10:00', local: 'Escritório', cliente: 'c5', lembrete: 0 },
  { dias: 0, tipo: 'audiencia', titulo: 'Audiência una', inicio: '09:00', fim: '10:00', local: 'Justiça Federal, Belo Horizonte', processo: 'p5', lembrete: 1 },
  { dias: 0, tipo: 'reuniao', titulo: 'Retorno à Lúcia Fonseca', inicio: '11:30', fim: '12:00', local: 'Telefone', cliente: 'c4', lembrete: null },
  { dias: 0, tipo: 'outro', titulo: 'Revisar minuta de acordo', fim: '18:00', processo: 'p11', lembrete: null },
  { dias: 0, tipo: 'outro', titulo: 'Despacho com os estagiários', lembrete: null },
  { dias: 1, tipo: 'pericia', titulo: 'Perícia médica', inicio: '08:30', local: 'Clínica Bem Viver', cliente: 'c7', lembrete: 2 },
  { dias: 2, tipo: 'reuniao', titulo: 'Reunião de equipe', inicio: '08:00', fim: '09:00', local: 'Escritório', lembrete: 0 },
  { dias: 2, tipo: 'audiencia', titulo: 'Audiência de conciliação no CEJUSC', inicio: '15:00', fim: '16:00', local: 'CEJUSC Belo Horizonte', processo: 'p8', lembrete: 3 },
  { dias: 3, tipo: 'sustentacao', titulo: 'Sustentação oral no TRF6', inicio: '14:00', local: 'TRF6, sessão virtual', processo: 'p6', lembrete: 7 },
  { dias: 6, tipo: 'reuniao', titulo: 'Assinatura do contrato de honorários', inicio: '17:00', fim: '17:30', local: 'Escritório', cliente: 'c6', lembrete: 1 },
  { dias: 8, tipo: 'audiencia', titulo: 'Audiência de instrução e julgamento', inicio: '13:00', fim: '15:00', local: 'Fórum de Contagem, sala 1', processo: 'p2', lembrete: 2, descricao: 'Confirmar as três testemunhas na véspera.' },
  { dias: 8, tipo: 'outro', titulo: 'Revisar a contestação antes do protocolo', processo: 'p3', lembrete: 1 },
  { dias: 9, tipo: 'reuniao', titulo: 'Café com a Clínica Bem Viver', inicio: '08:30', fim: '09:30', local: 'Padaria do centro', cliente: 'c7', lembrete: null },
  { dias: 12, tipo: 'pericia', titulo: 'Perícia de engenharia', inicio: '10:00', fim: '12:00', local: 'Obra em Nova Lima', processo: 'p7', lembrete: 3 },
  { dias: 14, tipo: 'audiencia', titulo: 'Audiência de conciliação', inicio: '10:00', fim: '11:00', local: 'Fórum de Contagem, sala 2', processo: 'p1', lembrete: 2 },
  { dias: 15, tipo: 'outro', titulo: 'Curso de atualização processual', inicio: '19:00', fim: '22:00', local: 'OAB/MG', lembrete: null },
  { dias: 16, tipo: 'reuniao', titulo: 'Reunião com Juliana Meireles', inicio: '15:00', fim: '16:00', local: 'Videochamada', cliente: 'c8', lembrete: 1 },
  { dias: 19, tipo: 'sustentacao', titulo: 'Sustentação oral na 2ª Turma', inicio: '09:00', local: 'TRF6', processo: 'p5', lembrete: 7 },
  { dias: 21, tipo: 'reuniao', titulo: 'Reunião de negociação das duplicatas', inicio: '10:00', fim: '11:30', local: 'Escritório', processo: 'p10', lembrete: 2 },
  { dias: 22, tipo: 'audiencia', titulo: 'Audiência de instrução', inicio: '14:00', fim: '16:00', local: 'Fórum de Betim', processo: 'p4', lembrete: 3 },
  { dias: 22, tipo: 'outro', titulo: 'Entregar o relatório mensal aos clientes', lembrete: 0 },
  { dias: 27, tipo: 'pericia', titulo: 'Perícia grafotécnica', inicio: '09:00', fim: '11:00', local: 'Instituto de Criminalística', processo: 'p8', lembrete: 2 },
];

// Receitas, cada uma ligada a um processo do seed, para o painel mostrar o
// cliente. Valores em centavos inteiros; viram reais só na linha gravada.
//
// Pagas: no mês `mes` (0 = o de hoje, -5 = cinco meses atrás), no dia `dia`,
// nunca depois de hoje. Uma por mês ao menos, nos 6 meses do histórico, com
// total que sobe, com uma queda no meio: 2.000, 2.600, 2.287,40, 3.400, 3.900
// e 4.800. Vencem 2 dias
// depois do pagamento (pagas em dia), salvo a `atrasada`, que venceu 14 dias
// antes.
//
// Abertas: vencimento em dias a partir de hoje, uma em cada faixa dos
// recebíveis: em atraso, até 30 dias, de 31 a 90 e depois de 90.
const FINANCEIRO = [
  {
    processo: 'p1', descricao: 'Honorários contratuais', parcelas: [
      { mes: -5, dia: 8, valor: 120000 },
      { mes: -4, dia: 8, valor: 120000 },
      { mes: -3, dia: 8, valor: 120000 },
      { mes: -2, dia: 8, valor: 120000 },
      { mes: -1, dia: 8, valor: 120000 },
      { vence: -18, valor: 120000 },
    ],
  },
  {
    processo: 'p3', descricao: 'Honorários de êxito do acordo', parcelas: [
      { mes: -4, dia: 15, valor: 140000 },
      { mes: -2, dia: 19, valor: 220000, atrasada: true },
      { mes: 0, dia: 5, valor: 300000 },
      { vence: 12, valor: 220000 },
      { vence: 48, valor: 220000 },
    ],
  },
  {
    processo: 'p5', descricao: 'Assessoria jurídica mensal', parcelas: [
      { mes: -5, dia: 20, valor: 80000 },
      { mes: -3, dia: 20, valor: 108740 },
      { mes: -1, dia: 20, valor: 150000 },
      { mes: 0, dia: 3, valor: 180000 },
      { vence: 125, valor: 180000 },
    ],
  },
  {
    processo: 'p9', descricao: 'Notificação extrajudicial', parcelas: [
      { mes: -1, dia: 12, valor: 120000 },
    ],
  },
];

// Centavos inteiros para o texto em reais da coluna numeric: 108740 -> '1087.40'.
const emReais = (centavos) => `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, '0')}`;

const digitos = (numero) => numero.replace(/\D/g, '');

/** Os dados do seed com as datas ancoradas em hoje ('YYYY-MM-DD', São Paulo). */
export function montarDados(hoje) {
  const numeroDoProcesso = Object.fromEntries(PROCESSOS.map((p) => [p.chave, p.numero_processo]));
  const dataDaIntimacao = {};

  const intimacoes = INTIMACOES.map((i, n) => {
    const data = somarDias(hoje, i.dias);
    dataDaIntimacao[i.chave] = data;
    const mascara = i.processo ? numeroDoProcesso[i.processo] : i.numero;
    const orgaos = ORGAOS[i.tribunal];
    return {
      chave: i.chave,
      processo: i.processo,
      linha: {
        hash: `seed-visualizacao-${i.chave}`,
        numero_comunicacao: String(900100 + n),
        numero_processo: digitos(mascara),
        numero_processo_mascara: mascara,
        sigla_tribunal: i.tribunal,
        nome_orgao: orgaos[n % orgaos.length],
        tipo_comunicacao: 'Intimação',
        tipo_documento: i.documento,
        nome_classe: 'PROCEDIMENTO COMUM CÍVEL',
        data_disponibilizacao: data,
        texto: `${i.documento} (dado fictício de visualização). Intimem-se as partes para manifestação no prazo legal.`,
        link: null,
        meio: 'D',
        status: 'P',
      },
    };
  });

  // Corridos, do dia seguinte à intimação até o vencimento: as datas saem da
  // âncora, não do cálculo do app (publicação, dias úteis e feriados), e o selo
  // fica preliminar.
  const prazos = PRAZOS.map((p) => {
    const dataFim = somarDias(hoje, p.fim);
    const dataInicio = somarDias(dataDaIntimacao[p.intimacao], 1);
    return {
      intimacao: p.intimacao,
      linha: {
        descricao: p.descricao,
        data_inicio: dataInicio,
        dias: diasEntre(dataInicio, dataFim) + 1,
        tipo_contagem: 'corridos',
        data_fim: dataFim,
        status: p.status,
        responsavel: p.responsavel,
        tribunal: INTIMACOES.find((i) => i.chave === p.intimacao).tribunal,
        calendario_confirmado: false,
      },
    };
  });

  const compromissos = COMPROMISSOS.map((c) => ({
    processo: c.processo ?? null,
    cliente: c.cliente ?? null,
    linha: {
      tipo: c.tipo,
      titulo: c.titulo,
      data: somarDias(hoje, c.dias),
      hora_inicio: c.inicio ?? null,
      hora_fim: c.fim ?? null,
      local: c.local ?? null,
      descricao: c.descricao ?? null,
      lembrete_dias: c.lembrete,
    },
  }));

  const financeiro = FINANCEIRO.map((f) => {
    const parcelas = f.parcelas.map((p) => {
      if (p.vence !== undefined) {
        return { valor_parcela: emReais(p.valor), data_vencimento: somarDias(hoje, p.vence), data_pagamento: null, pago: false };
      }
      const noMes = diaDoMes(hoje, p.mes, p.dia);
      const pagamento = noMes > hoje ? hoje : noMes;
      return {
        valor_parcela: emReais(p.valor),
        data_vencimento: somarDias(pagamento, p.atrasada ? -14 : 2),
        data_pagamento: pagamento,
        pago: true,
      };
    });
    const total = f.parcelas.reduce((soma, p) => soma + p.valor, 0);
    return {
      processo: f.processo,
      linha: {
        tipo: 'receita',
        descricao: f.descricao,
        valor_total: emReais(total),
        status: parcelas.every((p) => p.pago) ? 'pago' : 'pendente',
      },
      parcelas,
    };
  });

  return {
    clientes: CLIENTES.map(({ chave, cadastro, ...linha }) => ({
      chave, linha: { ...linha, estado: 'MG', criado_em: criadoEm(cadastro, hoje) },
    })),
    devedores: DEVEDORES.map(({ chave, ...linha }) => ({ chave, linha })),
    processos: PROCESSOS.map(({ chave, cliente, devedores, ...linha }) => ({
      chave, cliente, devedores, linha: { nome_partes: null, ...linha },
    })),
    oab: OAB,
    intimacoes,
    prazos,
    compromissos,
    financeiro,
  };
}
