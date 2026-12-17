'use strict';

/**
 * Lambda del mensajero de telemetría en tiempo real (UI for Apache Kafka).
 *
 * Rutas de API Gateway WebSocket (API "mensajero api"):
 *   $connect    : el frontend (y cualquier admin) se conecta con `?token=<jwt>`.
 *                 Guarda connectionId + usuario en DynamoDB.
 *   $disconnect : elimina la conexión de DynamoDB.
 *   publicar    : publica un mensaje de telemetría a todas las conexiones activas
 *                 (o a una connectionId concreta) a través de
 *                 API Gateway Management API (@connections).
 *
 * No trae dependencias de npm: usa el AWS SDK v2 que ya incluye el runtime de
 * Node.js de Lambda. El paquete desplegado es solo este archivo (zip).
 *
 * Seguridad: el token se valida como presente y se decodifica su payload (sin
 * verificar firma) solo para asociar el connectionId a un usuario. En
 * producción se recomienda verificar la firma contra JWKS de Cognito o Entra ID.
 */

const AWS = require('aws-sdk');

const dynamodb = new AWS.DynamoDB({ apiVersion: '2012-08-10' });

const TABLE_NAME = process.env.TABLE_NAME || 'MensajeroConexiones';
const STAGE = process.env.WS_STAGE || 'prod';
const REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET',
};

function response(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  };
}

/** Decodifica el payload (segunda parte) de un JWT sin verificar la firma. */
function decodeJwtPayload(token) {
  try {
    const parts = String(token).split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(base64, 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

async function guardarConexion(connectionId, userId) {
  const ttl = Math.floor(Date.now() / 1000) + 24 * 60 * 60; // 24 h de vida máxima
  await dynamodb
    .putItem({
      TableName: TABLE_NAME,
      Item: {
        connectionId: { S: connectionId },
        userId: { S: userId || 'anonimo' },
        conectadoEn: { S: new Date().toISOString() },
        ttl: { N: String(ttl) },
      },
    })
    .promise();
}

async function eliminarConexion(connectionId) {
  await dynamodb
    .deleteItem({ TableName: TABLE_NAME, Key: { connectionId: { S: connectionId } } })
    .promise();
}

async function listarConexiones() {
  const ids = [];
  let lastKey = null;
  do {
    const data = await dynamodb
      .scan({ TableName: TABLE_NAME, ExclusiveStartKey: lastKey })
      .promise();
    for (const item of data.Items || []) {
      if (item.connectionId && item.connectionId.S) ids.push(item.connectionId.S);
    }
    lastKey = data.LastEvaluatedKey;
  } while (lastKey);
  return ids;
}

async function broadcast(endpoint, mensaje, connectionIds) {
  const apigw = new AWS.ApiGatewayManagementApi({
    apiVersion: '2018-11-29',
    endpoint,
  });
  const data = JSON.stringify(mensaje);
  const resultados = [];
  for (const connectionId of connectionIds) {
    try {
      await apigw.postToConnection({ ConnectionId: connectionId, Data: data }).promise();
      resultados.push({ connectionId, ok: true });
    } catch (err) {
      const codigo = err && err.code ? err.code : String(err);
      resultados.push({ connectionId, ok: false, error: codigo });
      // API Gateway devuelve 410 Gone cuando el cliente ya se desconectó.
      if (codigo === 'GoneException') {
        await eliminarConexion(connectionId).catch(() => {});
      }
    }
  }
  return resultados;
}

exports.handler = async (event) => {
  console.log('evento:', JSON.stringify(event));
  const routeKey = event.routeKey;
  const requestContext = event.requestContext || {};
  const connectionId = requestContext.connectionId;

  // CORS preflight por si algún cliente llama por HTTP.
  if (event.httpMethod === 'OPTIONS') {
    return response(204, {});
  }

  switch (routeKey) {
    case '$connect': {
      const token =
        (event.queryStringParameters && event.queryStringParameters.token) ||
        (event.headers && (event.headers.token || event.headers['sec-websocket-protocol']));
      if (!token) {
        return response(401, { error: 'token_requerido', message: 'Falta ?token=' });
      }
      const payload = decodeJwtPayload(token);
      const userId =
        payload &&
        (payload.sub || payload['cognito:username'] || payload.email || payload.preferred_username);
      await guardarConexion(connectionId, userId);
      return response(200, {
        conectado: true,
        connectionId,
        usuario: userId || null,
        api: 'mensajero api',
      });
    }

    case '$disconnect': {
      await eliminarConexion(connectionId).catch(() => {});
      return response(200, { desconectado: true, connectionId });
    }

    case 'publicar': {
      let cuerpo;
      try {
        cuerpo = JSON.parse(event.body || '{}');
      } catch {
        return response(400, { error: 'body_invalido', message: 'Enviar JSON válido.' });
      }
      const { tipo, productos, topicos, action, connectionId: destino } = cuerpo;
      // La selección de ruta usa $request.body.action; aceptar también action dentro del cuerpo.
      if (action && action !== 'publicar') {
        return response(400, {
          error: 'accion_no_soportada',
          message: `Acción '${action}' no válida.`,
        });
      }
      const mensaje = {
        tipo: tipo || 'telemetria',
        ...(productos ? { productos } : {}),
        ...(topicos ? { topicos } : {}),
        publicadoEn: new Date().toISOString(),
      };
      const endpoint = `https://${requestContext.domainName}/${requestContext.stage}`;
      let destinatarios = destino ? [destino] : await listarConexiones();
      destinatarios = destinatarios.filter(Boolean);
      const resultados = await broadcast(endpoint, mensaje, destinatarios);
      const fallos = resultados.filter((r) => !r.ok).length;
      return response(fallos === 0 ? 200 : 207, {
        enviados: destinatarios.length,
        fallos,
        resultados,
      });
    }

    default: {
      return response(200, {
        ok: true,
        api: 'mensajero api',
        descripcion: 'Telemetría en tiempo real para UI for Apache Kafka.',
        rutas: ['$connect', '$disconnect', 'publicar'],
        stage: STAGE,
        region: REGION,
      });
    }
  }
};
