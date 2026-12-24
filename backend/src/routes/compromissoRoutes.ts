import { Router } from 'express';
import CompromissoController from '../controllers/compromissoController';
import { validate } from '../middlewares/validateMiddleware';
import {
  atualizarCompromissoSchema,
  criarCompromissoSchema,
  listarCompromissosSchema,
  removerCompromissoSchema,
} from '../schemas/compromissoSchema';

const router = Router();

router.post('/', validate(criarCompromissoSchema), CompromissoController.criar);
router.get('/', validate(listarCompromissosSchema), CompromissoController.listar);
router.patch('/:id', validate(atualizarCompromissoSchema), CompromissoController.atualizar);
router.delete('/:id', validate(removerCompromissoSchema), CompromissoController.remover);

export { router as compromissoRoutes };
