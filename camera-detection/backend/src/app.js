import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { checkDbConnection } from './config/db.js';
import { CAPTURES_DIR } from './services/surveillanceService.js';
import personnelRouter from './routes/personnel.js';
import vehiclesRouter from './routes/vehicles.js';
import eventsRouter from './routes/events.js';

dotenv.config();

const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
app.use(
  cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5174',
  })
);
app.use(express.json({ limit: '5mb' }));
app.use('/uploads/captures', express.static(CAPTURES_DIR));

app.get('/api/health', async (_req, res) => {
  try {
    await checkDbConnection();
    res.json({ status: 'ok', database: 'connected', module: 'camera-detection' });
  } catch (err) {
    res.status(503).json({ status: 'error', database: 'disconnected', message: err.message });
  }
});

app.use('/api/personnel', personnelRouter);
app.use('/api/vehicles', vehiclesRouter);
app.use('/api/events', eventsRouter);

app.use((err, _req, res, _next) => {
  console.error('[Surveillance API Error]', err);
  res.status(err.status || 500).json({ error: err.message || 'Erreur serveur' });
});

export default app;
