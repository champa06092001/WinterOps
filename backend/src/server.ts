import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { initDatabase } from './db/database.js';
import { seedIfEmpty } from './db/seed.js';
import { apiRouter } from './routes/api.js';
import { startWeatherCron } from './services/cronService.js';

async function bootstrap(): Promise<void> {
  await initDatabase();
  await seedIfEmpty();
  startWeatherCron();

  const app = express();

  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
    })
  );
  app.use(express.json());

  app.use('/api', apiRouter);
  app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Your server is up and running....'
  });
});
  app.listen(env.PORT, () => {
    console.log(`WinterOps backend listening on http://localhost:${env.PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start WinterOps backend:', err);
  process.exit(1);
});
