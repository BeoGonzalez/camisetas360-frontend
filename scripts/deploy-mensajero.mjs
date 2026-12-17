#!/usr/bin/env node
/**
 * Despliega la API WebSocket "mensajero api" en AWS (CloudFormation + Lambda zip en S3).
 *
 * Requisitos: AWS CLI configurado con credenciales vigentes (aws sts get-caller-identity).
 * Pasos:
 *   1. Empaqueta la Lambda (scripts/package-lambda.mjs).
 *   2. Sube el zip a un bucket S3 propio (lo crea si no existe).
 *   3. Despliega/actualiza el stack CloudFormation `mensajero-telemetria`.
 *   4. Imprime la URL WebSocket para configurar NG_APP_TELEMETRIA_WS_URL.
 *
 * Uso:
 *   node scripts/deploy-mensajero.mjs [--stage prod] [--region us-east-1] [--stack-name mensajero-telemetria]
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const args = process.argv.slice(2);
let stage = 'production';
let region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1';
let stackName = 'mensajero-telemetria';

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--stage' && args[i + 1]) stage = args[++i];
  else if (a === '--region' && args[i + 1]) region = args[++i];
  else if (a === '--stack-name' && args[i + 1]) stackName = args[++i];
}

function aws(...params) {
  return execFileSync('aws', params, {
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, AWS_REGION: region },
  }).trim();
}

function awsJson(...params) {
  return JSON.parse(aws(...params));
}

function main() {
  console.log(`[deploy-mensajero] región=${region} stage=${stage} stack=${stackName}`);

  // 1. Credenciales vigentes.
  const identidad = awsJson('sts', 'get-caller-identity');
  const accountId = identidad.Account;
  console.log(`[deploy-mensajero] identidad AWS: ${identidad.Arn}`);

  // 2. Bucket S3 para el zip de la Lambda (se crea si no existe).
  const bucket = `camisetas360-mensajero-${accountId}-${region}`;
  try {
    aws('s3api', 'head-bucket', '--bucket', bucket);
    console.log(`[deploy-mensajero] bucket S3 existente: ${bucket}`);
  } catch {
    console.log(`[deploy-mensajero] creando bucket S3: ${bucket}`);
    aws('s3', 'mb', `s3://${bucket}`);
  }

  // 3. Empaquetar Lambda y subir el zip a S3.
  execFileSync('node', [join(root, 'scripts', 'package-lambda.mjs')], {
    stdio: 'inherit',
    env: { ...process.env },
  });
  const zipLocal = join(root, '.aws', 'mensajero-telemetria.zip');
  const zipKey = `mensajero-telemetria/mensajero-telemetria.zip`;
  console.log(`[deploy-mensajero] subiendo zip a s3://${bucket}/${zipKey}`);
  aws('s3', 'cp', zipLocal, `s3://${bucket}/${zipKey}`);

  // 4. Desplegar stack CloudFormation.
  const template = join(root, 'infra', 'mensajero-telemetria.yaml');
  console.log('[deploy-mensajero] desplegando stack CloudFormation...');
  aws(
    'cloudformation',
    'deploy',
    '--template-file',
    template,
    '--stack-name',
    stackName,
    '--parameter-overrides',
    `S3Bucket=${bucket}`,
    `S3Key=${zipKey}`,
    `StageName=${stage}`,
    '--capabilities',
    'CAPABILITY_IAM',
  );

  // 5. Salidas del stack.
  const outputs = awsJson(
    'cloudformation',
    'describe-stacks',
    '--stack-name',
    stackName,
    '--query',
    'Stacks[0].Outputs',
  );
  const salida = {};
  for (const o of outputs) salida[o.OutputKey] = o.OutputValue;

  const wsUrl = salida.WebSocketUrl;
  console.log('\n================================================================================');
  console.log('[deploy-mensajero] DESPLIEGUE COMPLETADO');
  console.log(` API WebSocket: mensajero api (${salida.ApiId})`);
  console.log(` Stage: ${salida.StageName}`);
  console.log(` URL WebSocket: ${wsUrl}`);
  console.log(` Tabla DynamoDB: ${salida.TableName}`);
  console.log('================================================================================\n');

  console.log('Configurar en el frontend:');
  console.log(`  NG_APP_TELEMETRIA_WS_URL=${wsUrl}`);
  console.log('');
  console.log('  - En .env local:');
  console.log(`      NG_APP_TELEMETRIA_WS_URL=${wsUrl}`);
  console.log('      NG_APP_KAFKA_UI_URL=https://<kafka-ui>   # opcional, enlace del navbar (solo ADMIN)');
  console.log('  - En GitHub Actions (Settings > Secrets and variables > Actions > Variables):');
  console.log(`      NG_APP_TELEMETRIA_WS_URL=${wsUrl}`);
  console.log('');
  console.log('  Luego ejecutar: pnpm env:write   (regenera src/environments/env.generated.ts)');
  console.log('');
  console.log('Probar publicación de un topic de Kafka (simulado):');
  console.log(`  node scripts/publicar-telemetria.mjs --stack-name ${stackName} --region ${region}`);
}

main().catch((err) => {
  console.error('[deploy-mensajero] error:', err.message || err);
  process.exit(1);
});
