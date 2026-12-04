import type { Propuesta } from "../../domain/propuestas";
import type { Solicitud } from "../../domain/solicitudes";
import { formatearFecha, obtenerNombreVisible } from "../../lib/formatters";

export type TimelineStepStatus =
  | "completed"
  | "current"
  | "upcoming"
  | "rejected"
  | "cancelled";

export interface TimelineStep {
  id: string;
  label: string;
  description?: string;
  date?: string | null;
  status: TimelineStepStatus;
}

export interface StatusTimelineProps {
  steps: TimelineStep[];
  ariaLabel?: string;
  className?: string;
}

const STEP_CIRCLE_CLASSES: Record<TimelineStepStatus, string> = {
  completed:
    "border-cit-accent bg-cit-accent text-white shadow-[0_0_0_3px_rgba(46,160,67,0.18)]",
  current:
    "border-status-warning bg-status-warning-emphasis/30 text-status-warning shadow-[0_0_0_3px_rgba(210,153,34,0.2)]",
  upcoming: "border-gh-border bg-gh-surface text-gh-muted",
  rejected:
    "border-status-danger-emphasis bg-status-danger-emphasis/25 text-status-danger shadow-[0_0_0_3px_rgba(248,81,73,0.18)]",
  cancelled:
    "border-gh-muted bg-gh-elevated text-gh-muted shadow-[0_0_0_3px_rgba(139,148,158,0.15)]",
};

const STEP_LABEL_CLASSES: Record<TimelineStepStatus, string> = {
  completed: "text-cit-accent-emphasis",
  current: "text-status-warning",
  upcoming: "text-gh-muted",
  rejected: "text-status-danger",
  cancelled: "text-gh-muted line-through",
};

function StepIcon({
  status,
  index,
}: {
  status: TimelineStepStatus;
  index: number;
}) {
  if (status === "completed") {
    return (
      <svg
        viewBox="0 0 16 16"
        fill="currentColor"
        className="h-3.5 w-3.5"
        aria-hidden="true"
      >
        <path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z" />
      </svg>
    );
  }
  if (status === "rejected" || status === "cancelled") {
    return (
      <svg
        viewBox="0 0 16 16"
        fill="currentColor"
        className="h-3.5 w-3.5"
        aria-hidden="true"
      >
        <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z" />
      </svg>
    );
  }
  return <span className="text-xs font-bold">{index + 1}</span>;
}

