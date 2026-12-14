import { Router } from 'express';

import movieRoutes from './features/movie/routes/movie.routes';

/**
 * Application router
 *
 */
const appRouter = Router();

// Feature routers, mounted under the app's `/v1` prefix.
appRouter.use('/movies', movieRoutes);

export default appRouter;
