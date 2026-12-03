import express from 'express';
import { checkDatabaseConnection } from './config/database.js';

const app = express();

app.use(express.json());

app.get('/api/v1/health', async (_request, response) => {
  try {
    await checkDatabaseConnection();
    response.json({ status: 'ok', database: 'connected' });
  } catch {
    response.status(503).json({
      status: 'error',
      database: 'disconnected'
    });
  }
});

export default app;