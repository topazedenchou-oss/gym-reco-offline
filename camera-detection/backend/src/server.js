import app from './app.js';
import { checkDbConnection } from './config/db.js';

const PORT = Number(process.env.PORT || 3002);

async function start() {
  try {
    await checkDbConnection();
    console.log('[DB] Connecté à MySQL (factory_surveillance_db)');
  } catch (err) {
    console.error('[DB] MySQL indisponible ->', err.message);
  }

  app.listen(PORT, '127.0.0.1', () => {
    console.log(`[API] Surveillance Usine/Drone démarrée sur http://127.0.0.1:${PORT}`);
  });
}

start();
