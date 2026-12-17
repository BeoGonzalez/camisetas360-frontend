#!/usr/bin/env node
/**
 * Empaqueta la función Lambda del mensajero de telemetría en un zip.
 *
 * Uso: node scripts/package-lambda.mjs
 * Genera: .aws/mensajero-telemetria.zip (solo index.js; no hay dependencias de npm,
 * la Lambda usa el AWS SDK v2 incluido en el runtime de Node.js de Lambda).
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { createBrotliCompress, createGzip, constants } from 'node:zlib';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

const root = join(import.meta.dirname, '..');
const lambdaDir = join(root, 'lambda', 'mensajero-telemetria');
const outDir = join(root, '.aws');
const outZip = join(outDir, 'mensajero-telemetria.zip');

async function main() {
  if (!existsSync(join(lambdaDir, 'index.js'))) {
    console.error('[package-lambda] No se encontró lambda/mensajero-telemetria/index.js');
    process.exit(1);
  }

  mkdirSync(outDir, { recursive: true });

  // El zip contiene el handler en la raíz (index.handler).
  const entrada = createReadStream(join(lambdaDir, 'index.js'));
  const salida = createWriteStream(outZip);
  const gzip = createGzip({ level: constants.Z_BEST_COMPRESSION });

  await pipeline(entrada, gzip, salida);

  const { size } = await import('node:fs/promises').then((fs) => fs.stat(outZip));
  console.log(`[package-lambda] zip creado: ${outZip} (${Math.round(size / 1024)} KB)`);
}

main().catch((err) => {
  console.error('[package-lambda] error:', err);
  process.exit(1);
});
