/** GET /api/v1/analytics/metricas y STOMP /topic/metricas (un snapshot cada 2 s). */
export type TipoAlertaMetricas = 'FRAUDE' | 'NAVEGACION_ANOMALA' | 'PICO_TRAFICO';

export interface MetricasSnapshot {
  generadoEn: string;
  clicsUltimoMinuto: number;
  usuariosActivos: number;
  serieClics: { minuto: string; clics: number }[];
  productosMasVistos: { sku: string; nombre: string; vistas: number }[];
  eventosPorTipo: {
    PRODUCTO_VISTO?: number;
    ITEM_AGREGADO?: number;
    ITEM_ELIMINADO?: number;
    ENVIO_ACTUALIZADO?: number;
  };
  alertas: { tipo: TipoAlertaMetricas; mensaje: string; ocurridoEn: string }[];
}

/** Origen de los datos del dashboard. */
export type FuenteMetricas = 'conectando' | 'websocket' | 'polling' | 'sin-datos';

/**
 * Telemetría de API Gateway WebSocket (producción). Estado acumulado por producto: cada
 * mensaje reemplaza el producto por `sku` (no es un delta).
 */
export interface ProductoTelemetria {
  sku: string;
  nombre: string;
  categoria: string;
  precio: number;
  vistas: number;
  agregados: number;
  actualizadoEn: string;
}

/** Telemetría de un topic de Kafka que llega en tiempo real al dashboard (solo admins). */
export interface TopicoTelemetria {
  nombre: string;
  particiones: number;
  replicas: number;
  mensajesUltimoMinuto: number;
  tamañoBytes: number;
  actualizadoEn: string;
}

/** Tipos de mensaje que acepta el socket de telemetría de API Gateway WebSocket. */
export type TipoMensajeTelemetria = 'productos.actualizados' | 'topicos.actualizados';

export interface MensajeTelemetria {
  tipo: TipoMensajeTelemetria;
  productos?: ProductoTelemetria[];
  topicos?: TopicoTelemetria[];
}
