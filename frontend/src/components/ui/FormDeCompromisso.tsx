import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  compromissoSchema, type CampoDoCompromisso, type CompromissoFormData, type CompromissoValidado,
} from '../../lib/validations/compromisso';
import type { OpcaoDeVinculo } from '../../types/compromisso';
import {
  COMPROMISSO_VAZIO, ROTULO_DO_TIPO, TIPOS_DE_COMPROMISSO, type ErroAoSalvarCompromisso,
} from '../../utils/compromisso';
import { Button } from './Button';
import { Input } from './Input';
import { Textarea } from './TextArea';

type TipoDeVinculo = 'nenhum' | 'processo' | 'cliente';

interface FormDeCompromissoProps {
  // Nome do form para o leitor de tela: 'Novo Compromisso' ou 'Editar Compromisso'.
  titulo: string;
  // Valores do compromisso que está sendo editado; vazio para criar um novo.
  valoresIniciais?: CompromissoFormData;
  // O que o form oferece para vincular.
  processos: OpcaoDeVinculo[];
  clientes: OpcaoDeVinculo[];
  // A lista chegou: o vínculo gravado que não está nela já não é visível. Antes
  // disso (carregando, ou a lista falhou), não dá para saber.
  processosCarregados?: boolean;
  clientesCarregados?: boolean;
  enviando: boolean;
  // Erro geral do último envio, mostrado acima dos botões.
  erro: string | null;
  // Grava pelo useCompromissos (criar ou atualizar) e devolve o erro por campo
  // do ResultadoDaGravacao, vazio quando gravou. A mensagem geral desse
  // resultado volta pelo erro acima.
  onEnviar: (dados: CompromissoValidado) => Promise<ErroAoSalvarCompromisso['campos']>;
  // A validação do form falhou: o alerta do servidor de antes já não vale.
  onFormInvalido: () => void;
  onCancelar: () => void;
}

function vinculoDe(valores: CompromissoFormData): TipoDeVinculo {
  if (valores.processoId) return 'processo';
  if (valores.clienteId) return 'cliente';
  return 'nenhum';
}

// Vínculo gravado que não está nas opções (o compartilhamento foi revogado, ou
// a lista ainda não chegou): continua como opção, com o valor gravado, para
// salvar a edição não o apagar sem a usuária pedir. O rótulo nunca mostra o id.
function comOGravado(opcoes: OpcaoDeVinculo[], gravado: string, rotulo: 'Processo' | 'Cliente', carregada: boolean): OpcaoDeVinculo[] {
  const id = Number(gravado);
  if (!gravado || opcoes.some(o => o.id === id)) return opcoes;
  const vinculado = rotulo === 'Processo' ? 'Processo vinculado' : 'Cliente vinculado';
  return [...opcoes, { id, rotulo: carregada ? `${rotulo} não disponível` : vinculado }];
}

