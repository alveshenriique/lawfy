import { Router } from 'express';
import PrazoController from '../controllers/prazoController';
import { validate } from '../middlewares/validateMiddleware';
import { atualizarStatusPrazoSchema, listarPrazosSchema } from '../schemas/prazoSchema';

const router = Router();

router.get('/', validate(listarPrazosSchema), PrazoController.listar);
router.patch('/:id', validate(atualizarStatusPrazoSchema), PrazoController.atualizarStatus);

export { router as prazoRoutes };
