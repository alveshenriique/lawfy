import { useMemo, useState, type KeyboardEvent } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { isAxiosError } from 'axios';
import { Search, UserPlus, X, Plus, ChevronDown, ChevronUp, Pencil } from 'lucide-react';
import { Input } from './Input';
import { MaskedInput } from './MaskedInput';
import { Button } from './Button';
import { buscarEnderecoPorCep } from '../../services/cep';
import { devedorSchema, type DevedorFormData } from '../../lib/validations/devedor';
import { formatCpfCnpj } from '../../utils/formatters';
import { useAuth } from '../../hooks/useAuth';
import type { Devedor } from '../../types/devedor';

// Seleção de devedores de um processo, no modelo "busca que cria": a usuária
// busca entre os devedores que já vê e adiciona, ou cadastra um novo ali mesmo.
// Na tela, devedor aparece como "parte contrária"; no código o nome continua
// devedor (tabela, tipos, rotas).
//
// Quem cadastrou um devedor pode editá-lo pelo lápis no card; devedores de
// outra usuária (vistos por um processo compartilhado) só podem ser vinculados.
//
// Este componente fica DENTRO do <form> do ProcessoForm. Por isso:
//   - todo botão é type="button", para nenhum clique enviar o processo;
//   - o cadastro inline não é um <form> (form dentro de form é HTML inválido);
//   - Enter na busca e nos campos do cadastro é interceptado, para não enviar
//     o processo sem querer.

interface SeletorDevedoresProps {
  // Ids dos devedores selecionados: é o que vai em devedor_ids.
  value: number[];
  onChange: (ids: number[]) => void;
  // Devedores visíveis para a usuária (useDevedores). O RLS já limita a lista.
  devedores: Devedor[];
  // Cria o devedor e devolve o registro criado (useDevedores.createDevedor).
  onCriarDevedor: (data: DevedorFormData) => Promise<Devedor>;
  // Edita um devedor da própria usuária (useDevedores.updateDevedor).
  onEditarDevedor: (id: number, data: DevedorFormData) => Promise<Devedor>;
  disabled?: boolean;
}

// O formulário inline aberto: cadastro de um novo devedor ou edição de um existente.
type Formulario = { modo: 'novo' } | { modo: 'editar'; devedor: Devedor };

const MAX_RESULTADOS = 8;

// Minúsculas e sem acentos: "joão" encontra "Joao" e vice-versa.
function normalizar(texto: string) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

const somenteDigitos = (texto: string) => texto.replace(/\D/g, '');

// Texto que é só um documento (11 ou mais dígitos, sem letras) vira o CPF do
// cadastro novo; qualquer outro texto vira o nome.
function valoresIniciais(texto: string): Partial<DevedorFormData> {
  const ehDocumento = !/[a-zA-ZÀ-ÿ]/.test(texto) && somenteDigitos(texto).length >= 11;
  return ehDocumento ? { cpf_cnpj: texto.trim() } : { nome: texto.trim() };
}

// O banco devolve null nos campos vazios; o formulário trabalha com ''.
function valoresDoDevedor(d: Devedor): Partial<DevedorFormData> {
  return {
    nome: d.nome,
    cpf_cnpj: d.cpf_cnpj ?? '',
    telefone: d.telefone ?? '',
    cep: d.cep ?? '',
    logradouro: d.logradouro ?? '',
    numero: d.numero ?? '',
    complemento: d.complemento ?? '',
    bairro: d.bairro ?? '',
    cidade: d.cidade ?? '',
    estado: d.estado ?? '',
  };
}

function mensagemDeErro(err: unknown, modo: Formulario['modo']): string {
  // 403 só vem da edição: o RLS barra quem não cadastrou o devedor.
  if (isAxiosError(err) && err.response?.status === 403) {
    return 'Essa parte contrária foi cadastrada por outra usuária. Só ela pode editar os dados.';
  }
  if (isAxiosError(err) && err.response?.data) {
    const corpo = err.response.data as { erro?: string; details?: { mensagem: string }[] };
    if (corpo.details?.length) return corpo.details.map(d => d.mensagem).join('; ');
    if (corpo.erro) return corpo.erro;
  }
  return modo === 'editar'
    ? 'Não foi possível salvar as alterações da parte contrária.'
    : 'Não foi possível cadastrar a parte contrária.';
}

