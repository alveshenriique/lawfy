# GIF de demonstração

Gera o `docs/demo.gif` do README da raiz. O Playwright grava um tour pelo app rodando localmente contra o banco de teste, e o ffmpeg converte o vídeo em GIF.

## Pré-requisitos

- `backend/.env` apontando para o lawfy-test. O script confere o host e aborta se for outro.
- ffmpeg completo no PATH, com os filtros `palettegen` e `paletteuse`: `sudo apt install ffmpeg`. Para usar outro binário, defina `FFMPEG=/caminho/do/ffmpeg`.
- Portas 3000 e 5173 livres.
- Conta de visualização semeada no lawfy-test, com um de cada estado: veja `tools/seed`.

## Instalação, uma vez

```bash
cd tools/demo-gif && npm run setup
```

Instala o Playwright e o Chromium dentro do `node_modules` desta pasta, sem tocar no frontend, no backend nem no cache global.

## Gerar o GIF

```bash
cd tools/demo-gif && DEMO_PASSWORD='senha-da-demo' npm run gravar
```

O script sobe o backend e o frontend, grava o tour, para os dois servidores e grava `docs/demo.gif`, com 900 px de largura, no tema claro. A usuária padrão é `visualizacao@lawfy.test`; para outra, defina `DEMO_EMAIL`. O login é feito pela API antes da gravação, então o GIF abre no dashboard já carregado. O tour começa no dashboard e segue a ordem do menu lateral (Clientes, Processos, Financeiro, Intimações, Prazos e Agenda), com o mesmo tempo em cada página: uma pausa no topo, a rolagem devagar até o fim e uma pausa no fim. O carregamento de cada página é cortado na conversão. Com `DEMO_GIF_VERBOSO=1`, mostra a saída de erro dos servidores.

O navegador só acessa localhost. Qualquer outra requisição é bloqueada, e uma chamada de API para fora de localhost descarta a gravação.
