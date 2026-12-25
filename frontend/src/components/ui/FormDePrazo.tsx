import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { prazoSchema, type PrazoFormData, type PrazoValidado } from '../../lib/validations/prazo';
import type { CampoDoPrazo, ErroAoAbrirPrazo } from '../../utils/prazo';
import { Button } from './Button';
import { Input } from './Input';
import { Textarea } from './TextArea';

interface FormDePrazoProps {
  // Nome do form para o leitor de tela: 'Abrir Prazo' ou 'Editar Prazo'.
  titulo: string;
  // Valores do prazo que está sendo editado; vazio para abrir um novo.
  valoresIniciais?: PrazoFormData;
  enviando: boolean;
  // Erro geral do último envio, mostrado acima dos botões.
  erro: string | null;
  onEnviar: (dados: PrazoValidado) => Promise<ErroAoAbrirPrazo['campos']>;
  // A validação do form falhou: o alerta do servidor de antes já não vale.
  onFormInvalido: () => void;
  onCancelar: () => void;
}

const VAZIO: PrazoFormData = { dias: '', tipoContagem: 'uteis', descricao: '', responsavel: '' };

// Form de prazo: abre um novo na intimação ou edita um que já existe. A trava e
// o erro do envio moram em quem o usa, que segue montado com o form fechado.
export function FormDePrazo({
  titulo, valoresIniciais = VAZIO, enviando, erro, onEnviar, onFormInvalido, onCancelar,
}: FormDePrazoProps) {
  const id = useId();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PrazoFormData, unknown, PrazoValidado>({
    resolver: zodResolver(prazoSchema),
    defaultValues: valoresIniciais,
  });
  async function enviar(dados: PrazoValidado) {
    const campos = await onEnviar(dados);
    for (const [campo, msg] of Object.entries(campos)) {
      setError(campo as CampoDoPrazo, { message: msg });
    }
  }

  const idContagem = `${id}-contagem`;

  return (
    <form className="prazo-form prazo-form-compacto" onSubmit={handleSubmit(enviar, onFormInvalido)} noValidate aria-label={titulo}>
      <div className="prazo-form-linha">
        <Input
          id={`${id}-dias`}
          label="Dias do prazo"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          {...register('dias')}
          error={errors.dias?.message}
        />
        <div className="flex flex-col gap-2 w-full text-left">
          <label className="input-label" htmlFor={idContagem}>Contagem</label>
          <select
            id={idContagem}
            className={`input-base ${errors.tipoContagem ? 'input-error' : ''}`}
            aria-invalid={errors.tipoContagem ? true : undefined}
            aria-describedby={errors.tipoContagem ? `${idContagem}-erro` : undefined}
            {...register('tipoContagem')}
          >
            <option value="uteis">Dias úteis</option>
            <option value="corridos">Dias corridos</option>
          </select>
          {errors.tipoContagem && (
            <span id={`${idContagem}-erro`} className="input-error-msg">{errors.tipoContagem.message}</span>
          )}
        </div>
        <Input
          id={`${id}-responsavel`}
          label="Responsável"
          opcional
          autoComplete="off"
          {...register('responsavel')}
          error={errors.responsavel?.message}
        />
      </div>

      {/* Descrição e botões na mesma linha, para o form ficar baixo no cartão. */}
      <div className="prazo-form-fim">
        <Textarea
          id={`${id}-descricao`}
          label="Descrição"
          opcional
          rows={1}
          {...register('descricao')}
          error={errors.descricao?.message}
        />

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
              O clique repetido para na trava do enviar. */}
          <Button type="submit" fullWidth={false} aria-disabled={enviando}>
            <span className="inline-flex items-center gap-2">
              {enviando && (
                <span
                  className="h-4 w-4 animate-spin rounded-full border-2 border-lawfy-on-primary/30 border-t-lawfy-on-primary"
                  aria-hidden="true"
                />
              )}
              {enviando ? 'Salvando Prazo…' : 'Salvar Prazo'}
            </span>
          </Button>
        </div>
      </div>

      {erro && <div className="alert-error mb-0" role="alert">{erro}</div>}
    </form>
  );
}
