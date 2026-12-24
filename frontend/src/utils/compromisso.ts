import type { Compromisso, DadosDoCompromisso, TipoDeCompromisso } from '../types/compromisso';
import type { CampoDoCompromisso, CompromissoFormData } from '../lib/validations/compromisso';
import type { RespostaDeErro } from './prazo';

// Espelha TIPOS_DE_COMPROMISSO de backend/src/schemas/compromissoSchema.ts.
export const TIPOS_DE_COMPROMISSO = ['audiencia', 'reuniao', 'pericia', 'sustentacao', 'outro'] as const satisfies readonly TipoDeCompromisso[];

// As regras da hora têm uma mensagem só: quando o form barra
// (lib/validations/compromisso.ts) e quando o servidor barra (abaixo). Moram aqui
// porque a validação já importa daqui; o contrário faria um ciclo de import.
export const MSG_HORA_FINAL = 'A hora final deve ser igual ou posterior à inicial';
export const MSG_HORA_INVALIDA = 'Hora inválida, use HH:MM';

export const ROTULO_DO_TIPO: Record<TipoDeCompromisso, string> = {
  audiencia: 'Audiência',
  reuniao: 'Reunião',
  pericia: 'Perícia',
  sustentacao: 'Sustentação oral',
  outro: 'Outro',
};

// Valores do form de criar: sem tipo escolhido, sem horas e sem vínculo.
export const COMPROMISSO_VAZIO: CompromissoFormData = {
  tipo: '', titulo: '', data: '', horaInicio: '', horaFim: '', local: '', descricao: '',
  processoId: '', clienteId: '', lembreteDias: '',
};

// O compromisso como valores iniciais do form de editar.
export function valoresDoCompromisso(c: Compromisso): CompromissoFormData {
  return {
    tipo: c.tipo,
    titulo: c.titulo,
    data: c.data,
    horaInicio: c.horaInicio ?? '',
    horaFim: c.horaFim ?? '',
    local: c.local ?? '',
    descricao: c.descricao ?? '',
    processoId: c.processoId === null ? '' : String(c.processoId),
    clienteId: c.clienteId === null ? '' : String(c.clienteId),
    lembreteDias: c.lembreteDias === null ? '' : String(c.lembreteDias),
  };
}

export interface ErroAoSalvarCompromisso {
  // Mensagem geral, mostrada acima dos botões do form.
  mensagem: string;
  // Erro por campo, quando o servidor aponta o campo.
  campos: Partial<Record<CampoDoCompromisso, string>>;
}

// Resultado de criar ou atualizar pelo useCompromissos: o gravado, ou o erro já
// traduzido para o form.
export type ResultadoDaGravacao =
  | { ok: true; compromisso: Compromisso }
  | { ok: false; erro: ErroAoSalvarCompromisso };

// Mensagem por campo sem ponto final, como as do form.
const MENSAGEM_DO_CAMPO: Record<CampoDoCompromisso, string> = {
  tipo: 'Escolha o tipo do compromisso',
  titulo: 'Informe o título, com no máximo 200 caracteres',
  data: 'Informe uma data válida',
  horaInicio: MSG_HORA_INVALIDA,
  horaFim: MSG_HORA_INVALIDA,
  local: 'O local deve ter no máximo 300 caracteres',
  descricao: 'A descrição deve ter no máximo 2000 caracteres',
  processoId: 'Escolha um processo válido',
  clienteId: 'Escolha um cliente válido, e só um vínculo',
  lembreteDias: 'O lembrete deve ser um número inteiro de 0 a 365 dias',
};

function ehCampoDoCompromisso(campo: unknown): campo is CampoDoCompromisso {
  return typeof campo === 'string' && Object.hasOwn(MENSAGEM_DO_CAMPO, campo);
}

function textoDoErro(corpo: unknown): string {
  if (corpo && typeof corpo === 'object' && 'erro' in corpo && typeof corpo.erro === 'string') return corpo.erro;
  return '';
}

// Campo e mensagem de cada item de details do 400 de validação da rota.
function camposDoErro(corpo: unknown): { campo: unknown; mensagem: string }[] {
  if (corpo && typeof corpo === 'object' && 'details' in corpo && Array.isArray(corpo.details)) {
    return corpo.details.map((d: unknown) => (d && typeof d === 'object'
      ? { campo: 'campo' in d ? d.campo : null, mensagem: 'mensagem' in d && typeof d.mensagem === 'string' ? d.mensagem : '' }
      : { campo: null, mensagem: '' }));
  }
  return [];
}

// A regra da hora final, pelo refine da rota ou pela CHECK do banco.
const ehHoraFinalAntes = (texto: string) => /hora final deve ser igual ou posterior/i.test(texto);

const CONFIRA = 'Confira a agenda antes de tentar de novo, para não duplicar o compromisso.';

