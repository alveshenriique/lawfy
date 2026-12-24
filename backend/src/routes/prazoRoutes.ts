import { Router } from 'express';
import PrazoController from '../controllers/prazoController';
import { validate } from '../middlewares/validateMiddleware';
import { removerPrazoSchema, atualizarPrazoSchema, listarPrazosSchema } from '../schemas/prazoSchema';

const router = Router();

router.get('/', validate(listarPrazosSchema), PrazoController.listar);
router.patch('/:id', validate(atualizarPrazoSchema), PrazoController.atualizar);
router.delete('/:id', validate(removerPrazoSchema), PrazoController.remover);

export { router as prazoRoutes };
