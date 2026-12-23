import { isAxiosError } from 'axios';
import type { EdicaoDePrazo, NovoPrazo, PrazoDaIntimacao, StatusPrazo } from '../types/intimacao';
import type { PrazoFormData, PrazoValidado } from '../lib/validations/prazo';
import { formatarDataIso } from './formatters';
import { seloDoPrazo } from './intimacao';

// Espelha DIAS_MAXIMOS de backend/src/utils/prazo.ts: o backend recusa acima disso.
export const DIAS_MAXIMOS = 3650;

export function paraNovoPrazo(dados: PrazoValidado): NovoPrazo {
  return {
    dias: dados.dias,
    tipoContagem: dados.tipoContagem,
    ...(dados.descricao ? { descricao: dados.descricao } : {}),
    ...(dados.responsavel ? { responsavel: dados.responsavel } : {}),
  };
}

export function paraEdicaoDePrazo(dados: PrazoValidado): EdicaoDePrazo {
  return {
    dias: dados.dias,
    tipoContagem: dados.tipoContagem,
    descricao: dados.descricao || null,
    responsavel: dados.responsavel || null,
  };
}

// O prazo como valores iniciais do form de editar.
export function valoresDoPrazo(prazo: PrazoDaIntimacao): PrazoFormData {
  return {
    dias: String(prazo.dias),
    tipoContagem: prazo.tipo_contagem,
    descricao: prazo.descricao ?? '',
    responsavel: prazo.responsavel ?? '',
  };
}

// Vencimento em destaque e o resto numa linha: "Vence em 10/02/2027" e
// "Início em 22/12/2026 · 15 dias úteis".
export function resumoDoPrazo(prazo: Pick<PrazoDaIntimacao, 'dias' | 'tipo_contagem' | 'data_inicio' | 'data_fim'>) {
  const unidade = prazo.tipo_contagem === 'uteis'
    ? (prazo.dias === 1 ? 'dia útil' : 'dias úteis')
    : (prazo.dias === 1 ? 'dia corrido' : 'dias corridos');
  return {
    vencimento: `Vence em ${formatarDataIso(prazo.data_fim)}`,
    detalhe: `Início em ${formatarDataIso(prazo.data_inicio)} · ${prazo.dias} ${unidade}`,
  };
}

const ROTULO_DA_SITUACAO: Record<StatusPrazo | 'vencido', string> = {
  aberto: 'Aberto',
  vencido: 'Vencido',
  cumprido: 'Cumprido',
  perdido: 'Perdido',
};

// Situação de um prazo na lista, com a mesma regra de vencido do selo da intimação.
export function situacaoDoPrazo(prazo: PrazoDaIntimacao, hoje: string) {
  const tipo = seloDoPrazo([prazo], hoje)!.tipo;
  return { tipo, rotulo: ROTULO_DA_SITUACAO[tipo] };
}

export type CampoDoPrazo = 'dias' | 'tipoContagem' | 'descricao' | 'responsavel';

export interface ErroAoAbrirPrazo {
  // Mensagem geral, mostrada acima dos botões do form.
  mensagem: string;
  // Erro por campo, quando o backend aponta o campo.
  campos: Partial<Record<CampoDoPrazo, string>>;
}

// Resposta HTTP de erro, ou null quando nem houve resposta (sem conexão, timeout).
// Status 0 é falha que não veio do HTTP.
export type RespostaDeErro = { status: number; corpo: unknown } | null;

export function respostaDoErro(erro: unknown): RespostaDeErro {
  if (isAxiosError(erro)) {
    return erro.response ? { status: erro.response.status, corpo: erro.response.data } : null;
  }
  return { status: 0, corpo: null };
}

const MENSAGEM_DO_CAMPO: Record<CampoDoPrazo, string> = {
  dias: `O prazo deve ser um número inteiro de 1 a ${DIAS_MAXIMOS} dias.`,
  tipoContagem: 'Escolha a contagem em dias úteis ou corridos.',
  descricao: 'A descrição deve ter no máximo 500 caracteres.',
  responsavel: 'O responsável deve ter no máximo 200 caracteres.',
};

function ehCampoDoPrazo(campo: unknown): campo is CampoDoPrazo {
  return typeof campo === 'string' && Object.hasOwn(MENSAGEM_DO_CAMPO, campo);
}

function textoDoErro(corpo: unknown): string {
  if (corpo && typeof corpo === 'object' && 'erro' in corpo && typeof corpo.erro === 'string') return corpo.erro;
  return '';
}

function camposDoErro(corpo: unknown): unknown[] {
  if (corpo && typeof corpo === 'object' && 'details' in corpo && Array.isArray(corpo.details)) {
    return corpo.details.map((d: unknown) => (d && typeof d === 'object' && 'campo' in d ? d.campo : null));
  }
  return [];
}

const RECARREGUE = 'Recarregue a página antes de tentar de novo, para não duplicar o prazo.';

