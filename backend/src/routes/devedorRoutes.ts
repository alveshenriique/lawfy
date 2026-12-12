import { Router } from 'express';
import DevedorController from '../controllers/devedorController';
import { validate } from '../middlewares/validateMiddleware';
import { devedorSchema } from '../schemas/devedorSchema';

const router = Router();

// A ordem importa: primeiro o validate, depois o cadastrar
router.post('/', validate(devedorSchema), DevedorController.cadastrar);

router.get('/', DevedorController.listar);
router.put('/:id', validate(devedorSchema), DevedorController.editar);
router.delete('/:id', DevedorController.remover);

export { router as devedorRoutes };