export function StatusTimeline({
  steps,
  ariaLabel = "Línea de seguimiento de estado",
  className = "",
}: StatusTimelineProps) {
  const pasoDestacado =
    steps.find(
      (s) =>
        s.status === "current" ||
        s.status === "rejected" ||
        s.status === "cancelled",
    ) ??
    [...steps].reverse().find((s) => s.status === "completed") ??
    steps[0];

  return (
    <div
      aria-label={ariaLabel}
      className={`rounded-xl border border-gh-elevated bg-gh-canvas/70 px-4 py-3 ${className}`}
    >
      <ol className="flex items-start justify-between gap-2">
        {steps.map((step, index) => {
          const isLast = index === steps.length - 1;
          const lineCompleted = step.status === "completed";

          return (
            <li
              key={step.id}
              className={`flex min-w-0 flex-col items-center text-center ${
                isLast ? "shrink-0" : "flex-1"
              }`}
            >
              <div className="flex w-full items-center">
                {index > 0 && (
                  <div
                    aria-hidden="true"
                    className={`h-0.5 flex-1 rounded-full transition-colors ${
                      steps[index - 1]?.status === "completed"
                        ? "bg-cit-accent"
                        : "bg-gh-border"
                    }`}
                  />
                )}
                <div
                  className={`mx-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${STEP_CIRCLE_CLASSES[step.status]}`}
                >
                  <StepIcon status={step.status} index={index} />
                </div>
                {!isLast && (
                  <div
                    aria-hidden="true"
                    className={`h-0.5 flex-1 rounded-full transition-colors ${
                      lineCompleted ? "bg-cit-accent" : "bg-gh-border"
                    }`}
                  />
                )}
              </div>

              <div className="mt-1.5 px-1">
                <p
                  className={`text-[11px] font-semibold leading-snug sm:text-xs ${STEP_LABEL_CLASSES[step.status]}`}
                >
                  {step.label}
                </p>
                {step.date && (
                  <p className="mt-0.5 text-[10px] text-gh-muted">
                    {step.date}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {pasoDestacado?.description && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-gh-elevated/80 pt-2.5 text-xs text-gh-muted">
          <span
            className={`font-semibold ${STEP_LABEL_CLASSES[pasoDestacado.status]}`}
          >
            {pasoDestacado.label.replace(/^\d+\.\s*/, "")}:
          </span>
          <span className="leading-snug text-gh-text/90">
            {pasoDestacado.description}
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * Construye los pasos de seguimiento para una Propuesta organizacional.
 */
export function buildPropuestaTimelineSteps(propuesta: Propuesta): TimelineStep[] {
  const codigo = (propuesta.Estado?.codigo ?? "PENDIENTE").toUpperCase();
  const fechaCreacion = formatearFecha(propuesta.createdAt);
  const fechaRevision = propuesta.citFechaRevision
    ? formatearFecha(propuesta.citFechaRevision)
    : null;
  const revisorNombre = propuesta.Revisor
    ? obtenerNombreVisible({
        nombre: propuesta.Revisor.Profile?.first_name,
        apellido: propuesta.Revisor.Profile?.last_name,
        username: propuesta.Revisor.username,
      })
    : null;

  if (codigo === "CANCELADA" || codigo === "CANCELADO") {
    return [
      {
        id: "enviada",
        label: "1. Presentada",
        date: fechaCreacion,
        description: "Propuesta registrada por tu organización.",
        status: "completed",
      },
      {
        id: "revision",
        label: "2. Evaluación CIT",
        date: fechaRevision,
        description: "Proceso interrumpido a solicitud del autor.",
        status: "cancelled",
      },
      {
        id: "dictamen",
        label: "3. Propuesta cancelada",
        description: "La propuesta fue dada de baja antes del dictamen final.",
        status: "cancelled",
      },
    ];
  }

  if (codigo === "PENDIENTE") {
    return [
      {
        id: "enviada",
        label: "1. Presentada",
        date: fechaCreacion,
        description: "Registrada y en bandeja de ingreso del CIT.",
        status: "completed",
      },
      {
        id: "revision",
        label: "2. En espera de revisión",
        description: "Pendiente de asignación a un evaluador técnico.",
        status: "current",
      },
      {
        id: "dictamen",
        label: "3. Dictamen y catálogo",
        description: "Resolución técnica e incorporación como servicio.",
        status: "upcoming",
      },
    ];
  }

  if (codigo === "EN_REVISION") {
    return [
      {
        id: "enviada",
        label: "1. Presentada",
        date: fechaCreacion,
        description: "Documentación recibida correctamente.",
        status: "completed",
      },
      {
        id: "revision",
        label: "2. En evaluación técnica",
        date: fechaRevision,
        description: revisorNombre
          ? `Evaluador asignado: ${revisorNombre}.`
          : "Analizando viabilidad técnica y equipamiento.",
        status: "current",
      },
      {
        id: "dictamen",
        label: "3. Dictamen y catálogo",
        description: "Próxima emisión de dictamen fundamentado.",
        status: "upcoming",
      },
    ];
  }

  if (codigo === "RECHAZADO" || codigo === "RECHAZADA") {
    return [
      {
        id: "enviada",
        label: "1. Presentada",
        date: fechaCreacion,
        description: "Propuesta recibida.",
        status: "completed",
      },
      {
        id: "revision",
        label: "2. Evaluada por el CIT",
        date: fechaRevision,
        description: revisorNombre
          ? `Revisada por ${revisorNombre}.`
          : "Evaluación técnica completada.",
        status: "completed",
      },
      {
        id: "dictamen",
        label: "3. Dictamen: No aprobada",
        date: fechaRevision,
        description:
          propuesta.citJustificacion ||
          "Consultá las observaciones técnicas del evaluador.",
        status: "rejected",
      },
    ];
  }

  // APROBADO / ACEPTADA
  return [
    {
      id: "enviada",
      label: "1. Presentada",
      date: fechaCreacion,
      description: "Propuesta ingresada al CIT.",
      status: "completed",
    },
    {
      id: "revision",
      label: "2. Evaluada por el CIT",
      date: fechaRevision,
      description: revisorNombre
        ? `Dictaminada por ${revisorNombre}.`
        : "Viabilidad técnica validada.",
      status: "completed",
    },
    {
      id: "dictamen",
      label: "3. Aceptada y en Catálogo",
      date: fechaRevision,
      description: propuesta.servicio_generado_id
        ? `Convertida en Servicio Oficial #${propuesta.servicio_generado_id}.`
        : "Aprobada e incorporada a la oferta institucional.",
      status: "completed",
    },
  ];
}

/**
 * Construye los pasos de seguimiento para una Solicitud de Servicio.
 */
export function buildSolicitudTimelineSteps(solicitud: Solicitud): TimelineStep[] {
  const codigo = (solicitud.Estado?.codigo ?? "PENDIENTE").toUpperCase();
  const fechaSolicitud = formatearFecha(
    solicitud.fecha_solicitud || solicitud.createdAt,
  );
  const fechaCancelacion = solicitud.fecha_cancelacion
    ? formatearFecha(solicitud.fecha_cancelacion)
    : null;

  if (codigo === "CANCELADA" || codigo === "CANCELADO") {
    return [
      {
        id: "solicitada",
        label: "1. Solicitud enviada",
        date: fechaSolicitud,
        description: "Registrada en el sistema del CIT.",
        status: "completed",
      },
      {
        id: "ejecucion",
        label: "2. Coordinación técnica",
        description: "Tramitación detenida.",
        status: "cancelled",
      },
      {
        id: "cierre",
        label: "3. Solicitud cancelada",
        date: fechaCancelacion,
        description: "Cancelada antes de su ejecución.",
        status: "cancelled",
      },
    ];
  }

  if (codigo === "RECHAZADO" || codigo === "RECHAZADA") {
    return [
      {
        id: "solicitada",
        label: "1. Solicitud enviada",
        date: fechaSolicitud,
        description: "Registrada en el sistema del CIT.",
        status: "completed",
      },
      {
        id: "ejecucion",
        label: "2. Revisión técnica",
        description: "Evaluada por el laboratorio del CIT.",
        status: "completed",
      },
      {
        id: "cierre",
        label: "3. Solicitud rechazada",
        description:
          solicitud.observaciones_cit ||
          "No pudo ser procesada en esta instancia.",
        status: "rejected",
      },
    ];
  }

  if (codigo === "PENDIENTE") {
    return [
      {
        id: "solicitada",
        label: "1. Solicitud enviada",
        date: fechaSolicitud,
        description: "Recibida en la bandeja técnica del CIT.",
        status: "completed",
      },
      {
        id: "ejecucion",
        label: "2. Pendiente de asignación",
        description: "En espera de confirmación y turno de laboratorio.",
        status: "current",
      },
      {
        id: "cierre",
        label: "3. Ejecución y resultado",
        description: "Realización del servicio e informe técnico.",
        status: "upcoming",
      },
    ];
  }

  if (
    codigo === "EN_REVISION" ||
    codigo === "APROBADO" ||
    codigo === "ACEPTADA"
  ) {
    return [
      {
        id: "solicitada",
        label: "1. Solicitud enviada",
        date: fechaSolicitud,
        description: "Recepción confirmada.",
        status: "completed",
      },
      {
        id: "ejecucion",
        label: "2. En curso / Aprobada",
        description:
          solicitud.observaciones_cit ||
          "El equipo del CIT está coordinando o ejecutando el servicio.",
        status: "current",
      },
      {
        id: "cierre",
        label: "3. Finalización e informe",
        description: "Emisión de resultados técnicos finales.",
        status: "upcoming",
      },
    ];
  }

  // FINALIZADA (o con resultado oficial entregado)
  const fechaEntrega = solicitud.fecha_entrega_resultado
    ? formatearFecha(solicitud.fecha_entrega_resultado)
    : null;
  const tieneResultado = Boolean(solicitud.resultado_archivo_url);

  return [
    {
      id: "solicitada",
      label: "1. Solicitud enviada",
      date: fechaSolicitud,
      description: "Recepción confirmada.",
      status: "completed",
    },
    {
      id: "ejecucion",
      label: "2. Ejecución técnica",
      description: "Servicio y ensayos realizados por el CIT.",
      status: "completed",
    },
    {
      id: "cierre",
      label: tieneResultado
        ? "3. Resultado Oficial Entregado"
        : "3. Servicio finalizado",
      date: fechaEntrega,
      description:
        solicitud.resultado_observaciones ||
        solicitud.observaciones_cit ||
        (solicitud.resultado_nombre
          ? `Informe disponible: ${solicitud.resultado_nombre}`
          : "Servicio completado satisfactoriamente."),
      status: "completed",
    },
  ];
}
