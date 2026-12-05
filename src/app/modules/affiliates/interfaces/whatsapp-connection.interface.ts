/**
 * Conexión del número de WhatsApp desde el panel. Espeja lo que devuelve
 * /whatsapp/connection en el backend (whatsapp-connection.service.ts).
 * Ninguna respuesta trae el token ni la clave secreta.
 */

export interface WhatsappConnectionStatus {
  /** WHATSAPP_INTAKE_ENABLED en el servidor: apagado, el webhook responde 404. */
  enabled: boolean;
  /** Hay clave de cifrado (WHATSAPP_CREDENTIALS_KEY): se puede conectar desde aquí. */
  canStoreCredentials: boolean;
  /** database = conectado desde el panel; env = variables del servidor; none = sin configurar. */
  source: 'database' | 'env' | 'none';
  /** La conexión guardada no se puede descifrar: cambió la clave del servidor. */
  unreadable: boolean;
  webhookUrl: string;
  /** Meta solo puede llamar a una URL pública con HTTPS. */
  webhookUrlIsPublic: boolean;
  connection: {
    phoneNumberId: string | null;
    wabaId: string | null;
    displayPhoneNumber: string | null;
    verifiedName: string | null;
    /** "…x9Qz": últimos caracteres del token guardado. */
    tokenHint: string | null;
    /** OVERRIDE = la URL del webhook se puso por API; APP = hay que escribirla en el panel de Meta. */
    webhookMode: 'OVERRIDE' | 'APP' | null;
    verifyToken: string | null;
    connectedAt: string | null;
  } | null;
  /** Lo que Meta dice del número en este momento. */
  live: {
    status: string | null;
    qualityRating: string | null;
    nameStatus: string | null;
    registered: boolean;
  } | null;
  liveError: string | null;
  lastInboundAt: string | null;
}

export interface WhatsappPhoneNumber {
  id: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  codeVerificationStatus: string | null;
  status: string | null;
  platformType: string | null;
  qualityRating: string | null;
  nameStatus: string | null;
  /** Ya opera en la Cloud API: no hace falta PIN. */
  registered: boolean;
  /** Ya se comprobó con el código por SMS o llamada que el número es de la empresa. */
  verified: boolean;
}

export interface WhatsappConnectStep {
  step: 'NUMERO' | 'CLAVE' | 'REGISTRO' | 'CREDENCIALES' | 'WEBHOOK';
  status: 'ok' | 'skipped' | 'warning' | 'error';
  message: string;
}

export interface WhatsappConnectResult {
  connected: boolean;
  webhookMode: 'OVERRIDE' | 'APP' | null;
  steps: WhatsappConnectStep[];
  manual: { callbackUrl: string; verifyToken: string } | null;
}

export interface WhatsappDisconnectResult {
  disconnected: boolean;
  warning: string | null;
  fallbackToEnv: boolean;
}

export interface WhatsappConnectPayload {
  accessToken: string;
  appSecret: string;
  wabaId: string;
  phoneNumberId: string;
  pin?: string;
}
