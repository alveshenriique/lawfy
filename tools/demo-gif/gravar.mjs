// Grava o GIF de demonstração do README (docs/demo.gif).
//
// Sobe o backend e o frontend em modo dev contra o lawfy-test, faz um tour com
// Playwright gravando em vídeo e converte o webm em GIF com ffmpeg.
//
// Segurança, verificada antes de qualquer coisa:
//   - backend/.env tem que apontar para o lawfy-test; produção aborta.
//   - o frontend sobe com VITE_API_URL=http://localhost:3000 no ambiente, que
//     tem prioridade sobre os arquivos .env do Vite.
//   - o navegador só fala com localhost: qualquer outra requisição é bloqueada,
//     e uma chamada de API que saia de localhost aborta a gravação.
//
// Uso (veja README.md desta pasta):
//   DEMO_PASSWORD=... npm run gravar

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../..');
const BACKEND = path.join(RAIZ, 'backend');
const FRONTEND = path.join(RAIZ, 'frontend');
const SAIDA_GIF = path.join(RAIZ, 'docs', 'demo.gif');
const PASTA_VIDEO = path.join(AQUI, '.video');

const HOST_LAWFY_TEST = 'cwtwsbryigofqpfeixir.supabase.co';
const API = 'http://localhost:3000';
const APP = 'http://localhost:5173';
const VIEWPORT = { width: 1280, height: 800 };

// A usuária de visualização do tools/seed, com um de cada estado.
const DEMO_EMAIL = process.env.DEMO_EMAIL ?? 'visualizacao@lawfy.test';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD;
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
// Largura do GIF, a mesma do <img> no README.
const LARGURA_GIF = 900;

const falhar = (msg) => {
  console.error(`\n[demo-gif] ${msg}`);
  process.exit(1);
};
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// ── 0. Verificações antes de subir qualquer coisa ──────────────────────────────

