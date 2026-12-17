import app from './app.js';
import { checkDbConnection } from './config/db.js';

const PORT = Number(process.env.PORT || 3001);

async function start() {
  try {
    await checkDbConnection();
    console.log('[DB] Connecté à MySQL (gym_reco_db)');
  } catch (err) {
    console.error('[DB] Attention: MySQL indisponible au démarrage ->', err.message);
  }

  app.listen(PORT, '127.0.0.1', () => {
    console.log(`[API] Serveur offline démarré sur http://127.0.0.1:${PORT}`);
  });
}

start();
