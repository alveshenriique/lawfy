// Monta a aplicação Express: middlewares, rotas e tratamento de erros.
// Não sobe servidor: quem chama app.listen é o index.ts. Separado assim para os
// testes de rota importarem o app (supertest) sem abrir porta.
import 'express-async-errors';
import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { authRoutes } from './routes/authRoutes';
import { dashboardRoutes } from './routes/dashboardRoutes';
import { clienteRoutes } from './routes/clienteRoutes';
import { devedorRoutes } from './routes/devedorRoutes';
import { perfilRoutes } from './routes/perfilRoutes';
import { processoRoutes } from './routes/processoRoutes';
import { financeiroRoutes } from './routes/financeiroRoutes';
import { compartilhamentoRoutes } from './routes/compartilhamentoRoutes';
import { intimacaoRoutes } from './routes/intimacaoRoutes';
import { prazoRoutes } from './routes/prazoRoutes';
import { compromissoRoutes } from './routes/compromissoRoutes';
import compartilhamentoController from './controllers/compartilhamentoController';
import { authMiddleware } from './middlewares/authMiddleware';
import { errorMiddleware } from './middlewares/errorMiddleware';

export const app: Application = express();

// Não expõe que o servidor é Express
app.disable('x-powered-by');

// Cabeçalhos de segurança em todas as respostas da API (inclui preflight, 401 e erros)
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

// Middlewares globais
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',')
  : ['http://localhost:5173'];

app.use(cors({
  origin: allowedOrigins,
  credentials: true,
}));
app.use(express.json());

// Rotas públicas
app.use('/auth', authRoutes);

app.get('/health', (req: Request, res: Response) => {
  res.json({ 
    status: "Service Online", 
    timestamp: new Date().toISOString() 
  });
});

// Middleware de autenticação
app.use(authMiddleware);

// Rotas protegidas
app.use('/perfil', perfilRoutes);
app.use('/clientes', clienteRoutes);
app.use('/clientes/:id/compartilhamento', compartilhamentoRoutes);
app.use('/devedores', devedorRoutes);
app.get('/compartilhamento', (req, res) => compartilhamentoController.meusCompartilhados(req, res));
app.use('/processos', processoRoutes);
app.use('/financeiro', financeiroRoutes);
app.use('/dashboard', dashboardRoutes);
app.use('/intimacoes', intimacaoRoutes);
app.use('/prazos', prazoRoutes);
app.use('/compromissos', compromissoRoutes);

// Tratamento de erros
app.use(errorMiddleware);