// Erro de POST /intimacoes/:id/prazo em mensagem legível. O texto do backend
// só serve para reconhecer o caso; o que aparece é sempre texto daqui, nunca o
// corpo cru.
//
// Falha definitiva: 4xx, o 500 dos guards (que barram antes de gravar) e o 503
// do calendário. O prazo não foi aberto e a mensagem diz isso. Um 503 sem o
// texto do calendário (borda fora do ar, deploy) cai na mensagem genérica.
// Falha incerta: sem resposta, timeout, 502, 504 e o que não veio do HTTP. O
// insert pode ter gravado antes da resposta se perder, então a mensagem pede
// para recarregar antes de tentar de novo.
export function erroAoAbrirPrazo(resposta: RespostaDeErro): ErroAoAbrirPrazo {
  if (!resposta) {
    return { mensagem: `Sem resposta do servidor, e o prazo pode ter sido aberto mesmo assim. ${RECARREGUE}`, campos: {} };
  }
  const { status, corpo } = resposta;
  if (status === 0 || (status >= 500 && status !== 500 && status !== 503)) {
    return { mensagem: `O servidor não confirmou o prazo, e ele pode ter sido aberto mesmo assim. ${RECARREGUE}`, campos: {} };
  }
  const texto = textoDoErro(corpo);

  if (status === 400) {
    const campos: ErroAoAbrirPrazo['campos'] = {};
    for (const campo of camposDoErro(corpo)) {
      if (ehCampoDoPrazo(campo)) campos[campo] = MENSAGEM_DO_CAMPO[campo];
    }
    if (Object.keys(campos).length) {
      return { mensagem: 'O prazo não foi aberto. Confira os campos destacados.', campos };
    }
    if (/data de disponibiliza/i.test(texto)) {
      return { mensagem: 'Esta intimação chegou do DJEN sem data de disponibilização, então o prazo não pode ser calculado.', campos: {} };
    }
    if (/UF da OAB/i.test(texto)) {
      return { mensagem: 'A UF da OAB desta intimação é inválida. Corrija o cadastro da OAB para calcular o prazo.', campos: {} };
    }
    return { mensagem: 'O prazo não foi aberto: o servidor recusou os dados. Confira e tente de novo.', campos: {} };
  }
  if (status === 401) {
    return { mensagem: 'Sua sessão expirou. Entre de novo para abrir o prazo.', campos: {} };
  }
  if (status === 404) {
    return { mensagem: 'Intimação não encontrada. Ela pode ter sido removida; recarregue a página.', campos: {} };
  }
  const anoSemCalendario = /Calendário de (\d{4})/.exec(texto)?.[1];
  if (status === 503 && anoSemCalendario) {
    return {
      mensagem: `O calendário de feriados de ${anoSemCalendario} ainda não foi cadastrado, então o vencimento não pode ser calculado. O prazo não foi aberto.`,
      campos: {},
    };
  }
  if (status === 500) {
    return { mensagem: 'O vencimento não pôde ser calculado com segurança agora. O prazo não foi aberto; tente de novo em instantes.', campos: {} };
  }
  return { mensagem: 'Não foi possível abrir o prazo. Tente de novo.', campos: {} };
}

// Erro de PATCH /prazos/:id na edição, em mensagem legível, nunca o corpo cru.
// Editar é idempotente: repetir o mesmo corpo dá o mesmo prazo, então tentar de
// novo é seguro mesmo quando a resposta se perdeu. O 500 dos guards e o 503 do
// calendário barram antes de gravar.
export function erroAoEditarPrazo(resposta: RespostaDeErro): ErroAoAbrirPrazo {
  if (!resposta || resposta.status === 0 || (resposta.status >= 500 && resposta.status !== 500 && resposta.status !== 503)) {
    return { mensagem: 'Não foi possível confirmar a edição agora. Tente de novo.', campos: {} };
  }
  const { status, corpo } = resposta;
  const texto = textoDoErro(corpo);
  if (status === 400) {
    const campos: ErroAoAbrirPrazo['campos'] = {};
    for (const campo of camposDoErro(corpo)) {
      if (ehCampoDoPrazo(campo)) campos[campo] = MENSAGEM_DO_CAMPO[campo];
    }
    if (Object.keys(campos).length) {
      return { mensagem: 'O prazo não foi alterado. Confira os campos destacados.', campos };
    }
    return { mensagem: 'O prazo não foi alterado: o servidor recusou os dados. Confira e tente de novo.', campos: {} };
  }
  if (status === 401) {
    return { mensagem: 'Sua sessão expirou. Entre de novo para editar o prazo.', campos: {} };
  }
  if (status === 404) {
    return { mensagem: 'Este prazo não foi encontrado. Ele pode ter sido excluído; recarregue a página.', campos: {} };
  }
  const anoSemCalendario = /Calendário de (\d{4})/.exec(texto)?.[1];
  if (status === 503 && anoSemCalendario) {
    return {
      mensagem: `O calendário de feriados de ${anoSemCalendario} ainda não foi cadastrado, então o novo vencimento não pode ser calculado. O prazo não foi alterado.`,
      campos: {},
    };
  }
  if (status === 500) {
    return { mensagem: 'O novo vencimento não pôde ser calculado com segurança agora. O prazo não foi alterado; tente de novo em instantes.', campos: {} };
  }
  return { mensagem: 'Não foi possível editar o prazo. Tente de novo.', campos: {} };
}

// Erro de DELETE /prazos/:id em mensagem legível, nunca o corpo cru. Repetir é
// seguro: se a primeira tentativa já apagou, a segunda dá 404 e nada mais some.
export function erroAoRemoverPrazo(resposta: RespostaDeErro): string {
  if (!resposta || resposta.status === 0 || resposta.status >= 500) {
    return 'Não foi possível confirmar a exclusão agora. Tente de novo.';
  }
  if (resposta.status === 401) return 'Sua sessão expirou. Entre de novo para excluir o prazo.';
  if (resposta.status === 404) return 'Este prazo não foi encontrado. Ele pode já ter sido excluído; recarregue a página.';
  return 'Não foi possível excluir o prazo. Tente de novo.';
}
