import { Router } from 'express';

import concertRoutes from './features/concert/routes/concert.routes.js';
import ticketRoutes from './features/ticket/routes/ticket.routes.js';
import userRoutes from './features/user/routes/user.routes.js';

/**
 * Application router
 *
 */
const appRouter = Router();

// Feature routers, mounted under the app's `/v1` prefix.
appRouter.use('/users', userRoutes);
appRouter.use('/concerts', concertRoutes);
appRouter.use('/tickets', ticketRoutes);

export default appRouter;