// Erro de POST /compromissos (criar) ou PATCH /compromissos/:id (editar) em
// mensagem legível. O texto do backend só serve para reconhecer o caso; o que
// aparece é sempre texto daqui, nunca o corpo cru. dados é o corpo enviado, para
// o 403 apontar o vínculo que foi recusado.
//
// Criar não é idempotente: sem resposta, timeout e 5xx (a gravação pode ter
// acontecido antes da resposta se perder) pedem para conferir a agenda antes de
// tentar de novo. Editar manda o corpo inteiro e é idempotente: repetir é seguro.
export function erroAoSalvarCompromisso(
  acao: 'criar' | 'editar',
  resposta: RespostaDeErro,
  dados: Partial<DadosDoCompromisso>,
): ErroAoSalvarCompromisso {
  const naoFoi = acao === 'criar' ? 'O compromisso não foi salvo' : 'O compromisso não foi alterado';
  if (!resposta || resposta.status === 0 || resposta.status >= 500) {
    if (acao === 'editar') return { mensagem: 'Não foi possível confirmar a edição agora. Tente de novo.', campos: {} };
    return {
      mensagem: resposta
        ? `O servidor não confirmou o compromisso, e ele pode ter sido salvo mesmo assim. ${CONFIRA}`
        : `Sem resposta do servidor, e o compromisso pode ter sido salvo mesmo assim. ${CONFIRA}`,
      campos: {},
    };
  }
  const { status, corpo } = resposta;
  const texto = textoDoErro(corpo);

  if (status === 400) {
    const campos: ErroAoSalvarCompromisso['campos'] = {};
    for (const { campo, mensagem } of camposDoErro(corpo)) {
      if (!ehCampoDoCompromisso(campo)) continue;
      // horaFim aponta o formato ou a ordem: a da ordem leva a mensagem do form.
      campos[campo] = campo === 'horaFim' && ehHoraFinalAntes(mensagem) ? MSG_HORA_FINAL : MENSAGEM_DO_CAMPO[campo];
    }
    // A CHECK do banco, quando o Zod da rota não alcança o caso.
    if (ehHoraFinalAntes(texto)) campos.horaFim = MSG_HORA_FINAL;
    if (/não aos dois/i.test(texto)) campos.clienteId = MENSAGEM_DO_CAMPO.clienteId;
    if (Object.keys(campos).length) return { mensagem: `${naoFoi}. Confira os campos destacados.`, campos };
    return { mensagem: `${naoFoi}: o servidor recusou os dados. Confira e tente de novo.`, campos: {} };
  }
  // O RLS recusa o vínculo com processo ou cliente que a usuária não enxerga:
  // não existe, ou o compartilhamento foi revogado. Editar reavalia o vínculo
  // gravado mesmo quando só o título muda; a saída é trocar o vínculo.
  if (status === 403) {
    const campos: ErroAoSalvarCompromisso['campos'] = {};
    if (dados.processoId != null) campos.processoId = 'Este processo não está mais disponível para você; troque o vínculo para "Nenhum" ou escolha outro';
    if (dados.clienteId != null) campos.clienteId = 'Este cliente não está mais disponível para você; troque o vínculo para "Nenhum" ou escolha outro';
    return {
      mensagem: `${naoFoi}: o processo ou o cliente vinculado não está mais disponível para você. Troque o vínculo para "Nenhum" ou escolha outro, e salve de novo.`,
      campos,
    };
  }
  if (status === 401) {
    return { mensagem: 'Sua sessão expirou. Entre de novo para salvar o compromisso.', campos: {} };
  }
  // No POST, 404 é a rota que não existe: front e back em versões diferentes,
  // durante um deploy. O compromisso não foi salvo.
  if (status === 404 && acao === 'criar') {
    return { mensagem: 'O serviço de compromissos não está disponível agora. O compromisso não foi salvo; tente de novo em instantes.', campos: {} };
  }
  if (status === 404) {
    return { mensagem: 'Este compromisso não foi encontrado. Ele pode ter sido excluído; recarregue a agenda.', campos: {} };
  }
  return { mensagem: 'Não foi possível salvar o compromisso. Tente de novo.', campos: {} };
}

// Horário na agenda: '09:30 às 10:30', só o início, só o fim, ou 'Sem hora'.
export function horarioDoCompromisso(c: Pick<Compromisso, 'horaInicio' | 'horaFim'>): string {
  if (c.horaInicio && c.horaFim) return `${c.horaInicio} às ${c.horaFim}`;
  if (c.horaInicio) return c.horaInicio;
  if (c.horaFim) return `Até ${c.horaFim}`;
  return 'Sem hora';
}

// Lembrete na agenda: nulo é sem lembrete; 0 é no próprio dia.
export function textoDoLembrete(dias: number | null): string {
  if (dias === null) return 'Sem lembrete';
  if (dias === 0) return 'No dia';
  return `${dias} ${dias === 1 ? 'dia' : 'dias'} antes`;
}
