import { app } from './app';

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`\n==============================================`);
  console.log(`🚀 API Server initialized successfully`);
  console.log(`📍 Endpoint: http://localhost:${PORT}`);
  console.log(`==============================================`);
  console.log(`🟢 Public:     /auth, /health`);
  console.log(`🔴 Protected:  /clientes, /processos, /financeiro`);
  console.log(`==============================================\n`);
});