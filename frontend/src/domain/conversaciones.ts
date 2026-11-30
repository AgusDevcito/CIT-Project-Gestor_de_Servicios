import type { Usuario } from "./servicios";

export type TipoConversacion = "SERVICIO" | "CAPACITACION" | "GENERAL";
export type EstadoConversacion = "ABIERTA" | "CERRADA";

export interface MensajeChat {
  id: number;
  conversacion_id: number;
  remitente_id: number;
  contenido: string;
  archivo_url: string | null;
  archivo_nombre: string | null;
  archivo_tipo: string | null;
  leido: boolean;
  createdAt: string;
  Remitente?: Usuario;
}

export interface ConversacionResumen {
  id: number;
  usuario_id: number;
  tipo: TipoConversacion;
  referencia_id: number | null;
  asunto: string;
  estado: EstadoConversacion;
  ultimo_mensaje_at: string;
  createdAt: string;
  Usuario?: Usuario;
  unreadCount: number;
  ultimoMensaje: {
    id: number;
    contenido: string;
    remitente_id: number;
    createdAt: string;
  } | null;
}

export interface CrearConversacionInput {
  tipo: TipoConversacion;
  referencia_id?: number | null;
  asunto: string;
  contenido: string;
  archivo?: File | null;
}
