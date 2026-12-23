// Motor de prazo processual: funções puras, sem banco, sem relógio e sem Date.
// Datas sempre como texto 'YYYY-MM-DD'. Escopo: prazo cível do CPC.
//
// O motor só conta. O calendário de dias sem expediente é dado, validado por
// uma advogada na tabela feriado, e não regra cravada no código: prazo errado é
// responsabilidade civil. Só feriado com confirmado = true afeta a contagem;
// todo feriado forense ou religioso nasce com confirmado = false e fica
// guardado para revisão, sem mudar nenhum prazo até ser confirmado.
//
// Dois conjuntos diferentes de dias, que não podem ser confundidos:
//   - naoUteis: dias sem expediente forense já confirmados, montados por
//     montarNaoUteis a partir da tabela, além de sábados e domingos. Afetam a
//     publicação, o início e o vencimento (CPC, art. 216 e art. 224).
//   - suspensão do art. 220 do CPC, de 20/12 a 20/01: é regra de lei, fica no
//     código (ehRecesso) e é aplicada por calcularPrazo por cima, só na
//     contagem em dias úteis. Não é o mesmo que fórum fechado: de 07/01 a 20/01
//     há expediente e a publicação vale normalmente; o início fica para depois
//     de 20/01.
//
// Fora do v1: expediente reduzido, como o da Quarta-feira de Cinzas, não é
// modelado. Pelo art. 224, § 1º, ele só protrai o começo e o vencimento que
// caem nele; tratá-lo como dia fechado também o tiraria do meio da contagem e
// empurraria o vencimento para frente, que é o lado que faz perder prazo. Por
// isso Cinzas não está no calendário.
//
// Desvios do pedido original, declarados:
//   - 20/11, Dia Nacional de Zumbi e da Consciência Negra, incluído a partir de
//     2024, pela Lei 14.759/2023. Não estava na lista de fixos pedida.
//   - A tabela feriado ganhou a coluna confirmado, que não estava no pedido,
//     para o calendário ser dado validado por humano.
//   - Exports a mais, além dos pedidos: diaDaSemana, pascoa, ehRecesso,
//     feriadosForenses e montarNaoUteis.
//   - Sexta-feira Santa, Carnaval e Corpus Christi, pedidos como móveis em
//     feriadosNacionais, saem em feriadosForenses, rotulados com a UF: nenhum
//     deles é feriado nacional por lei federal.

import { somarDias } from './financeiro';

export type TipoContagem = 'uteis' | 'corridos';

export type FeriadoCalculado = {
  data: string;
  descricao: string;
  abrangencia: 'nacional' | 'forense';
  uf: string | null; // nula só no nacional
  // true só para feriado nacional por lei federal. false: depende de lei
  // municipal ou de ato do tribunal e precisa ser confirmado no calendário do
  // tribunal antes de valer para prazo.
  confirmado: boolean;
  fonte: string;
};

/** Linha da tabela feriado, como a leitura do banco devolve. */
export type FeriadoDoCalendario = {
  data: string;
  abrangencia: string;
  uf: string | null;
  confirmado: boolean;
};

export type PrazoCalculado = {
  dataPublicacao: string;
  dataInicio: string;
  dataVencimento: string;
};

// Primeiro ano completo do calendário gregoriano.
const PRIMEIRO_ANO = 1583;
// Teto de dias de um prazo, úteis ou corridos. Nenhum prazo processual chega
// perto; um valor maior é erro de entrada e falha antes de qualquer contagem.
// Em corridos são uns dez anos; em úteis, uns quinze, e mais com feriados.
export const DIAS_MAXIMOS = 3650;

/** Valida a data: formato 'YYYY-MM-DD', dia existente e ano gregoriano. */
function validarData(data: string): void {
  // somarDias com zero não anda, só valida formato e dia, com RangeError.
  somarDias(data, 0);
  if (Number(data.slice(0, 4)) < PRIMEIRO_ANO) {
    throw new RangeError(`ano deve ser ${PRIMEIRO_ANO} ou depois, recebido: ${data}`);
  }
}