function hostDoBackend() {
  const env = readFileSync(path.join(BACKEND, '.env'), 'utf8');
  const linha = env.split('\n').find((l) => l.startsWith('SUPABASE_URL='));
  if (!linha) falhar('backend/.env sem SUPABASE_URL.');
  return new URL(linha.slice('SUPABASE_URL='.length).trim().replace(/^["']|["']$/g, '')).hostname;
}

const host = hostDoBackend();
if (host !== HOST_LAWFY_TEST) {
  falhar(`backend/.env aponta para ${host}, não para o lawfy-test. Abortado, nada foi gravado.`);
}
console.log(`[demo-gif] backend/.env aponta para o lawfy-test (${host}).`);

if (!DEMO_PASSWORD) falhar('Defina DEMO_PASSWORD com a senha da usuária de demonstração.');

const ffmpegOk = spawnSync(FFMPEG, ['-hide_banner', '-filters'], { encoding: 'utf8' });
if (ffmpegOk.error || !/palettegen/.test(ffmpegOk.stdout ?? '')) {
  falhar(`ffmpeg com palettegen não encontrado (FFMPEG=${FFMPEG}). Instale com "sudo apt install ffmpeg" ou aponte FFMPEG para um binário completo.`);
}

// ── 1. Servidores de dev ───────────────────────────────────────────────────────

const filhos = [];

function subir(nome, cwd, args, envExtra) {
  const env = { ...process.env, ...envExtra };
  // O script do backend usa o .env dele; a senha da demo não precisa ir para os servidores.
  delete env.DEMO_PASSWORD;
  const p = spawn('npx', args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.on('data', () => {});
  p.stderr.on('data', (d) => process.env.DEMO_GIF_VERBOSO && process.stderr.write(`[${nome}] ${d}`));
  filhos.push({ nome, p });
  return p;
}

let servidoresParados = false;
function derrubarServidores() {
  if (servidoresParados) return;
  servidoresParados = true;
  for (const { nome, p } of filhos) {
    if (p.exitCode === null) {
      try {
        process.kill(-p.pid, 'SIGTERM'); // grupo inteiro: npx, ts-node-dev/vite e filhos
        console.log(`[demo-gif] ${nome} parado (pgid ${p.pid}).`);
      } catch {}
    }
  }
}
process.on('exit', derrubarServidores);
process.on('SIGINT', () => process.exit(130));

async function esperar(url, nome, ms = 60_000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try {
      const r = await fetch(url);
      if (r.ok) return console.log(`[demo-gif] ${nome} respondeu em ${url}.`);
    } catch {}
    await pausa(500);
  }
  falhar(`${nome} não respondeu em ${url} dentro de ${ms / 1000}s.`);
}

async function portaLivre(url) {
  try {
    await fetch(url);
    return false;
  } catch {
    return true;
  }
}

if (!(await portaLivre(`${API}/health`)) || !(await portaLivre(APP))) {
  falhar('As portas 3000 ou 5173 já estão em uso. Pare o que estiver rodando nelas e tente de novo.');
}

subir('backend', BACKEND, ['ts-node-dev', '--transpile-only', 'src/index.ts'], { PORT: '3000' });
subir('frontend', FRONTEND, ['vite', '--port', '5173', '--strictPort'], { VITE_API_URL: API });
await esperar(`${API}/health`, 'backend');
await esperar(APP, 'frontend');

// ── 2. Tour gravado ────────────────────────────────────────────────────────────

rmSync(PASTA_VIDEO, { recursive: true, force: true });
mkdirSync(PASTA_VIDEO, { recursive: true });

// Login pela API, fora do vídeo: o GIF já abre no dashboard.
const login = await fetch(`${API}/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: DEMO_EMAIL, password: DEMO_PASSWORD }),
});
if (!login.ok) falhar(`Login de ${DEMO_EMAIL} falhou (HTTP ${login.status}). Confira DEMO_PASSWORD e o seed.`);
const { token, usuario } = await login.json();

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: VIEWPORT,
  deviceScaleFactor: 1,
  locale: 'pt-BR',
  timezoneId: 'America/Sao_Paulo',
  colorScheme: 'light',
  recordVideo: { dir: PASTA_VIDEO, size: VIEWPORT },
});
// Sessão e tema claro antes do primeiro script do app.
await context.addInitScript(({ token, usuario }) => {
  localStorage.setItem('@Lawfy:token', token);
  localStorage.setItem('@Lawfy:user', JSON.stringify(usuario));
  localStorage.setItem('lawfy-tema', 'claro');
}, { token, usuario });

// Só localhost passa. Qualquer chamada de API para outro host aborta a gravação.
const bloqueados = new Set();
let apiForaDeLocalhost = null;
await context.route('**/*', (route) => {
  const url = new URL(route.request().url());
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.protocol === 'data:') {
    return route.continue();
  }
  bloqueados.add(url.hostname);
  if (['xhr', 'fetch'].includes(route.request().resourceType()) && !url.hostname.endsWith('googleapis.com')) {
    apiForaDeLocalhost ??= url.href;
  }
  return route.abort();
});

// Espera os dados reais: nenhum skeleton de carregamento visível.
const semSkeleton = () => page.waitForFunction(() => document.querySelectorAll('.skeleton').length === 0);
// Rola a janela devagar até o topo do elemento, menos uma folga.
const rolarAte = async (seletor, folga = 24, ms = 1400) => {
  await page.evaluate(async ({ seletor, folga, ms }) => {
    const alvo = document.querySelector(seletor).getBoundingClientRect().top + window.scrollY - folga;
    const de = window.scrollY;
    const ate = Math.max(0, Math.min(alvo, document.documentElement.scrollHeight - window.innerHeight));
    const t0 = performance.now();
    await new Promise((fim) => {
      const passo = (agora) => {
        const k = Math.min(1, (agora - t0) / ms);
        const suave = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        window.scrollTo(0, de + (ate - de) * suave);
        if (k < 1) requestAnimationFrame(passo); else fim();
      };
      requestAnimationFrame(passo);
    });
  }, { seletor, folga, ms });
};
// Abre uma página pelo menu lateral e espera o título e um item dos dados,
// para a pausa não começar com a lista ainda vazia.
const DADO_DA_PAGINA = {
  Prazos: '.prazo-vencimento',
  Agenda: '.agenda-marca-texto',
  Clientes: '.cliente-nome-btn',
  Processos: 'tbody tr.table-row',
};
const abrir = async (nome) => {
  await page.locator('aside').getByRole('link', { name: nome }).click();
  await page.getByRole('heading', { name: nome, level: 2 }).waitFor();
  await page.locator(DADO_DA_PAGINA[nome]).first().waitFor();
  await semSkeleton();
  await pausa(300); // entrada em cascata das linhas
};

const page = await context.newPage();
const inicio = Date.now(); // o vídeo começa junto com a página
let corteInicial = 0;
try {
  // Dashboard. Tudo antes dos dados pintados é cortado na conversão, para o
  // primeiro quadro do GIF já ter conteúdo.
  await page.goto(`${APP}/`);
  await page.locator('.stat-value').first().waitFor();
  await page.locator('.historico-ponto').first().waitFor();
  await page.waitForLoadState('networkidle');
  await semSkeleton();
  await pausa(600); // animação de entrada dos cards
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  corteInicial = (Date.now() - inicio) / 1000 + 0.25;
  await page.mouse.move(VIEWPORT.width - 5, 5); // longe dos painéis, sem hover

  // Estatísticas, prazos em breve e carga de prazos
  await pausa(3200);
  // Recebíveis e agenda
  await rolarAte('[aria-labelledby="titulo-recebiveis"]');
  await pausa(2800);
  // Histórico de 6 meses, com a dica de um ponto
  await rolarAte('[aria-labelledby="titulo-recebidos"]', 140);
  await pausa(1200);
  await page.locator('.historico-ponto').last().hover();
  await pausa(2000);
  await page.mouse.move(VIEWPORT.width - 5, 5);

  // Destaque: a próxima parcela abre o lançamento dela no Financeiro
  await rolarAte('[aria-labelledby="titulo-recebiveis"] .dashboard-subsecao', 24, 1000);
  const parcela = page.locator('[aria-labelledby="titulo-recebiveis"] a.dashboard-list-item').first();
  await pausa(700);
  await parcela.hover();
  await pausa(900);
  await parcela.click();
  await page.getByRole('heading', { name: 'Financeiro', level: 2 }).waitFor();
  await page.locator('tr.financeiro-destacado').waitFor();
  await semSkeleton();
  await page.mouse.move(VIEWPORT.width - 5, 5);
  await pausa(3200);

  // As telas principais, uma por vez
  for (const nome of ['Prazos', 'Agenda', 'Clientes', 'Processos']) {
    await abrir(nome);
    await pausa(nome === 'Agenda' ? 3800 : 2800);
  }
} finally {
  await context.close(); // finaliza o vídeo
  await browser.close();
  derrubarServidores();
}

if (apiForaDeLocalhost) {
  falhar(`O frontend tentou falar com ${apiForaDeLocalhost}, fora de localhost. Vídeo descartado.`);
}
console.log(`[demo-gif] tour gravado em ${((Date.now() - inicio) / 1000).toFixed(1)}s.`);
if (bloqueados.size) console.log(`[demo-gif] hosts externos bloqueados: ${[...bloqueados].join(', ')}`);

// ── 3. webm → GIF ─────────────────────────────────────────────────────────────

const video = (await page.video()?.path()) ?? falhar('Vídeo não encontrado.');
mkdirSync(path.dirname(SAIDA_GIF), { recursive: true });
// O mpdecimate tira os quadros parados, que o ruído do webm faria custar no GIF;
// o max segura um quadro a cada 2s, para a pausa final não sumir.
const filtro =
  `fps=10,scale=${LARGURA_GIF}:-1:flags=lanczos,mpdecimate=hi=1024:lo=512:frac=0.5:max=20,split[a][b];` +
  '[a]palettegen=max_colors=128:stats_mode=full[p];' +
  '[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle';
const conv = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', corteInicial.toFixed(2), '-i', video, '-vf', filtro, '-fps_mode', 'vfr', '-loop', '0', SAIDA_GIF], {
  stdio: 'inherit',
});
if (conv.status !== 0) falhar('ffmpeg falhou ao converter o vídeo.');

// O primeiro quadro não pode ser tela vazia: confere a variação de brilho dele.
const quadro = spawnSync(FFMPEG, ['-v', 'error', '-i', SAIDA_GIF, '-frames:v', '1', '-vf', 'scale=80:50,format=gray', '-f', 'rawvideo', '-'], {
  maxBuffer: 1 << 20,
});
const px = [...(quadro.stdout ?? [])];
const media = px.reduce((a, v) => a + v, 0) / (px.length || 1);
const desvio = Math.sqrt(px.reduce((a, v) => a + (v - media) ** 2, 0) / (px.length || 1));
if (!px.length || desvio < 10) {
  falhar(`O primeiro quadro do GIF parece vazio (desvio de brilho ${desvio.toFixed(1)}). Aumente o corte inicial.`);
}
console.log(`[demo-gif] primeiro quadro com conteúdo (desvio de brilho ${desvio.toFixed(1)}).`);

const mb = statSync(SAIDA_GIF).size / 1024 / 1024;
console.log(`[demo-gif] ${path.relative(RAIZ, SAIDA_GIF)} gerado: ${mb.toFixed(2)} MB.`);
if (mb >= 5) console.warn('[demo-gif] Atenção: acima do alvo de 5 MB.');
if (existsSync(PASTA_VIDEO)) rmSync(PASTA_VIDEO, { recursive: true, force: true });
