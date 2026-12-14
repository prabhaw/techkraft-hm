import { Router } from 'express';

import movieRoutes from './features/movie/routes/movie.routes';
import ticketRoutes from './features/ticket/routes/ticket.routes';
import userRoutes from './features/user/routes/user.routes';

/**
 * Application router
 *
 */
const appRouter = Router();

// Feature routers, mounted under the app's `/v1` prefix.
appRouter.use('/users', userRoutes);
appRouter.use('/movies', movieRoutes);
appRouter.use('/tickets', ticketRoutes);

export default appRouter;