/**
 * Dia da semana de uma data 'YYYY-MM-DD': 0 é domingo, 6 é sábado.
 * Algoritmo de Sakamoto, só com aritmética inteira do calendário gregoriano.
 */
export function diaDaSemana(data: string): number {
  validarData(data);
  const deslocamentoDoMes = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  let ano = Number(data.slice(0, 4));
  const mes = Number(data.slice(5, 7));
  const dia = Number(data.slice(8, 10));
  if (mes < 3) ano -= 1;
  return (
    ano + Math.floor(ano / 4) - Math.floor(ano / 100) + Math.floor(ano / 400) + deslocamentoDoMes[mes - 1] + dia
  ) % 7;
}

function ehFimDeSemana(data: string): boolean {
  const dia = diaDaSemana(data);
  return dia === 0 || dia === 6;
}

/** Dia útil: não é sábado, domingo, nem um dos dias sem expediente em naoUteis. */
export function ehDiaUtil(data: string, naoUteis: ReadonlySet<string>): boolean {
  return !ehFimDeSemana(data) && !naoUteis.has(data);
}

/** O próprio dia, se for útil, ou o próximo dia útil. */
export function proximoDiaUtil(data: string, naoUteis: ReadonlySet<string>): string {
  let atual = data;
  while (!ehDiaUtil(atual, naoUteis)) atual = somarDias(atual, 1);
  return atual;
}

/** O primeiro dia útil depois da data, mesmo que a própria data seja útil. */
export function proximoDiaUtilEstrito(data: string, naoUteis: ReadonlySet<string>): string {
  return proximoDiaUtil(somarDias(data, 1), naoUteis);
}

/**
 * O n-ésimo dia útil depois da data, sem contar a própria data. Com n = 0
 * devolve a própria data.
 */
export function somarDiasUteis(inicio: string, n: number, naoUteis: ReadonlySet<string>): string {
  validarData(inicio);
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new RangeError(`n deve ser um inteiro >= 0, recebido: ${n}`);
  }
  let atual = inicio;
  for (let contados = 0; contados < n; ) {
    atual = somarDias(atual, 1);
    if (ehDiaUtil(atual, naoUteis)) contados += 1;
  }
  return atual;
}

/**
 * Domingo de Páscoa do ano, pelo calendário gregoriano. Algoritmo de
 * Meeus/Jones/Butcher, válido de 1583 em diante.
 */
