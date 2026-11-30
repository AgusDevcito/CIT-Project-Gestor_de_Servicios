import type {
  ConversacionResumen,
  CrearConversacionInput,
  EstadoConversacion,
  MensajeChat,
} from "../domain/conversaciones";
import * as repo from "../repositories/conversaciones.repository";

export const getConversaciones = (filters?: {
  estado?: string;
  tipo?: string;
}): Promise<{ totalUnread: number; data: ConversacionResumen[] }> =>
  repo.listarConversaciones(filters);

export const createConversacion = (input: CrearConversacionInput) =>
  repo.crearConversacion(input);

export const getMensajes = (conversacionId: number) =>
  repo.obtenerMensajesConversacion(conversacionId);

export const sendMensaje = (
  conversacionId: number,
  contenido: string,
  archivo?: File | null,
): Promise<{ msg: string; data: MensajeChat }> =>
  repo.enviarMensajeConversacion(conversacionId, contenido, archivo).then((r) => r);

export const sendMensajeWithResult = (
  conversacionId: number,
  contenido: string,
  archivo?: File | null,
) => repo.enviarMensajeConversacion(conversacionId, contenido, archivo);

export const updateEstadoConversacion = (
  conversacionId: number,
  estado: EstadoConversacion,
) => repo.cambiarEstadoConversacion(conversacionId, estado);

export const fetchAdjuntoMensaje = (mensajeId: number) =>
  repo.descargarAdjuntoMensajeBlob(mensajeId);

export const getChatStreamUrl = (): string | null =>
  repo.crearStreamUrlConversaciones();
