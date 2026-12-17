#!/usr/bin/env node
/**
 * Publica un mensaje de telemetría en la API WebSocket "mensajero api" para que
 * los clientes conectados (admins) lo reciban en tiempo real.
 *
 * Simula el puente Kafka -> WebSocket: lee las conexiónes activas de la tabla
 * DynamoDB y les envía un mensaje mediante API Gateway Management API.
 *
 * Requisitos: AWS CLI configurado (la Lambda de la API debe estar desplegada).
 *
 * Uso:
 *   node scripts/publicar-telemetria.mjs [--stack-name mensajero-telemetria] [--region us-east-1]
 *   node scripts/publicar-telemetria.mjs --tipo topicos.actualizados --topico pagos --particiones 3
 */
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
let stackName = 'mensajero-telemetria';
let region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1';
let tipo = 'productos.actualizados';
let topico = null;

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--stack-name' && args[i + 1]) stackName = args[++i];
  else if (a === '--region' && args[i + 1]) region = args[++i];
  else if (a === '--tipo' && args[i + 1]) tipo = args[++i];
  else if (a === '--topico' && args[i + 1]) topico = args[++i];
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
  // Salidas del stack CloudFormation.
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

  const tableName = salida.TableName;
  const endpoint = `https://${salida.ApiId}.execute-api.${region}.amazonaws.com/${salida.StageName}`;
  console.log(`[publicar-telemetria] endpoint=${endpoint} tabla=${tableName}`);

  // Conexiones activas registradas en DynamoDB (por $connect / limpiadas por $disconnect y TTL).
  const rows = awsJson(
    'dynamodb',
    'scan',
    '--table-name',
    tableName,
    '--query',
    'Items[*].connectionId.S',
    '--output',
    'json',
  );
  const connectionIds = Array.isArray(rows) ? rows : [];
  console.log(`[publicar-telemetria] conexiones activas: ${connectionIds.length}`);

  const ahora = new Date().toISOString();
  const mensaje =
    tipo === 'topicos.actualizados' && topico
      ? {
          tipo: 'topicos.actualizados',
          topicos: [
            {
              nombre: topico,
              particiones: 3,
              replicas: 2,
              mensajesUltimoMinuto: Math.floor(Math.random() * 500) + 50,
              tamañoBytes: Math.floor(Math.random() * 20_000_000) + 1_000_000,
              actualizadoEn: ahora,
            },
          ],
          publicadoEn: ahora,
        }
      : {
          tipo: 'productos.actualizados',
          productos: [
            {
              sku: 'CAM-001',
              nombre: 'Camiseta Titular 2026',
              categoria: 'futbol',
              precio: 39.99,
              vistas: Math.floor(Math.random() * 1000) + 100,
              agregados: Math.floor(Math.random() * 50) + 5,
              actualizadoEn: ahora,
            },
          ],
          publicadoEn: ahora,
        };

  const data = Buffer.from(JSON.stringify(mensaje)).toString('base64');
  let enviados = 0;
  let fallos = 0;
  for (const connectionId of connectionIds) {
    try {
      aws(
        'apigatewaymanagementapi',
        'post-to-connection',
        '--endpoint',
        endpoint,
        '--connection-id',
        connectionId,
        '--data',
        data,
      );
      enviados++;
    } catch (err) {
      fallos++;
      const mensajeError = err.stderr || err.message || String(err);
      if (/GoneException|410/.test(mensajeError)) {
        console.log(`[publicar-telemetria] conexión muerta eliminada: ${connectionId}`);
        aws('dynamodb', 'delete-item', '--table-name', tableName, '--key', `{"connectionId": {"S": "${connectionId}"}}`);
      } else {
        console.warn(`[publicar-telemetria] fallo al enviar a ${connectionId}: ${mensajeError.slice(0, 200)}`);
      }
    }
  }

  console.log('\n================================================================================');
  console.log('[publicar-telemetria] PUBLICADO');
  console.log(` Tipo: ${mensaje.tipo}`);
  console.log(` Enviados: ${enviados}, fallos: ${fallos}, conexiones: ${connectionIds.length}`);
  console.log('================================================================================\n');
}

main().catch((err) => {
  console.error('[publicar-telemetria] error:', err.message || err);
  process.exit(1);
});
