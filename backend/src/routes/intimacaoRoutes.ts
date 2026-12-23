import { Router } from 'express';
import IntimacaoController from '../controllers/intimacaoController';
import { validate } from '../middlewares/validateMiddleware';
import { criarPrazoSchema, listarIntimacoesSchema } from '../schemas/intimacaoSchema';

const router = Router();

router.get('/', validate(listarIntimacoesSchema), IntimacaoController.listar);
router.post('/:id/prazo', validate(criarPrazoSchema), IntimacaoController.criarPrazo);

export { router as intimacaoRoutes };
