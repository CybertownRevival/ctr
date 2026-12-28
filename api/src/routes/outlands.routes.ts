import { Request, Response, Router } from 'express';

import { outlandsController } from '../controllers';

/** @note All paths used here will be prepended with `/api/outlands`. */
const outlandsRoutes = Router();

type Handler = (request: Request, response: Response) => Promise<void>;

/** Answers with an error instead of leaving the request hanging when a handler fails. */
const safely = (handler: Handler) => (request: Request, response: Response) =>
  handler(request, response).catch(error => {
    console.error(error);
    response.status(500).json({ error: 'A problem occurred in Outlands.' });
  });

outlandsRoutes.get('/status', safely((req, res) => outlandsController.getStatus(req, res)));
outlandsRoutes.post('/score/:mode/reset',
  safely((req, res) => outlandsController.resetScore(req, res)));
outlandsRoutes.post('/passwords',
  safely((req, res) => outlandsController.setPasswords(req, res)));
outlandsRoutes.post('/game/enter', safely((req, res) => outlandsController.enter(req, res)));
outlandsRoutes.post('/game/point', safely((req, res) => outlandsController.addPoint(req, res)));

export { outlandsRoutes };
