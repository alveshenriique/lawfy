import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Info, Plus } from 'lucide-react';
import { intimacoesService } from '../../services/intimacoes';
import type { Intimacao, PrazoDaIntimacao } from '../../types/intimacao';
import { prazoSchema, type PrazoFormData, type PrazoValidado } from '../../lib/validations/prazo';
import {
  erroAoAbrirPrazo, paraNovoPrazo, respostaDoErro, resumoDoPrazo, situacaoDoPrazo,
  type CampoDoPrazo, type ErroAoAbrirPrazo,
} from '../../utils/prazo';
import { Button } from './Button';
import { Input } from './Input';
import { Textarea } from './TextArea';

interface PrazosDaIntimacaoProps {
  intimacao: Intimacao;
  // 'YYYY-MM-DD' de São Paulo, para marcar o prazo aberto já vencido.
  hoje: string;
  onPrazoCriado: (prazo: PrazoDaIntimacao) => void;
}

// Prazos de uma intimação, no detalhe dela: os que já existem e o form de abrir
// outro. Uma intimação pode ter vários prazos, então o botão fica sempre ali.
export function PrazosDaIntimacao({ intimacao, hoje, onPrazoCriado }: PrazosDaIntimacaoProps) {
  const idTitulo = useId();
  const [formAberto, setFormAberto] = useState(false);
  // Foco de volta no "Abrir prazo" quando o form fecha sem criar.
  const [focarBotao, setFocarBotao] = useState(false);
  const [idDoNovo, setIdDoNovo] = useState<string | null>(null);
  const novoRef = useRef<HTMLLIElement>(null);

  const prazos = [...intimacao.prazos].sort((a, b) => a.data_fim.localeCompare(b.data_fim));

  // O prazo recém-criado recebe o foco, e o leitor de tela lê o vencimento dele.
  useEffect(() => {
    if (idDoNovo) novoRef.current?.focus();
  }, [idDoNovo]);

  // A trava e o erro do envio moram aqui, não no form: a seção segue montada
  // com o form fechado e com o detalhe da intimação escondido.
  const [enviando, setEnviando] = useState(false);
  // Trava síncrona: um segundo clique ou Enter antes do re-render não cria outro prazo.
  const enviandoRef = useRef(false);
  const [erro, setErro] = useState<string | null>(null);

  // Devolve os erros por campo, para o form marcar; vazio quando deu certo.
  async function criar(dados: PrazoValidado): Promise<ErroAoAbrirPrazo['campos']> {
    if (enviandoRef.current) return {};
    enviandoRef.current = true;
    setEnviando(true);
    setErro(null);
    let prazo: PrazoDaIntimacao;
    try {
      prazo = await intimacoesService.criarPrazo(intimacao.id, paraNovoPrazo(dados));
    } catch (e) {
      console.error(e);
      const { mensagem, campos } = erroAoAbrirPrazo(respostaDoErro(e));
      setErro(mensagem);
      return campos;
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
    // Fora do try: uma falha daqui não pode virar "erro ao abrir" de um prazo já gravado.
    onPrazoCriado(prazo);
    setIdDoNovo(prazo.id);
    setFormAberto(false);
    return {};
  }

  return (
    <section className="prazos-secao" aria-labelledby={idTitulo}>
      <h3 id={idTitulo} className="cliente-detalhe-label">Prazos</h3>

      {prazos.length > 0 ? (
        <>
          <ul className="prazos-lista">
            {prazos.map(prazo => {
              const resumo = resumoDoPrazo(prazo);
              const situacao = situacaoDoPrazo(prazo, hoje);
              const novo = prazo.id === idDoNovo;
              return (
                <li
                  key={prazo.id}
                  ref={novo ? novoRef : undefined}
                  tabIndex={novo ? -1 : undefined}
                  className={`prazo-item ${novo ? 'prazo-item-novo' : ''}`}
                >
                  {novo && <span className="prazo-novo-tag">Prazo aberto agora</span>}
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="prazo-vencimento">{resumo.vencimento}</span>
                    <span className={`badge-prazo badge-prazo-${situacao.tipo}`}>{situacao.rotulo}</span>
                  </span>
                  <span className="prazo-detalhe">{resumo.detalhe}</span>
                  {prazo.descricao && <span className="prazo-texto">{prazo.descricao}</span>}
                  {prazo.responsavel && (
                    <span className="prazo-texto">
                      <span className="text-lawfy-text-soft">Responsável: </span>{prazo.responsavel}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="prazo-aviso">
            <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>
              Vencimento preliminar: considera só os feriados nacionais confirmados. Os feriados
              forenses dependem de confirmação no calendário.
            </span>
          </p>
        </>
      ) : (
        <p className="text-sm text-lawfy-text-soft">Nenhum prazo aberto para esta intimação.</p>
      )}

      {formAberto ? (
        <FormDePrazo
          enviando={enviando}
          erro={erro}
          onEnviar={criar}
          onFormInvalido={() => setErro(null)}
          onCancelar={() => {
            if (enviandoRef.current) return;
            setErro(null);
            setFormAberto(false);
            setFocarBotao(true);
          }}
        />
      ) : (
        <div className="prazo-abrir">
          <Button
            type="button"
            variant="secondary"
            fullWidth={false}
            autoFocus={focarBotao}
            onClick={() => { setFormAberto(true); setFocarBotao(false); setIdDoNovo(null); }}
          >
            <span className="inline-flex items-center gap-2">
              <Plus size={16} aria-hidden="true" />
              Abrir prazo
            </span>
          </Button>
        </div>
      )}
    </section>
  );
}

interface FormDePrazoProps {
  enviando: boolean;
  // Erro geral do último envio, mostrado acima dos botões.
  erro: string | null;
  onEnviar: (dados: PrazoValidado) => Promise<ErroAoAbrirPrazo['campos']>;
  // A validação do form falhou: o alerta do servidor de antes já não vale.
  onFormInvalido: () => void;
  onCancelar: () => void;
}

function FormDePrazo({ enviando, erro, onEnviar, onFormInvalido, onCancelar }: FormDePrazoProps) {
  const id = useId();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PrazoFormData, unknown, PrazoValidado>({
    resolver: zodResolver(prazoSchema),
    defaultValues: { dias: '', tipoContagem: 'uteis', descricao: '', responsavel: '' },
  });
  async function enviar(dados: PrazoValidado) {
    const campos = await onEnviar(dados);
    for (const [campo, msg] of Object.entries(campos)) {
      setError(campo as CampoDoPrazo, { message: msg });
    }
  }

  const idContagem = `${id}-contagem`;

  return (
    <form className="prazo-form" onSubmit={handleSubmit(enviar, onFormInvalido)} noValidate aria-label="Abrir prazo">
      <div className="prazo-form-campos">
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
      </div>

      <Textarea
        id={`${id}-descricao`}
        label="Descrição (opcional)"
        rows={2}
        {...register('descricao')}
        error={errors.descricao?.message}
      />
      <Input
        id={`${id}-responsavel`}
        label="Responsável (opcional)"
        autoComplete="off"
        {...register('responsavel')}
        error={errors.responsavel?.message}
      />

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
            O clique repetido para na trava do enviar. */}
        <Button type="submit" fullWidth={false} aria-disabled={enviando}>
          <span className="inline-flex items-center gap-2">
            {enviando && (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-lawfy-on-primary/30 border-t-lawfy-on-primary"
                aria-hidden="true"
              />
            )}
            {enviando ? 'Salvando prazo…' : 'Salvar prazo'}
          </span>
        </Button>
      </div>
    </form>
  );
}
