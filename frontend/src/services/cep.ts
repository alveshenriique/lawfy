// Consulta de endereço por CEP no ViaCEP. Só a chamada HTTP: quem usa decide
// o que fazer com o resultado (preencher formulário, exibir erro etc.).

export interface EnderecoCep {
  logradouro: string;
  bairro: string;
  cidade: string;
  estado: string;
}

// Retorna o endereço do CEP, ou null se o ViaCEP não encontrar o CEP.
// Lança erro se o CEP não tiver 8 dígitos ou se a consulta falhar (rede, HTTP),
// para quem chama distinguir "CEP não existe" de "não foi possível consultar".
export async function buscarEnderecoPorCep(cep: string): Promise<EnderecoCep | null> {
  const cepLimpo = cep.replace(/\D/g, '');
  if (cepLimpo.length !== 8) {
    throw new Error('O CEP deve ter 8 dígitos');
  }

  const response = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
  if (!response.ok) {
    throw new Error(`Falha ao consultar o CEP (HTTP ${response.status})`);
  }

  const data = await response.json();
  if (data.erro) return null;

  return {
    logradouro: data.logradouro,
    bairro: data.bairro,
    cidade: data.localidade,
    estado: data.uf,
  };
}
