import type {
  ConversacionResumen,
  CrearConversacionInput,
  EstadoConversacion,
  MensajeChat,
} from "../domain/conversaciones";
import { env } from "../lib/env";
import { http } from "../lib/http";
import { tokenStore } from "../lib/token-store";

export const listarConversaciones = async (filters?: {
  estado?: string;
  tipo?: string;
}): Promise<{ totalUnread: number; data: ConversacionResumen[] }> => {
  const params = new URLSearchParams();
  if (filters?.estado) params.set("estado", filters.estado);
  if (filters?.tipo) params.set("tipo", filters.tipo);
  const qs = params.toString();
  const { data } = await http.get<{
    totalUnread: number;
    data: ConversacionResumen[];
  }>(`/conversaciones${qs ? `?${qs}` : ""}`);
  return data;
};

export const crearConversacion = async (
  input: CrearConversacionInput,
): Promise<{
  msg: string;
  data: { conversacion: ConversacionResumen; mensaje: MensajeChat };
}> => {
  const formData = new FormData();
  formData.append("tipo", input.tipo);
  if (input.referencia_id) {
    formData.append("referencia_id", String(input.referencia_id));
  }
  formData.append("asunto", input.asunto);
  formData.append("contenido", input.contenido);
  if (input.archivo) {
    formData.append("archivo", input.archivo);
  }

  const { data } = await http.post<{
    msg: string;
    data: { conversacion: ConversacionResumen; mensaje: MensajeChat };
  }>("/conversaciones", formData);
  return data;
};

export const obtenerMensajesConversacion = async (
  conversacionId: number,
): Promise<{ conversacion: ConversacionResumen; mensajes: MensajeChat[] }> => {
  const { data } = await http.get<{
    conversacion: ConversacionResumen;
    mensajes: MensajeChat[];
  }>(`/conversaciones/${conversacionId}/mensajes`);
  return data;
};

export const enviarMensajeConversacion = async (
  conversacionId: number,
  contenido: string,
  archivo?: File | null,
): Promise<{ msg: string; data: MensajeChat }> => {
  const formData = new FormData();
  formData.append("contenido", contenido);
  if (archivo) {
    formData.append("archivo", archivo);
  }

  const { data } = await http.post<{ msg: string; data: MensajeChat }>(
    `/conversaciones/${conversacionId}/mensajes`,
    formData,
  );
  return data;
};

export const cambiarEstadoConversacion = async (
  conversacionId: number,
  estado: EstadoConversacion,
): Promise<{ msg: string; data: ConversacionResumen }> => {
  const { data } = await http.patch<{
    msg: string;
    data: ConversacionResumen;
  }>(`/conversaciones/${conversacionId}/estado`, { estado });
  return data;
};

export const descargarAdjuntoMensajeBlob = async (
  mensajeId: number,
): Promise<{ blob: Blob; contentType: string }> => {
  const res = await http.get<Blob>(`/mensajes/${mensajeId}/archivo`, {
    responseType: "blob",
  });
  return {
    blob: res.data,
    contentType: String(res.headers["content-type"] || "application/octet-stream"),
  };
};

export const crearStreamUrlConversaciones = (): string | null => {
  const token = tokenStore.leer();
  if (!token) return null;
  return `${env.apiUrl}/conversaciones/stream?token=${encodeURIComponent(token)}`;
};