// Select com rótulo e erro ligados, como o Input. O ref do register chega como
// prop (React 19) e vai para o select.
function Selecao({ id, label, erro, children, ...rest }: {
  id: string; label: string; erro?: string; children: ReactNode;
} & ComponentProps<'select'>) {
  return (
    <div className="flex flex-col gap-2 w-full text-left">
      <label className="input-label" htmlFor={id}>{label}</label>
      <select
        id={id}
        className={`input-base ${erro ? 'input-error' : ''}`}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${id}-erro` : undefined}
        {...rest}
      >
        {children}
      </select>
      {erro && <span id={`${id}-erro`} className="input-error-msg">{erro}</span>}
    </div>
  );
}

// Form de compromisso: cria um novo ou edita um que já existe. A trava e o erro
// do envio moram em quem o usa, como no form de prazo. O vínculo é um só: o
// seletor escolhe processo, cliente ou nenhum, e trocar limpa o outro.
export function FormDeCompromisso({
  titulo, valoresIniciais = COMPROMISSO_VAZIO, processos, clientes, processosCarregados = false, clientesCarregados = false,
  enviando, erro, onEnviar, onFormInvalido, onCancelar,
}: FormDeCompromissoProps) {
  const id = useId();
  const [vinculo, setVinculo] = useState<TipoDeVinculo>(() => vinculoDe(valoresIniciais));
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<CompromissoFormData, unknown, CompromissoValidado>({
    resolver: zodResolver(compromissoSchema),
    defaultValues: valoresIniciais,
  });

  function trocarVinculo(novo: TipoDeVinculo) {
    setVinculo(novo);
    if (novo !== 'processo') setValue('processoId', '');
    if (novo !== 'cliente') setValue('clienteId', '');
  }

  async function enviar(dados: CompromissoValidado) {
    // Escolheu vincular, mas não a quem: não salva como avulso sem avisar.
    if (vinculo === 'processo' && dados.processoId === null) {
      setError('processoId', { message: 'Escolha o processo' });
      onFormInvalido();
      return;
    }
    if (vinculo === 'cliente' && dados.clienteId === null) {
      setError('clienteId', { message: 'Escolha o cliente' });
      onFormInvalido();
      return;
    }
    const campos = await onEnviar(dados);
    for (const [campo, msg] of Object.entries(campos)) {
      setError(campo as CampoDoCompromisso, { message: msg });
    }
  }

  const opcoesDeProcesso = comOGravado(processos, valoresIniciais.processoId, 'Processo', processosCarregados);
  const opcoesDeCliente = comOGravado(clientes, valoresIniciais.clienteId, 'Cliente', clientesCarregados);

  return (
    <form className="prazo-form" onSubmit={handleSubmit(enviar, onFormInvalido)} noValidate aria-label={titulo}>
      <div className="prazo-form-campos">
        <Selecao id={`${id}-tipo`} label="Tipo" erro={errors.tipo?.message} autoFocus {...register('tipo')}>
          <option value="">Escolha o tipo</option>
          {TIPOS_DE_COMPROMISSO.map(tipo => <option key={tipo} value={tipo}>{ROTULO_DO_TIPO[tipo]}</option>)}
        </Selecao>
        <Input
          id={`${id}-titulo`}
          label="Título"
          autoComplete="off"
          {...register('titulo')}
          error={errors.titulo?.message}
        />
      </div>

      <Input id={`${id}-data`} label="Data" type="date" {...register('data')} error={errors.data?.message} />
      {/* Início e fim na mesma linha: o intervalo de hora fica junto. */}
      <div className="prazo-form-campos">
        <Input
          id={`${id}-hora-inicio`}
          label="Hora de início"
          opcional
          type="time"
          {...register('horaInicio')}
          error={errors.horaInicio?.message}
        />
        <Input
          id={`${id}-hora-fim`}
          label="Hora de fim"
          opcional
          type="time"
          {...register('horaFim')}
          error={errors.horaFim?.message}
        />
      </div>
      <Input
        id={`${id}-lembrete`}
        label="Lembrete, em dias antes"
          opcional
        inputMode="numeric"
        autoComplete="off"
        {...register('lembreteDias')}
        error={errors.lembreteDias?.message}
      />

      <Input id={`${id}-local`} label="Local" opcional autoComplete="off" {...register('local')} error={errors.local?.message} />
      <Textarea
        id={`${id}-descricao`}
        label="Descrição"
          opcional
        rows={2}
        {...register('descricao')}
        error={errors.descricao?.message}
      />

      <div className="prazo-form-campos">
        <Selecao
          id={`${id}-vinculo`}
          label="Vínculo"
          value={vinculo}
          onChange={e => trocarVinculo(e.target.value as TipoDeVinculo)}
        >
          <option value="nenhum">Nenhum</option>
          <option value="processo">Processo</option>
          <option value="cliente">Cliente</option>
        </Selecao>
        {vinculo === 'processo' && (
          <Selecao id={`${id}-processo`} label="Processo" erro={errors.processoId?.message} {...register('processoId')}>
            <option value="">Escolha o processo</option>
            {opcoesDeProcesso.map(p => <option key={p.id} value={String(p.id)}>{p.rotulo}</option>)}
          </Selecao>
        )}
        {vinculo === 'cliente' && (
          <Selecao id={`${id}-cliente`} label="Cliente" erro={errors.clienteId?.message} {...register('clienteId')}>
            <option value="">Escolha o cliente</option>
            {opcoesDeCliente.map(c => <option key={c.id} value={String(c.id)}>{c.rotulo}</option>)}
          </Selecao>
        )}
      </div>

      {erro && <div className="alert-error mb-0" role="alert">{erro}</div>}

      <div className="prazo-form-acoes">
        <Button
          type="button"
          variant="secondary"
          fullWidth={false}
          aria-disabled={enviando}
          onClick={onCancelar}
        >
          Cancelar
        </Button>
        {/* aria-disabled em vez de disabled: o botão desabilitado perderia o foco.
            O clique repetido para na trava de quem usa o form. */}
        <Button type="submit" fullWidth={false} aria-disabled={enviando}>
          <span className="inline-flex items-center gap-2">
            {enviando && (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-lawfy-on-primary/30 border-t-lawfy-on-primary"
                aria-hidden="true"
              />
            )}
            {enviando ? 'Salvando Compromisso…' : 'Salvar Compromisso'}
          </span>
        </Button>
      </div>
    </form>
  );
}
