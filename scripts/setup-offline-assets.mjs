import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const humanModelsSrc = path.join(rootDir, 'frontend', 'node_modules', '@vladmandic', 'human', 'models');
const tfjsWasmSrc = path.join(rootDir, 'frontend', 'node_modules', '@tensorflow', 'tfjs-backend-wasm', 'wasm-out');
const modelsDest = path.join(rootDir, 'frontend', 'public', 'models');
const wasmDest = path.join(rootDir, 'frontend', 'public', 'wasm');

if (!fs.existsSync(humanModelsSrc)) {
  console.error('[Offline Setup] Erreur: exécutez "npm install" dans frontend/ d abord.');
  process.exit(1);
}

fs.mkdirSync(modelsDest, { recursive: true });
fs.mkdirSync(wasmDest, { recursive: true });

const requiredModelFiles = [
  'models.json',
  'blazeface.json',
  'blazeface.bin',
  'facemesh.json',
  'facemesh.bin',
  'faceres.json',
  'faceres.bin',
  'antispoof.json',
  'antispoof.bin',
  'liveness.json',
  'liveness.bin',
];

let copiedModels = 0;
for (const file of requiredModelFiles) {
  const src = path.join(humanModelsSrc, file);
  const dest = path.join(modelsDest, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    copiedModels += 1;
  } else {
    console.warn(`[Offline Setup] Modèle manquant ignoré: ${file}`);
  }
}

let copiedWasm = 0;
const wasmSourceDir = fs.existsSync(tfjsWasmSrc) ? tfjsWasmSrc : humanModelsSrc;
for (const entry of fs.readdirSync(wasmSourceDir)) {
  if (entry.startsWith('tfjs-backend-wasm')) {
    fs.copyFileSync(path.join(wasmSourceDir, entry), path.join(wasmDest, entry));
    copiedWasm += 1;
  }
}

console.log(`[Offline Setup] ${copiedModels} fichiers modèles copiés vers frontend/public/models/`);
console.log(`[Offline Setup] ${copiedWasm} fichiers Wasm copiés vers frontend/public/wasm/`);
