import { ENV, ORIGIN, azure, endpoints, ordersPolling, pagos, ws } from './shared';

/**
 * Desarrollo contra AWS (pnpm start). {API_BASE} = NG_APP_API_BASE_URL (API Gateway HTTP);
 * si está vacío se usa el mismo origen. El Gateway HTTP no hace proxy de STOMP: el tiempo real
 * usa la telemetría de API Gateway WebSocket (NG_APP_TELEMETRIA_WS_URL) o polling.
 */
export const environment = {
  production: false,

  frontendGateway: ORIGIN,
  apiGateway: ENV.apiBaseUrl || ORIGIN,

  endpoints,

  /** STOMP solo existe en local (docker compose); vacío = no se intenta. */
  wsBase: '',
  telemetriaWsUrl: ENV.telemetriaWsUrl,
  ws,

  ordersPolling,
  pagos,
  azure,

  /** Kafka UI solo si se configura (ORIGIN aquí es el dev server); vacío = sin botón. */
  kafkaUiUrl: ENV.kafkaUiUrl,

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
