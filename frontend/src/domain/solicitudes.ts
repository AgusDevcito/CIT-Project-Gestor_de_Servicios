/**
 * Contratos de dominio y DTOs para el módulo de Solicitudes de Servicio
 * y Entrega Digital de Resultados (Nivel 2).
 */

import type { Estado, EstadoDTO } from "./catalogos";
import type { Servicio, ServicioDTO, Usuario, UsuarioResumenDTO } from "./servicios";

export type DictamenResultadoSolicitud =
  | "INFORME_EMITIDO"
  | "NEGATIVO"
  | "POSITIVO"
  | "MUESTRA_NO_APTA";

export const DICTAMENES_RESULTADO: readonly {
  codigo: DictamenResultadoSolicitud;
  etiqueta: string;
  descripcion: string;
  badgeVariant: "success" | "danger" | "warning" | "info";
}[] = [
  {
    codigo: "INFORME_EMITIDO",
    etiqueta: "Informe técnico emitido",
    descripcion: "Análisis de forrajes, nutrición, biotecnología o asesoría general.",
    badgeVariant: "info",
  },
  {
    codigo: "NEGATIVO",
    etiqueta: "Negativo / Sin hallazgos",
    descripcion: "Diagnóstico sanitario sin reactores ni patógenos detectados.",
    badgeVariant: "success",
  },
  {
    codigo: "POSITIVO",
    etiqueta: "Positivo / Hallazgos detectados",
    descripcion: "Se detectaron casos positivos o reactores que requieren acción sanitaria.",
    badgeVariant: "danger",
  },
  {
    codigo: "MUESTRA_NO_APTA",
    etiqueta: "Muestra no apta / Repetir toma",
    descripcion: "La muestra no permitió análisis concluyente; coordinar nueva toma.",
    badgeVariant: "warning",
  },
];

export const obtenerMetaDictamen = (codigo?: string | null) =>
  DICTAMENES_RESULTADO.find((d) => d.codigo === (codigo ?? "").toUpperCase()) ?? {
    codigo: "INFORME_EMITIDO" as DictamenResultadoSolicitud,
    etiqueta: "Informe técnico emitido",
    descripcion: "Análisis de forrajes, nutrición, biotecnología o asesoría general.",
    badgeVariant: "info" as const,
  };

export interface SolicitudDTO {
  id: number;
  user_id: number;
  servicio_id: number;
  estado_id: number;
  fecha_solicitud: string | null;
  observaciones_cit?: string | null;
  fecha_cancelacion?: string | null;
  cancelado_por_id?: number | null;
  resultado_archivo_url?: string | null;
  resultado_nombre?: string | null;
  resultado_observaciones?: string | null;
  resultado_dictamen?: DictamenResultadoSolicitud | null;
  fecha_entrega_resultado?: string | null;
  beneficiario_nombre?: string | null;
  beneficiario_dni_cuit?: string | null;
  beneficiario_localidad?: string | null;
  createdAt: string;
  Servicio?: ServicioDTO;
  Estado?: EstadoDTO;
  Solicitante?: UsuarioResumenDTO;
}

export interface SolicitudesListResponseDTO {
  count?: number;
  data: SolicitudDTO[];
}

export interface SolicitudItemResponseDTO {
  msg?: string;
  data: SolicitudDTO;
}

export interface Solicitud {
  id: number;
  user_id: number;
  servicio_id: number;
  estado_id: number;
  fecha_solicitud: string | null;
  observaciones_cit?: string | null;
  fecha_cancelacion?: string | null;
  cancelado_por_id?: number | null;
  resultado_archivo_url?: string | null;
  resultado_nombre?: string | null;
  resultado_observaciones?: string | null;
  resultado_dictamen?: DictamenResultadoSolicitud | null;
  fecha_entrega_resultado?: string | null;
  beneficiario_nombre?: string | null;
  beneficiario_dni_cuit?: string | null;
  beneficiario_localidad?: string | null;
  createdAt: string;
  Servicio?: Servicio;
  Estado?: Estado;
  Solicitante?: Usuario;
}

export interface SubirResultadoSolicitudInput {
  archivo?: File | null;
  dictamen?: DictamenResultadoSolicitud;
  observaciones?: string;
  finalizar?: boolean;
}