export function SeletorDevedores({ value, onChange, devedores, onCriarDevedor, onEditarDevedor, disabled }: SeletorDevedoresProps) {
  const { user } = useAuth();
  const [busca, setBusca] = useState('');
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  // Devedores cadastrados por este seletor, para exibir o selo "nova".
  const [novosIds, setNovosIds] = useState<Set<number>>(new Set());

  // Selecionados na ordem em que foram adicionados. Se um id ainda não estiver
  // na lista carregada (ex.: lista recarregando), o card mostra só o id.
  const selecionados = useMemo(
    () => value.map(id => devedores.find(d => d.id === id) ?? { id, nome: `Parte contrária ${id}`, cpf_cnpj: '', user_id: '' }),
    [value, devedores],
  );

  // Filtra só a lista já carregada: por nome (sem acento e sem maiúscula) ou
  // por CPF/CNPJ (só os dígitos, ignorando a máscara). Já selecionados somem.
  const resultados = useMemo(() => {
    const termo = normalizar(busca);
    if (!termo) return [];
    const digitos = somenteDigitos(busca);
    return devedores.filter(d =>
      !value.includes(d.id) &&
      (normalizar(d.nome).includes(termo) ||
        (digitos.length > 0 && somenteDigitos(d.cpf_cnpj).includes(digitos))),
    );
  }, [busca, devedores, value]);

  function adicionar(id: number) {
    if (!value.includes(id)) onChange([...value, id]);
    setBusca('');
  }

  function remover(id: number) {
    onChange(value.filter(x => x !== id));
  }

  async function cadastrar(data: DevedorFormData) {
    const criado = await onCriarDevedor(data);
    setNovosIds(prev => new Set(prev).add(criado.id));
    adicionar(criado.id);
    setFormulario(null);
  }

  // O card se atualiza sozinho: o hook recarrega a lista de devedores.
  async function salvarEdicao(id: number, data: DevedorFormData) {
    await onEditarDevedor(id, data);
    setFormulario(null);
  }

  function abrirEdicao(id: number) {
    const devedor = devedores.find(d => d.id === id);
    if (devedor) setFormulario({ modo: 'editar', devedor });
  }

  function aoTeclarNaBusca(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') e.preventDefault();
  }

  // Opção "Cadastrar novo devedor". Em destaque quando a busca não encontrou
  // ninguém; discreta, abaixo dos resultados, quando encontrou. O termo digitado
  // só aparece na segunda linha quando existe.
  function opcaoCadastrar(destaque: boolean) {
    const termo = busca.trim();
    return (
      <li>
        <button
          type="button"
          className={`w-full flex items-center gap-3 px-3 text-left text-lawfy-primary-strong transition-colors ${
            destaque
              ? 'py-3 bg-lawfy-primary-soft hover:bg-lawfy-primary-soft/70'
              : 'py-2 hover:bg-lawfy-primary-soft'
          }`}
          onClick={() => setFormulario({ modo: 'novo' })}
          disabled={disabled}
        >
          <UserPlus size={destaque ? 18 : 16} className="shrink-0" />
          <span className="min-w-0">
            <span className={`block text-sm ${destaque ? 'font-semibold' : 'font-medium'}`}>
              Cadastrar nova parte contrária
            </span>
            {termo && <span className="block text-xs text-lawfy-text truncate">{termo}</span>}
          </span>
        </button>
      </li>
    );
  }

  return (
    <div className="flex flex-col gap-3 w-full text-left">
      <div className="flex items-baseline gap-2">
        <span className="input-label">Partes contrárias</span>
        <span className="text-xs text-lawfy-text-soft">opcional</span>
      </div>

      {/* Estado 3: devedores já adicionados */}
      {selecionados.length > 0 && (
        <ul className="flex flex-col gap-2">
          {selecionados.map(d => (
            <li key={d.id} className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-lawfy-border bg-lawfy-surface">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-lawfy-text truncate">{d.nome}</span>
                  {novosIds.has(d.id) && <span className="badge-tipo badge-tipo-judicial">nova</span>}
                </div>
                {d.cpf_cnpj && <span className="text-xs text-lawfy-text-soft">{formatCpfCnpj(d.cpf_cnpj)}</span>}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {/* user_id vazio: card provisório, lista ainda carregando. */}
                {d.user_id && user && d.user_id === user.id && (
                  <button
                    type="button"
                    className="text-lawfy-text-muted hover:text-lawfy-primary-strong transition-colors p-1"
                    onClick={() => abrirEdicao(d.id)}
                    disabled={disabled}
                    aria-label={`Editar ${d.nome}`}
                    title="Editar"
                  >
                    <Pencil size={15} />
                  </button>
                )}
                {d.user_id && user && d.user_id !== user.id && (
                  <span className="text-xs text-lawfy-text-soft whitespace-nowrap mr-1">
                    cadastrada por outra usuária
                  </span>
                )}
                <button
                  type="button"
                  className="text-lawfy-text-muted hover:text-lawfy-error transition-colors p-1"
                  onClick={() => remover(d.id)}
                  disabled={disabled}
                  aria-label={`Remover ${d.nome}`}
                  title="Remover"
                >
                  <X size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Estado 4: cadastro ou edição inline */}
      {formulario ? (
        <CadastroDevedorInline
          // A key remonta o formulário ao trocar de modo ou de devedor editado,
          // para os campos começarem com os valores certos.
          key={formulario.modo === 'editar' ? `editar-${formulario.devedor.id}` : 'novo'}
          modo={formulario.modo}
          valores={formulario.modo === 'editar' ? valoresDoDevedor(formulario.devedor) : valoresIniciais(busca)}
          onSalvar={formulario.modo === 'editar'
            ? data => salvarEdicao(formulario.devedor.id, data)
            : cadastrar}
          onCancelar={() => setFormulario(null)}
          disabled={disabled}
        />
      ) : (
        <>
          {/* Estado 1: campo de busca */}
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-lawfy-text-soft pointer-events-none" />
            <input
              type="text"
              className="input-base pl-10!"
              placeholder="Buscar por nome ou CPF, ou cadastrar nova"
              value={busca}
              onChange={e => setBusca(e.target.value)}
              onKeyDown={aoTeclarNaBusca}
              disabled={disabled}
              aria-label="Buscar parte contrária"
            />
          </div>

          {/* Estado 2: resultados e opção de cadastrar */}
          {busca.trim() && (
            <ul className="border border-lawfy-border rounded-lg divide-y divide-lawfy-border-soft bg-lawfy-surface overflow-hidden">
              {/* Sem correspondência: cadastrar vira a ação principal, no topo. */}
              {resultados.length === 0 && opcaoCadastrar(true)}

              {resultados.slice(0, MAX_RESULTADOS).map(d => (
                <li key={d.id}>
                  <button
                    type="button"
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-lawfy-surface-muted transition-colors"
                    onClick={() => adicionar(d.id)}
                    disabled={disabled}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm text-lawfy-text truncate">{d.nome}</span>
                      <span className="block text-xs text-lawfy-text-soft">{formatCpfCnpj(d.cpf_cnpj)}</span>
                    </span>
                    <span className="flex items-center gap-1 text-xs font-semibold text-lawfy-primary-strong shrink-0">
                      <Plus size={14} /> adicionar
                    </span>
                  </button>
                </li>
              ))}

              {resultados.length === 0 && (
                <li className="px-3 py-2 text-xs text-lawfy-text-soft">
                  Nenhuma parte contrária encontrada com esse nome ou CPF.
                </li>
              )}
              {resultados.length > MAX_RESULTADOS && (
                <li className="px-3 py-2 text-xs text-lawfy-text-soft">
                  Mais {resultados.length - MAX_RESULTADOS} resultados; refine a busca.
                </li>
              )}

              {/* Com correspondência: cadastrar fica por último, discreto. */}
              {resultados.length > 0 && opcaoCadastrar(false)}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Cadastro e edição inline: mesmos campos, máscaras, validação e busca de CEP
// do DevedorForm, mas sem <form> próprio. Nome e CPF visíveis; telefone e
// endereço recolhidos, exceto na edição de um devedor que já tem algum deles.
// -----------------------------------------------------------------------------

const CAMPOS_OPCIONAIS = ['telefone', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'estado'] as const;

interface CadastroDevedorInlineProps {
  modo: Formulario['modo'];
  valores: Partial<DevedorFormData>;
  onSalvar: (data: DevedorFormData) => Promise<void>;
  onCancelar: () => void;
  disabled?: boolean;
}

function CadastroDevedorInline({ modo, valores, onSalvar, onCancelar, disabled }: CadastroDevedorInlineProps) {
  // Começa aberta se já houver telefone ou endereço preenchido (edição).
  const [maisDadosAberto, setMaisDadosAberto] = useState(
    () => CAMPOS_OPCIONAIS.some(campo => !!valores[campo]?.trim()),
  );
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<DevedorFormData>({
    resolver: zodResolver(devedorSchema),
    defaultValues: valores,
  });

  async function buscarCep(cep: string) {
    // Qualquer alteração no CEP descarta o erro da consulta anterior.
    clearErrors('cep');
    if (cep.replace(/\D/g, '').length !== 8) return;

    try {
      const endereco = await buscarEnderecoPorCep(cep);

      if (!endereco) {
        setError('cep', { message: 'CEP não encontrado' });
        return;
      }

      setValue('logradouro', endereco.logradouro);
      setValue('bairro', endereco.bairro);
      setValue('cidade', endereco.cidade);
      setValue('estado', endereco.estado);
    } catch {
      setError('cep', { message: 'Erro ao buscar CEP' });
    }
  }

  const salvar = handleSubmit(async data => {
    setErro(null);
    setSalvando(true);
    try {
      await onSalvar(data);
    } catch (err) {
      setErro(mensagemDeErro(err, modo));
    } finally {
      setSalvando(false);
    }
  });

  // Enter num campo salva o devedor, em vez de enviar o formulário do processo.
  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
      e.preventDefault();
      salvar();
    }
  }

  const bloqueado = disabled || salvando;

  return (
    <div className="flex flex-col gap-4 p-4 rounded-lg border border-lawfy-primary-strong/30 bg-lawfy-primary-soft/40" onKeyDown={aoTeclar}>
      <span className="text-sm font-semibold text-lawfy-text">
        {modo === 'editar' ? 'Editar parte contrária' : 'Nova parte contrária'}
      </span>

      <Input
        label="Nome / Razão Social"
        placeholder="Ex: João Silva"
        {...register('nome')}
        error={errors.nome?.message}
      />

      <Controller
        name="cpf_cnpj"
        control={control}
        render={({ field }) => (
          <MaskedInput
            label="CPF / CNPJ"
            mask={[
              { mask: '000.000.000-00' },
              { mask: '00.000.000/0000-00' },
            ]}
            value={field.value}
            onAccept={(v) => field.onChange(v)}
            placeholder="CPF ou CNPJ"
            name="cpf_cnpj"
            error={errors.cpf_cnpj?.message}
          />
        )}
      />

      <button
        type="button"
        className="flex items-center gap-2 text-sm font-medium text-lawfy-primary-strong w-fit"
        onClick={() => setMaisDadosAberto(v => !v)}
        aria-expanded={maisDadosAberto}
      >
        {maisDadosAberto ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        Telefone e endereço
        <span className="text-xs font-normal text-lawfy-text-soft">opcional</span>
      </button>

      {maisDadosAberto && (
        <>
          <Controller
            name="telefone"
            control={control}
            render={({ field }) => (
              <MaskedInput
                label="Telefone"
                mask="(00) 00000-0000"
                value={field.value}
                onAccept={(v) => field.onChange(v)}
                placeholder="(31) 99999-9999"
                name="telefone"
                error={errors.telefone?.message}
              />
            )}
          />

          <Controller
            name="cep"
            control={control}
            render={({ field }) => (
              <MaskedInput
                label="CEP"
                mask="00000-000"
                value={field.value}
                onAccept={(v) => {
                  field.onChange(v);
                  buscarCep(v);
                }}
                placeholder="00000-000"
                name="cep"
                error={errors.cep?.message}
              />
            )}
          />

          <div className="form-row">
            <div className="form-col-grow">
              <Input label="Logradouro" placeholder="Ex: Rua das Flores" {...register('logradouro')} error={errors.logradouro?.message} />
            </div>
            <div className="form-col-small">
              <Input label="Número" placeholder="Ex: 123" {...register('numero')} error={errors.numero?.message} />
            </div>
          </div>

          <Input label="Complemento" placeholder="Ex: Apto 42" {...register('complemento')} error={errors.complemento?.message} />

          <Input label="Bairro" placeholder="Ex: Centro" {...register('bairro')} error={errors.bairro?.message} />

          <div className="form-row">
            <div className="form-col-grow">
              <Input label="Cidade" placeholder="Ex: Belo Horizonte" {...register('cidade')} error={errors.cidade?.message} />
            </div>
            <div className="form-col-estado">
              <Input label="Estado" placeholder="MG" maxLength={2} {...register('estado')} error={errors.estado?.message} />
            </div>
          </div>
        </>
      )}

      {erro && <div className="alert-error mb-0">{erro}</div>}

      <div className="flex gap-3 justify-end">
        <Button type="button" variant="secondary" fullWidth={false} onClick={onCancelar} disabled={bloqueado}>
          Cancelar
        </Button>
        <Button type="button" fullWidth={false} onClick={() => salvar()} loading={salvando} disabled={disabled}>
          Salvar parte contrária
        </Button>
      </div>
    </div>
  );
}
