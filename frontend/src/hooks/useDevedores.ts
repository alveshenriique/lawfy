import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { devedoresService } from '../services/devedor';
import type { Devedor } from '../types/devedor';
import type { DevedorFormData } from '../lib/validations/devedor';

export function useDevedores() {
  const [devedores, setDevedores] = useState<Devedor[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDevedores = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await devedoresService.getAll();
      setDevedores(data);
    } catch (err) {
      setError('Não foi possível carregar a lista de partes contrárias.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Devolve o devedor criado, para quem chama poder usar o id (ex.: vincular a um processo).
  async function createDevedor(data: DevedorFormData): Promise<Devedor> {
    try {
      setSaving(true);
      const cleanData = {
        ...data,
        cpf_cnpj: data.cpf_cnpj.replace(/\D/g, ''),
        telefone: data.telefone ? data.telefone.replace(/\D/g, '') : undefined,
      };
      const criado = await devedoresService.create(cleanData);
      await loadDevedores();
      toast.success('Parte contrária cadastrada com sucesso!');
      return criado;
    } catch (err) {
      console.error(err);
      throw err;
    } finally {
      setSaving(false);
    }
  }

  // Devolve o devedor atualizado. Erros (ex.: 403 de quem não cadastrou) sobem
  // para quem chama decidir a mensagem.
  async function updateDevedor(id: number, data: DevedorFormData): Promise<Devedor> {
    try {
      setSaving(true);
      const cleanData = {
        ...data,
        cpf_cnpj: data.cpf_cnpj.replace(/\D/g, ''),
        telefone: data.telefone && data.telefone.replace(/\D/g, '').length > 0
          ? data.telefone.replace(/\D/g, '')
          : null,
        cep: data.cep || null,
      };
      const atualizado = await devedoresService.update(id, cleanData);
      await loadDevedores();
      toast.success('Parte contrária atualizada com sucesso!');
      return atualizado;
    } catch (err) {
      console.error(err);
      throw err;
    } finally {
      setSaving(false);
    }
  }

  async function deleteDevedor(id: number) {
    try {
      setSaving(true);
      await devedoresService.remove(id);
      await loadDevedores();
      toast.success('Parte contrária excluída com sucesso!');
    } catch (err) {
      console.error(err);
      throw err;
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    loadDevedores();
  }, [loadDevedores]);

  return {
    devedores,
    loading,
    saving,
    error,
    refresh: loadDevedores,
    createDevedor,
    updateDevedor,
    deleteDevedor,
  };
}
