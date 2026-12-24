import { exigirLawfyTest } from './guarda';
import { DESCRICAO_FERIADO_DE_TESTE, MARCADOR, USUARIAS_TESTE, senhaDeTeste } from './usuarias';

// Roda uma vez, no processo principal, antes de qualquer arquivo de teste.
// Se lançar, o Vitest aborta a suíte inteira sem rodar nenhum teste.
export default async function setup() {
  // 1. Guarda antes de tudo: nem o cliente admin é carregado se não for o lawfy-test.
  exigirLawfyTest();
  const senha = senhaDeTeste();
  const { supabase: admin, createCredentialCheckClient } = await import('../../src/config/supabase');

  // 2. Garante as usuárias, idempotente. A que falta é criada já confirmada, com a
  //    senha do .env. A que existe não é tocada se já loga com essa senha; só é
  //    realinhada (senha e confirmação) se o login falhar, por exemplo porque a
  //    TEST_USER_PASSWORD mudou.
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw new Error(`[setup] listUsers falhou: ${error.message}`);

  const ids: string[] = [];
  for (const email of USUARIAS_TESTE) {
    const existente = data.users.find((u) => u.email === email);

    if (!existente) {
      const { data: criada, error: e } = await admin.auth.admin.createUser({
        email,
        password: senha,
        email_confirm: true,
        user_metadata: { full_name: `Teste ${email}` },
      });
      if (e) throw new Error(`[setup] criar ${email} falhou: ${e.message}`);
      ids.push(criada.user.id);
      continue;
    }

    const { error: eLogin } = await createCredentialCheckClient().auth.signInWithPassword({
      email,
      password: senha,
    });
    if (eLogin) {
      const { error: e } = await admin.auth.admin.updateUserById(existente.id, {
        password: senha,
        email_confirm: true,
      });
      if (e) throw new Error(`[setup] realinhar ${email} falhou: ${e.message}`);
    }
    ids.push(existente.id);
  }

  // 3. Faxina de sobras de execuções interrompidas (só o que os testes semeiam).
  // Financeiro [int] explícito (as parcelas caem em cascata com ele), além da
  // cascata cliente → processo → financeiro → parcelas abaixo.
  const { error: eFaxinaFin } = await admin
    .from('financeiro')
    .delete()
    .in('user_id', ids)
    .like('descricao', `${MARCADOR}%`);
  if (eFaxinaFin) throw new Error(`[setup] faxina de financeiro falhou: ${eFaxinaFin.message}`);

  const { error: eFaxina } = await admin
    .from('clientes')
    .delete()
    .in('user_id', ids)
    .like('nome', `${MARCADOR}%`);
  if (eFaxina) throw new Error(`[setup] faxina falhou: ${eFaxina.message}`);

  // Devedores não caem em cascata com o cliente: faxina própria.
  const { error: eFaxinaDev } = await admin
    .from('devedores')
    .delete()
    .in('user_id', ids)
    .like('nome', `${MARCADOR}%`);
  if (eFaxinaDev) throw new Error(`[setup] faxina de devedores falhou: ${eFaxinaDev.message}`);

  // OABs monitoradas não caem com o cliente; as intimações caem em cascata com a OAB.
  const { error: eFaxinaOab } = await admin
    .from('oab_monitorada')
    .delete()
    .in('user_id', ids)
    .like('nome', `${MARCADOR}%`);
  if (eFaxinaOab) throw new Error(`[setup] faxina de OABs monitoradas falhou: ${eFaxinaOab.message}`);

  // Compromissos não caem com o cliente nem com o processo, que só desfazem o
  // vínculo (ON DELETE SET NULL): faxina própria.
  const { error: eFaxinaComp } = await admin
    .from('compromisso')
    .delete()
    .in('user_id', ids)
    .like('titulo', `${MARCADOR}%`);
  if (eFaxinaComp) throw new Error(`[setup] faxina de compromissos falhou: ${eFaxinaComp.message}`);

  // Feriado não tem dona: a faxina vai pela descrição exata de teste, que a
  // semente nunca usa. Sobra de um teste que provou, por regressão, que uma
  // linha inválida foi gravada.
  const { error: eFaxinaFeriado } = await admin
    .from('feriado')
    .delete()
    .eq('descricao', DESCRICAO_FERIADO_DE_TESTE);
  if (eFaxinaFeriado) throw new Error(`[setup] faxina de feriados falhou: ${eFaxinaFeriado.message}`);
}