export function pascoa(ano: number): string {
  if (!Number.isSafeInteger(ano) || ano < PRIMEIRO_ANO || ano > 9999) {
    throw new RangeError(`ano deve ser um inteiro entre ${PRIMEIRO_ANO} e 9999, recebido: ${ano}`);
  }
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

const prefixoDoAno = (ano: number) => String(ano).padStart(4, '0');

// Redação da Lei 662/1949, art. 1º, dada pela Lei 10.607/2002.
const LEI_FERIADOS = 'Lei 662/1949, art. 1º, com redação da Lei 10.607/2002';

/**
 * Feriados nacionais por lei federal do ano, em ordem de data. São os únicos
 * que nascem confirmados.
 */
export function feriadosNacionais(ano: number): FeriadoCalculado[] {
  pascoa(ano); // valida o ano com a mesma regra
  const doAno = (mesDia: string) => `${prefixoDoAno(ano)}-${mesDia}`;
  const nacional = (mesDia: string, descricao: string, fonte: string): FeriadoCalculado =>
    ({ data: doAno(mesDia), descricao, abrangencia: 'nacional', uf: null, confirmado: true, fonte });

  const feriados = [
    nacional('01-01', 'Confraternização Universal', LEI_FERIADOS),
    nacional('04-21', 'Tiradentes', LEI_FERIADOS),
    nacional('05-01', 'Dia do Trabalho', LEI_FERIADOS),
    nacional('09-07', 'Independência do Brasil', LEI_FERIADOS),
    nacional('10-12', 'Nossa Senhora Aparecida', 'Lei 6.802/1980'),
    nacional('11-02', 'Finados', LEI_FERIADOS),
    nacional('11-15', 'Proclamação da República', LEI_FERIADOS),
    nacional('12-25', 'Natal', LEI_FERIADOS),
  ];
  // Dia Nacional de Zumbi e da Consciência Negra: feriado nacional desde 2024.
  if (ano >= 2024) {
    feriados.push(nacional('11-20', 'Dia Nacional de Zumbi e da Consciência Negra', 'Lei 14.759/2023'));
  }
  return feriados.sort((x, y) => (x.data < y.data ? -1 : 1));
}

// Na Justiça Federal, a Lei 5.010/1966, art. 62, lista os feriados forenses;
// na Justiça Estadual, valem a lei de organização judiciária e os atos do
// tribunal. Cada dia abaixo cita só a fonte que de fato o trata.
const LEI_5010 = 'Lei 5.010/1966, art. 62';

/**
 * Feriados forenses e religiosos típicos do ano para a UF, todos a confirmar,
 * em ordem de data. NÃO é a lista completa: ficam de fora, para a advogada
 * conferir no calendário do tribunal, a Quarta-feira Santa e os dias 11/08 e
 * 01/11 do art. 62 da Lei 5.010/1966, os feriados de comarca, os atos avulsos
 * do tribunal e a Quarta-feira de Cinzas, que é expediente reduzido.
 */
export function feriadosForenses(ano: number, uf: string): FeriadoCalculado[] {
  const domingoDePascoa = pascoa(ano);
  if (!/^[A-Z]{2}$/.test(uf)) {
    throw new RangeError(`uf deve ter duas letras maiúsculas, recebido: ${uf}`);
  }
  const doAno = (mesDia: string) => `${prefixoDoAno(ano)}-${mesDia}`;
  const forense = (data: string, descricao: string, fonte: string): FeriadoCalculado =>
    ({ data, descricao, abrangencia: 'forense', uf, confirmado: false, fonte });

  const feriados = [
    forense(somarDias(domingoDePascoa, -48), 'Carnaval, segunda-feira',
      `${LEI_5010}, III, na Justiça Federal; na Estadual, ato do tribunal`),
    forense(somarDias(domingoDePascoa, -47), 'Carnaval, terça-feira',
      `${LEI_5010}, III, na Justiça Federal; na Estadual, ato do tribunal`),
    forense(somarDias(domingoDePascoa, -3), 'Quinta-feira Santa',
      `${LEI_5010}, II, na Justiça Federal; na Estadual, ato do tribunal`),
    forense(somarDias(domingoDePascoa, -2), 'Sexta-feira Santa',
      `Lei 9.093/1995, art. 2º, por lei municipal; ${LEI_5010}, II, na Justiça Federal`),
    forense(somarDias(domingoDePascoa, 60), 'Corpus Christi',
      'Lei 9.093/1995, art. 2º, por lei municipal; no fórum, ato do tribunal'),
    forense(doAno('12-08'), 'Dia da Justiça',
      `${LEI_5010}, IV, na Justiça Federal; na Estadual, ato do tribunal`),
  ];

  // Fórum fechado de 20/12 a 06/01. Cada ano tem as duas pontas: o começo de
  // janeiro, que vem do fim do ano anterior, e o fim de dezembro.
  const fechado = `${LEI_5010}, I, na Justiça Federal; na Estadual, ato do tribunal`;
  for (let dia = 1; dia <= 6; dia++) {
    feriados.push(forense(doAno(`01-${String(dia).padStart(2, '0')}`), 'Fórum fechado de fim de ano', fechado));
  }
  for (let dia = 20; dia <= 31; dia++) {
    feriados.push(forense(doAno(`12-${dia}`), 'Fórum fechado de fim de ano', fechado));
  }

  return feriados.sort((x, y) => (x.data < y.data ? -1 : 1));
}

/**
 * Monta o conjunto de dias sem expediente de uma UF a partir das linhas da
 * tabela feriado. Só entra feriado confirmado, e só o nacional ou o da própria
 * UF: o forense de MG não vale para outro estado.
 */
export function montarNaoUteis(feriados: ReadonlyArray<FeriadoDoCalendario>, uf: string): Set<string> {
  if (!/^[A-Z]{2}$/.test(uf)) {
    throw new RangeError(`uf deve ter duas letras maiúsculas, recebido: ${uf}`);
  }
  return new Set(
    feriados
      .filter((f) => f.confirmado && (f.abrangencia === 'nacional' || f.uf === uf))
      .map((f) => f.data),
  );
}

/** A data cai na suspensão do art. 220 do CPC, de 20/12 a 20/01, inclusive? */
export function ehRecesso(data: string): boolean {
  validarData(data);
  const mesDia = data.slice(5);
  return mesDia >= '12-20' || mesDia <= '01-20';
}

/**
 * Calcula o prazo a partir da disponibilização no Diário de Justiça eletrônico.
 *
 * naoUteis: dias sem expediente forense já confirmados, montados por
 * montarNaoUteis. A suspensão do art. 220 não entra aqui; é aplicada por
 * dentro, só na contagem em dias úteis.
 */
export function calcularPrazo(
  dataDisponibilizacao: string,
  dias: number,
  tipoContagem: TipoContagem,
  naoUteis: ReadonlySet<string>,
): PrazoCalculado {
  validarData(dataDisponibilizacao);
  if (!Number.isSafeInteger(dias) || dias < 1 || dias > DIAS_MAXIMOS) {
    throw new RangeError(`dias deve ser um inteiro de 1 a ${DIAS_MAXIMOS}, recebido: ${dias}`);
  }
  if (tipoContagem !== 'uteis' && tipoContagem !== 'corridos') {
    throw new RangeError(`tipoContagem deve ser 'uteis' ou 'corridos', recebido: ${tipoContagem}`);
  }

  // 1. Publicação. CPC, art. 224, § 2º (e Lei 11.419/2006, art. 4º, § 3º):
  //    considera-se data da publicação o primeiro dia útil seguinte ao da
  //    disponibilização. Se o fórum fechado de 20/12 a 06/01 estiver
  //    confirmado em naoUteis, a publicação de uma disponibilização nesse
  //    período vai para o primeiro dia útil a partir de 07/01. A suspensão do
  //    art. 220 não adia a publicação.
  const dataPublicacao = proximoDiaUtilEstrito(dataDisponibilizacao, naoUteis);

  if (tipoContagem === 'uteis') {
    // Dia que conta para o prazo: útil e fora da suspensão do art. 220.
    const contaParaPrazo = (data: string) => ehDiaUtil(data, naoUteis) && !ehRecesso(data);

    // 2. Início. CPC, art. 224, § 3º: a contagem começa no primeiro dia útil
    //    que seguir ao da publicação. O caput exclui o dia do começo, que é o
    //    da publicação. Publicação até 20/01 dentro da suspensão: o início fica
    //    para o primeiro dia útil depois de 20/01 (art. 220).
    let dataInicio = somarDias(dataPublicacao, 1);
    while (!contaParaPrazo(dataInicio)) dataInicio = somarDias(dataInicio, 1);

    // 3. Vencimento. CPC, art. 219: só os dias úteis contam, e o início é o
    //    dia 1. Art. 220: os dias suspensos não contam. Art. 224, caput:
    //    inclui o dia do vencimento.
    let dataVencimento = dataInicio;
    for (let contados = 1; contados < dias; ) {
      dataVencimento = somarDias(dataVencimento, 1);
      if (contaParaPrazo(dataVencimento)) contados += 1;
    }
    return { dataPublicacao, dataInicio, dataVencimento };
  }

  // Corridos: só a mecânica de contar todos os dias. NÃO está coberta aqui
  // nenhuma regra de suspensão, nem a do art. 220 do CPC nem a do processo
  // penal (CPP, art. 798 e art. 798-A). Um prazo em dias corridos que atravesse
  // o recesso precisa ter a regra confirmada por uma advogada.
  // 2. Início: primeiro dia útil depois da publicação (art. 224, § 3º).
  const dataInicio = proximoDiaUtilEstrito(dataPublicacao, naoUteis);
  // 3. Vencimento: o início é o dia 1 e todos os dias contam. Vencimento em dia
  //    sem expediente é prorrogado para o primeiro dia útil seguinte
  //    (art. 224, § 1º).
  const dataVencimento = proximoDiaUtil(somarDias(dataInicio, dias - 1), naoUteis);
  return { dataPublicacao, dataInicio, dataVencimento };
}

/**
 * Janela do calendário que o cálculo de um prazo pode consultar, em anos
 * inteiros: de 1º de janeiro do ano da disponibilização a 31 de dezembro do
 * ano em que caem 2 × dias + 60 dias corridos depois dela. Quem chama lê da
 * tabela feriado só essa janela e confere, com anosSemFeriadoNacional, que
 * cada ano da disponibilização ao vencimento calculado está cadastrado.
 *
 * A folga cobre o pior caso com sobra: um ano tem uns 190 dias que contam
 * mesmo com fins de semana, os 32 dias da suspensão do art. 220 e uns 40
 * feriados confirmados, então cada dia de prazo gasta menos de 2 dias
 * corridos; os 60 cobrem a publicação e o início empurrados pelo fim de ano.
 * Anos inteiros, e não a data exata, para a conferência ser feita por ano: um
 * ano tocado só no fim, como numa disponibilização em 26/12, precisa ter os
 * nacionais dele nas linhas lidas.
 *
 * O cálculo só consulta datas da disponibilização ao vencimento. Por isso ele
 * é exato quando o vencimento cai dentro da janela, e quem chama confere isso
 * antes de gravar.
 */
export function janelaDoCalendario(dataDisponibilizacao: string, dias: number): { inicio: string; fim: string } {
  validarData(dataDisponibilizacao);
  if (!Number.isSafeInteger(dias) || dias < 1 || dias > DIAS_MAXIMOS) {
    throw new RangeError(`dias deve ser um inteiro de 1 a ${DIAS_MAXIMOS}, recebido: ${dias}`);
  }
  const anoDoFim = somarDias(dataDisponibilizacao, 2 * dias + 60).slice(0, 4);
  return { inicio: `${dataDisponibilizacao.slice(0, 4)}-01-01`, fim: `${anoDoFim}-12-31` };
}

/**
 * Anos do intervalo sem nenhum feriado nacional confirmado nas linhas lidas da
 * tabela. Ano sem linha não é ano sem feriado: é ano que ninguém cadastrou, e
 * calcular com ele vazio contaria 21/04, 01/05, 07/09 e os outros como dias
 * úteis. Quem chama recusa o prazo se a lista não vier vazia.
 *
 * O intervalo a conferir é da disponibilização ao vencimento calculado, não a
 * janela com folga. Isso é exato: o cálculo só consulta datas desse intervalo,
 * e um ano faltando só pode adiantar o vencimento, nunca atrasá-lo. Se o
 * vencimento calculado não chega ao ano faltante, aquele ano não foi
 * consultado; se chega, o ano entra no intervalo e o prazo é recusado.
 *
 * Obrigação de operação: a semente da migration 007 vai até 2031. Cada ano
 * seguinte precisa estar cadastrado antes de o primeiro prazo alcançá-lo, isto
 * é, antes de algum vencimento cair nele; senão a criação desse prazo é
 * recusada.
 */
export function anosSemFeriadoNacional(
  intervalo: { inicio: string; fim: string },
  feriados: ReadonlyArray<FeriadoDoCalendario>,
): number[] {
  validarData(intervalo.inicio);
  validarData(intervalo.fim);
  const cadastrados = new Set(
    feriados.filter((f) => f.confirmado && f.abrangencia === 'nacional').map((f) => Number(f.data.slice(0, 4))),
  );
  const anos: number[] = [];
  for (let ano = Number(intervalo.inicio.slice(0, 4)); ano <= Number(intervalo.fim.slice(0, 4)); ano += 1) {
    if (!cadastrados.has(ano)) anos.push(ano);
  }
  return anos;
}

// As 26 UFs e o Distrito Federal.
const UFS: ReadonlySet<string> = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

/**
 * UF em maiúsculas, sem espaços em volta, ou null se não for uma das 27 UFs.
 * A uf_oab é digitada pela usuária e a tabela não a valida; um par de letras
 * que não é UF, como 'XX', perderia sem aviso os feriados da UF certa.
 */
export function normalizarUf(uf: string | null | undefined): string | null {
  const normalizada = (uf ?? '').trim().toUpperCase();
  return UFS.has(normalizada) ? normalizada : null;
}
