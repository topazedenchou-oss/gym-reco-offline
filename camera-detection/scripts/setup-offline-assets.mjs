import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const moduleRoot = path.resolve(__dirname, '..');
const nmDir = path.join(moduleRoot, 'frontend', 'node_modules');

const humanModelsSrc = path.join(nmDir, '@vladmandic', 'human', 'models');
const tfjsWasmSrc = path.join(nmDir, '@tensorflow', 'tfjs-backend-wasm', 'wasm-out');
const tesseractDistSrc = path.join(nmDir, 'tesseract.js', 'dist');
const tesseractCoreSrc = path.join(nmDir, 'tesseract.js-core');
const tesseractLangSrc = path.join(nmDir, '@tesseract.js-data', 'eng', '4.0.0');

const modelsDest = path.join(moduleRoot, 'frontend', 'public', 'models');
const wasmDest = path.join(moduleRoot, 'frontend', 'public', 'wasm');
const ocrDest = path.join(moduleRoot, 'frontend', 'public', 'ocr');

fs.mkdirSync(modelsDest, { recursive: true });
fs.mkdirSync(wasmDest, { recursive: true });
fs.mkdirSync(ocrDest, { recursive: true });

const modelFiles = [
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
  'centernet.json',
  'centernet.bin',
];

let copiedModels = 0;
for (const file of modelFiles) {
  const src = path.join(humanModelsSrc, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(modelsDest, file));
    copiedModels += 1;
  }
}

let copiedWasm = 0;
if (fs.existsSync(tfjsWasmSrc)) {
  for (const entry of fs.readdirSync(tfjsWasmSrc)) {
    if (entry.startsWith('tfjs-backend-wasm')) {
      fs.copyFileSync(path.join(tfjsWasmSrc, entry), path.join(wasmDest, entry));
      copiedWasm += 1;
    }
  }
}

let copiedOcr = 0;
const workerSrc = path.join(tesseractDistSrc, 'worker.min.js');
if (fs.existsSync(workerSrc)) {
  fs.copyFileSync(workerSrc, path.join(ocrDest, 'worker.min.js'));
  copiedOcr += 1;
}

if (fs.existsSync(tesseractCoreSrc)) {
  for (const entry of fs.readdirSync(tesseractCoreSrc)) {
    if (entry.startsWith('tesseract-core') && (entry.endsWith('.js') || entry.endsWith('.wasm'))) {
      fs.copyFileSync(path.join(tesseractCoreSrc, entry), path.join(ocrDest, entry));
      copiedOcr += 1;
    }
  }
}

const engSrc = path.join(tesseractLangSrc, 'eng.traineddata.gz');
if (fs.existsSync(engSrc)) {
  fs.copyFileSync(engSrc, path.join(ocrDest, 'eng.traineddata.gz'));
  copiedOcr += 1;
}

console.log(`[camera-detection Offline] ${copiedModels} modèles copiés -> public/models/`);
console.log(`[camera-detection Offline] ${copiedWasm} fichiers Wasm copiés -> public/wasm/`);
console.log(`[camera-detection Offline] ${copiedOcr} fichiers OCR copiés -> public/ocr/`);
