import { ENV, ORIGIN, azure, endpoints, ordersPolling, pagos, ws } from './shared';

/**
 * Producción: todo pasa por el API Gateway HTTP (NG_APP_API_BASE_URL), que maneja CORS.
 * Tiempo real por API Gateway WebSocket (NG_APP_TELEMETRIA_WS_URL); sin URL, polling cada 5 s.
 */
export const environment = {
  production: true,

  frontendGateway: ORIGIN,
  apiGateway: ENV.apiBaseUrl || ORIGIN,

  endpoints,

  wsBase: '',
  telemetriaWsUrl: ENV.telemetriaWsUrl,
  ws,

  ordersPolling,
  pagos,
  azure,

  /** Kafka UI se publica en el mismo API Gateway del frontend (/kafka-ui/); la URL explícita manda. */
  kafkaUiUrl: ENV.kafkaUiUrl || `${ORIGIN}/kafka-ui/`,

  cognito: {
    region: 'us-east-1',
    userPoolId: 'us-east-1_0HA3YBVLC',
    clientId: '1ekcvhhceudfrau509k55e9ogf',
    domain: 'https://camisetas360-792822476248.auth.us-east-1.amazoncognito.com',
    redirectUri: `${ORIGIN}/auth/cognito/callback`,
    logoutUri: `${ORIGIN}/`,
    // aws.cognito.signin.user.admin: carrito lee el email con GetUser usando este access token
    // (sin ese scope, el checkout responde 422). Los tokens del formulario (Lambda) ya lo traen.
    scopes: ['openid', 'email', 'profile', 'aws.cognito.signin.user.admin'],
  },
};
