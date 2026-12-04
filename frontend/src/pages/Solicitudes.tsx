import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { Alert } from "../components/ui/Alert";
import { Badge, badgeVariantPorEstado } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DocumentPreviewModal } from "../components/ui/DocumentPreviewModal";
import { EmptyState } from "../components/ui/EmptyState";
import { Modal } from "../components/ui/Modal";
import { PageHeader } from "../components/ui/PageHeader";
import { SearchFilterBar } from "../components/ui/SearchFilterBar";
import { Skeleton } from "../components/ui/Skeleton";
import {
  StatusTimeline,
  buildPropuestaTimelineSteps,
  buildSolicitudTimelineSteps,
} from "../components/ui/StatusTimeline";
import { useAuth } from "../context/useAuth";
import type {
  DictamenResultadoSolicitud,
  Propuesta,
  Sector,
  Solicitud,
} from "../domain/entidades";
import { getApiError } from "../domain/errors";
import { esPersonalCIT } from "../domain/roles";
import {
  DICTAMENES_RESULTADO,
  obtenerMetaDictamen,
} from "../domain/solicitudes";
import {
  formatearFecha,
  formatearPrecio,
  obtenerNombreVisible,
} from "../lib/formatters";
import { getSectores } from "../services/catalogosService";
import {
  deletePropuesta,
  dictaminarPropuesta,
  getPropuestas,
  tomarPropuestaEnRevision,
} from "../services/propuestasService";
import {
  deleteSolicitud,
  getSolicitudes,
  subirResultadoSolicitud,
  updateSolicitudEstado,
} from "../services/solicitudesService";

type TabBandejaCIT = "propuestas" | "servicios";
type OrdenListado = "recientes" | "antiguas" | "titulo";
type DecisionRevision = "ACEPTADA" | "RECHAZADO";

const MINIMO_JUSTIFICACION = 15;
const MAX_RESULTADO_BYTES = 10 * 1024 * 1024;
const EXTENSIONES_RESULTADO = [".pdf", ".png", ".jpg", ".jpeg", ".webp"];

const obtenerNombreOrganismo = (propuesta: Propuesta): string => {
  if (propuesta.nombre_organismo?.trim()) {
    return propuesta.nombre_organismo.trim();
  }
  if (propuesta.Solicitante) {
    return obtenerNombreVisible({
      nombre: propuesta.Solicitante.Profile?.first_name,
      apellido: propuesta.Solicitante.Profile?.last_name,
      username: propuesta.Solicitante.username,
    });
  }
  return `Organismo #${propuesta.solicitante}`;
};

const obtenerEmailOrganismo = (propuesta: Propuesta): string =>
  propuesta.email_contacto?.trim() ||
  propuesta.Solicitante?.email ||
  "No especificado";

const normalizarCodigoEstado = (codigo?: string | null): string => {
  const upper = (codigo ?? "PENDIENTE").toUpperCase();
  if (upper === "APROBADO") return "ACEPTADA";
  return upper;
};

const etiquetaEstadoRevision = (propuesta: Propuesta): string => {
  const codigo = normalizarCodigoEstado(propuesta.Estado?.codigo);
  if (codigo === "EN_REVISION") return "En revisión";
  if (codigo === "ACEPTADA") return "Aceptada";
  if (codigo === "RECHAZADO") return "Rechazada";
  return propuesta.Estado?.nombre || "Pendiente";
};

export default function Solicitudes() {
  const { user } = useAuth();
  const isCIT = esPersonalCIT(user?.rol);

  const [tabActiva, setTabActiva] = useState<TabBandejaCIT>("propuestas");
  const [propuestas, setPropuestas] = useState<Propuesta[]>([]);
  const [solicitudesServicio, setSolicitudesServicio] = useState<Solicitud[]>(
    [],
  );
  const [sectores, setSectores] = useState<Sector[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // Filtros y ordenamiento
  const [searchQuery, setSearchQuery] = useState("");
  const [estadoFilter, setEstadoFilter] = useState("");
  const [sectorFilter, setSectorFilter] = useState("");
  const [orden, setOrden] = useState<OrdenListado>("recientes");

  // Propuesta seleccionada para ver detalle y revisar
  const [seleccionadaId, setSeleccionadaId] = useState<number | null>(null);

  // Estado del formulario de revisión y publicación de servicio
  const [tomandoRevision, setTomandoRevision] = useState(false);
  const [decision, setDecision] = useState<DecisionRevision | "">("");
  const [publicarServicio, setPublicarServicio] = useState(true);
  const [justificacion, setJustificacion] = useState("");
  const [servicioNombre, setServicioNombre] = useState("");
  const [servicioDescripcion, setServicioDescripcion] = useState("");
  const [servicioPrecio, setServicioPrecio] = useState("0");
  const [procesandoDictamen, setProcesandoDictamen] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Gestión de Solicitudes de Servicios y Entrega Digital de Resultados (Nivel 2)
  const [updatingSolicitudId, setUpdatingSolicitudId] = useState<number | null>(
    null,
  );
  const [deletingSolicitudId, setDeletingSolicitudId] = useState<number | null>(
    null,
  );
  const [solicitudResultadoModal, setSolicitudResultadoModal] =
    useState<Solicitud | null>(null);
  const [dictamenResultado, setDictamenResultado] =
    useState<DictamenResultadoSolicitud>("INFORME_EMITIDO");
  const [archivoResultado, setArchivoResultado] = useState<File | null>(null);
  const [observacionesResultado, setObservacionesResultado] = useState("");
  const [finalizarAlEmitir, setFinalizarAlEmitir] = useState(true);
  const [subiendoResultado, setSubiendoResultado] = useState(false);
  const [docPreview, setDocPreview] = useState<{
    endpoint: string;
    fileName: string;
    title: string;
  } | null>(null);

  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(
    async (silent = false) => {
      if (!isCIT) {
        setLoading(false);
        return;
      }

      if (!silent) {
        setLoading(true);
        setError("");
      } else {
        setRefreshing(true);
      }
      try {
        const [propuestasData, sectoresData, solicitudesData] =
          await Promise.all([
            getPropuestas(),
            getSectores(),
            getSolicitudes().catch(() => [] as Solicitud[]),
          ]);
        setPropuestas(propuestasData);
        setSectores(sectoresData);
        setSolicitudesServicio(solicitudesData);
      } catch (err) {
        if (!silent) {
          setError(
            getApiError(err, "No se pudieron cargar las propuestas recibidas."),
          );
        }
      } finally {
        if (!silent) setLoading(false);
        setRefreshing(false);
      }
    },
    [isCIT],
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  // Auto-actualización silenciosa cada 15s y al volver a la pestaña (sin apretar F5)
  useEffect(() => {
    if (!isCIT) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadData(true);
      }
    }, 15000);
    const onFocus = () => void loadData(true);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [isCIT, loadData]);

  const propuestaSeleccionada = useMemo(
    () => propuestas.find((p) => p.id === seleccionadaId) ?? null,
    [propuestas, seleccionadaId],
  );

  // Sincronizar campos del formulario de aceptación al abrir una propuesta
  const abrirDetalle = (propuesta: Propuesta) => {
    setSeleccionadaId(propuesta.id);
    setDecision("");
    setJustificacion(propuesta.citJustificacion ?? "");
    setServicioNombre(propuesta.titulo);
    setServicioDescripcion(propuesta.problematica.slice(0, 350));
    setServicioPrecio("0");
    setError("");
    setFeedback("");
  };

  const propuestasFiltradas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtradas = propuestas.filter((prop) => {
      const codigoEstado = normalizarCodigoEstado(prop.Estado?.codigo);
      const coincideEstado = !estadoFilter || codigoEstado === estadoFilter;
      const coincideSector =
        !sectorFilter || prop.Sector?.codigo === sectorFilter;

      const organismo = obtenerNombreOrganismo(prop).toLowerCase();
      const coincideTexto =
        !q ||
        prop.titulo.toLowerCase().includes(q) ||
        organismo.includes(q) ||
        prop.problematica.toLowerCase().includes(q) ||
        (prop.Sector?.nombre.toLowerCase().includes(q) ?? false);

      return coincideEstado && coincideSector && coincideTexto;
    });

    return [...filtradas].sort((a, b) => {
      if (orden === "titulo") {
        return a.titulo.localeCompare(b.titulo, "es");
      }
      const fechaA = new Date(a.createdAt).getTime();
      const fechaB = new Date(b.createdAt).getTime();
      return orden === "antiguas" ? fechaA - fechaB : fechaB - fechaA;
    });
  }, [propuestas, searchQuery, estadoFilter, sectorFilter, orden]);

  const handleTomarParaRevision = async (propuesta: Propuesta) => {
    setError("");
    setFeedback("");
    setTomandoRevision(true);
    try {
      const res = await tomarPropuestaEnRevision(propuesta.id);
      if (res.data) {
        setPropuestas((prev) =>
          prev.map((item) => (item.id === propuesta.id ? res.data! : item)),
        );
      } else {
        await loadData();
      }
      setFeedback(
        res.msg ||
          `La propuesta "${propuesta.titulo}" pasó al estado En revisión.`,
      );
    } catch (err) {
      setError(
        getApiError(err, "No se pudo tomar la propuesta para revisión."),
      );
    } finally {
      setTomandoRevision(false);
    }
  };

  const handleConfirmarDecision = async (
    e: React.FormEvent<HTMLFormElement>,
  ) => {
    e.preventDefault();
    if (!propuestaSeleccionada) return;

    setError("");
    setFeedback("");

    if (!decision) {
      setError("Seleccioná si aceptás o rechazás la propuesta.");
      return;
    }

    const justificacionLimpia = justificacion.trim();
    if (justificacionLimpia.length < MINIMO_JUSTIFICACION) {
      setError(
        `La justificación técnica debe tener al menos ${MINIMO_JUSTIFICACION} caracteres.`,
      );
      return;
    }

    if (decision === "ACEPTADA" && publicarServicio) {
      if (!servicioNombre.trim() || !servicioDescripcion.trim()) {
        setError(
          "Completá el nombre y la descripción del servicio antes de publicarlo en el catálogo.",
        );
        return;
      }
      const precioNum = Number(servicioPrecio);
      if (!Number.isFinite(precioNum) || precioNum < 0) {
        setError("El arancel del servicio debe ser mayor o igual a 0.");
        return;
      }
    }

    setProcesandoDictamen(true);
    try {
      const res = await dictaminarPropuesta(
        propuestaSeleccionada.id,
        decision,
        justificacionLimpia,
        decision === "ACEPTADA"
          ? publicarServicio
            ? {
                publicar_servicio: true,
                servicio_nombre: servicioNombre.trim(),
                servicio_description: servicioDescripcion.trim(),
                servicio_precio: Number(servicioPrecio),
              }
            : {
                publicar_servicio: false,
              }
          : undefined,
      );

      if (res.data) {
        setPropuestas((prev) =>
          prev.map((item) =>
            item.id === propuestaSeleccionada.id ? res.data! : item,
          ),
        );
      } else {
        await loadData();
      }

      setDecision("");
      setFeedback(
        decision === "ACEPTADA"
          ? publicarServicio
            ? "Propuesta aceptada e incorporada exitosamente al catálogo de Servicios."
            : "Propuesta aceptada con dictamen técnico registrado."
          : "Propuesta rechazada con dictamen registrado.",
      );
    } catch (err) {
      setError(getApiError(err, "No se pudo registrar la decisión de revisión."));
    } finally {
      setProcesandoDictamen(false);
    }
  };

  const handleDeletePropuesta = async (propuesta: Propuesta) => {
    if (
      !window.confirm(
        `¿Estás seguro de que deseás eliminar permanentemente la propuesta "${propuesta.titulo}"? Esta acción no se puede deshacer.`,
      )
    ) {
      return;
    }

    setError("");
    setFeedback("");
    setDeletingId(propuesta.id);
    try {
      await deletePropuesta(propuesta.id);
      setPropuestas((prev) => prev.filter((p) => p.id !== propuesta.id));
      if (seleccionadaId === propuesta.id) {
        setSeleccionadaId(null);
      }
      setFeedback(
        `La propuesta "${propuesta.titulo}" fue eliminada exitosamente.`,
      );
    } catch (err) {
      setError(getApiError(err, "No se pudo eliminar la propuesta."));
    } finally {
      setDeletingId(null);
    }
  };

  const handleCambiarEstadoSolicitud = async (
    solicitud: Solicitud,
    nuevoEstado: string,
  ) => {
    setError("");
    setFeedback("");
    setUpdatingSolicitudId(solicitud.id);
    try {
      const actualizada = await updateSolicitudEstado(
        solicitud.id,
        nuevoEstado,
      );
      setSolicitudesServicio((prev) =>
        prev.map((item) => (item.id === solicitud.id ? actualizada : item)),
      );
      setFeedback(
        `Estado de la solicitud #${solicitud.id} actualizado a ${
          actualizada.Estado?.nombre || nuevoEstado
        }.`,
      );
    } catch (err) {
      setError(
        getApiError(err, "No se pudo actualizar el estado de la solicitud."),
      );
    } finally {
      setUpdatingSolicitudId(null);
    }
  };

  const abrirModalResultado = (solicitud: Solicitud) => {
    setError("");
    setFeedback("");
    const dictamenInicial: DictamenResultadoSolicitud =
      solicitud.resultado_dictamen || "INFORME_EMITIDO";
    setDictamenResultado(dictamenInicial);
    setFinalizarAlEmitir(dictamenInicial !== "MUESTRA_NO_APTA");
    setArchivoResultado(null);
    setObservacionesResultado(
      solicitud.resultado_observaciones || solicitud.observaciones_cit || "",
    );
    setSolicitudResultadoModal(solicitud);
  };

  const handleArchivoResultadoChange = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    setError("");
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setArchivoResultado(null);
      return;
    }

    const lower = file.name.toLowerCase();
    const extOk = EXTENSIONES_RESULTADO.some((ext) => lower.endsWith(ext));
    if (!extOk) {
      setError(
        "Formato no válido. Solo se permiten informes en PDF o imágenes PNG/JPG.",
      );
      e.target.value = "";
      setArchivoResultado(null);
      return;
    }

    if (file.size <= 0 || file.size > MAX_RESULTADO_BYTES) {
      setError("El archivo de resultado no puede superar los 5 MB.");
      e.target.value = "";
      setArchivoResultado(null);
      return;
    }

    setArchivoResultado(file);
  };

  const handleSubirResultado = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!solicitudResultadoModal) return;

    const obsLimpias = observacionesResultado.trim();
    const tieneArchivo = Boolean(
      archivoResultado || solicitudResultadoModal.resultado_archivo_url,
    );

    if (!tieneArchivo && obsLimpias.length < 5) {
      setError(
        "Ingresá una conclusión u observación técnica (mínimo 5 caracteres) o adjuntá un archivo PDF/imagen.",
      );
      return;
    }

    setError("");
    setFeedback("");
    setSubiendoResultado(true);
    try {
      const res = await subirResultadoSolicitud(solicitudResultadoModal.id, {
        archivo: archivoResultado,
        dictamen: dictamenResultado,
        observaciones: obsLimpias,
        finalizar: finalizarAlEmitir,
      });

      setSolicitudesServicio((prev) =>
        prev.map((item) =>
          item.id === solicitudResultadoModal.id ? res.data : item,
        ),
      );
      setSolicitudResultadoModal(null);
      setArchivoResultado(null);
      setObservacionesResultado("");
      setFeedback(
        res.msg ||
          "Resultado técnico emitido y notificado digitalmente al productor.",
      );
    } catch (err) {
      setError(
        getApiError(err, "No se pudo emitir el resultado de la solicitud."),
      );
    } finally {
      setSubiendoResultado(false);
    }
  };

  const handleEliminarSolicitudCIT = async (solicitud: Solicitud) => {
    const nombre =
      solicitud.Servicio?.servicio_nombre || `Solicitud #${solicitud.id}`;
    if (
      !window.confirm(
        `¿Estás seguro de que deseás eliminar la solicitud "${nombre}"?`,
      )
    ) {
      return;
    }

    setError("");
    setFeedback("");
    setDeletingSolicitudId(solicitud.id);
    try {
      await deleteSolicitud(solicitud.id);
      setSolicitudesServicio((prev) =>
        prev.filter((item) => item.id !== solicitud.id),
      );
      setFeedback(`La solicitud "${nombre}" fue eliminada.`);
    } catch (err) {
      setError(getApiError(err, "No se pudo eliminar la solicitud."));
    } finally {
      setDeletingSolicitudId(null);
    }
  };

  if (!isCIT) {
    return (
      <Alert variant="error" title="Acceso restringido">
        Este apartado interno está disponible únicamente para administradores y
        personal del CIT.
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Solicitudes y Revisión de Propuestas"
        subtitle="Bandeja interna de administración y personal CIT para evaluar, aceptar o rechazar propuestas presentadas por organismos."
        count={!loading ? propuestas.length + solicitudesServicio.length : undefined}
        actions={
          <Button
            type="button"
            size="sm"
            variant="secondary"
            loading={refreshing}
            onClick={() => void loadData(true)}
          >
            ↻ Actualizar
          </Button>
        }
      />

      {error && (
        <Alert variant="error" onDismiss={() => setError("")}>
          {error}
        </Alert>
      )}

      {feedback && (
        <Alert variant="success" onDismiss={() => setFeedback("")}>
          {feedback}
        </Alert>
      )}

      {/* Pestañas de bandeja CIT: Propuestas de Organizaciones vs. Solicitudes de Servicios */}
      <div
        role="tablist"
        aria-label="Secciones de bandeja CIT"
        className="flex flex-wrap gap-2 border-b border-gh-elevated pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tabActiva === "propuestas"}
          onClick={() => setTabActiva("propuestas")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            tabActiva === "propuestas"
              ? "bg-cit-accent text-white"
              : "border border-gh-border bg-gh-surface text-gh-muted hover:text-white"
          }`}
        >
          Propuestas de Organizaciones ({propuestas.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tabActiva === "servicios"}
          onClick={() => setTabActiva("servicios")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            tabActiva === "servicios"
              ? "bg-cit-accent text-white"
              : "border border-gh-border bg-gh-surface text-gh-muted hover:text-white"
          }`}
        >
          Solicitudes de Servicios y Resultados ({solicitudesServicio.length})
        </button>
      </div>

      {tabActiva === "propuestas" ? (
        <>
      {/* Barra de búsqueda, filtros por estado/área y ordenamiento */}
      <SearchFilterBar
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Buscar por organismo, nombre de propuesta o área…"
      >
        <select
          aria-label="Filtrar por estado"
          value={estadoFilter}
          onChange={(e) => setEstadoFilter(e.target.value)}
          className="input-base sm:w-48"
        >
          <option value="">Todos los estados</option>
          <option value="PENDIENTE">Pendiente</option>
          <option value="EN_REVISION">En revisión</option>
          <option value="ACEPTADA">Aceptada</option>
          <option value="RECHAZADO">Rechazada</option>
        </select>

        <select
          aria-label="Filtrar por área"
          value={sectorFilter}
          onChange={(e) => setSectorFilter(e.target.value)}
          className="input-base sm:w-48"
        >
          <option value="">Todas las áreas</option>
          {sectores.map((sec) => (
            <option key={sec.id} value={sec.codigo}>
              {sec.nombre}
            </option>
          ))}
        </select>

        <select
          aria-label="Ordenar propuestas"
          value={orden}
          onChange={(e) => setOrden(e.target.value as OrdenListado)}
          className="input-base sm:w-48"
        >
          <option value="recientes">Más recientes</option>
          <option value="antiguas">Más antiguas</option>
          <option value="titulo">Nombre (A-Z)</option>
        </select>
      </SearchFilterBar>

      {loading ? (
        <Card>
          <Skeleton lines={5} />
        </Card>
      ) : propuestasFiltradas.length === 0 ? (
        <EmptyState
          title={
            propuestas.length === 0
              ? "No hay propuestas registradas en la bandeja"
              : "No se encontraron propuestas con esos criterios"
          }
          description="Las propuestas presentadas por organismos aparecerán listadas aquí para su revisión técnica."
        />
      ) : (
        <div className="grid gap-4">
          {propuestasFiltradas.map((propuesta) => {
            const codigoNorm = normalizarCodigoEstado(propuesta.Estado?.codigo);

            return (
              <Card key={propuesta.id} className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="info">
                        {propuesta.Sector?.nombre || "Sin área"}
                      </Badge>
                      <Badge variant={badgeVariantPorEstado(codigoNorm)}>
                        {etiquetaEstadoRevision(propuesta)}
                      </Badge>
                      <span className="text-xs font-medium text-gh-text">
                        {obtenerNombreOrganismo(propuesta)}
                      </span>
                      <span className="text-xs text-gh-muted">
                        · Propuesta #{propuesta.id} ·{" "}
                        {formatearFecha(propuesta.createdAt)}
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-gh-text">
                      {propuesta.titulo}
                    </h3>

                    <p className="line-clamp-2 text-sm text-gh-muted">
                      {propuesta.problematica}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => abrirDetalle(propuesta)}
                    >
                      Revisar detalle
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      loading={deletingId === propuesta.id}
                      onClick={() => void handleDeletePropuesta(propuesta)}
                      aria-label={`Eliminar propuesta ${propuesta.titulo}`}
                    >
                      Eliminar
                    </Button>
                  </div>
                </div>

                <StatusTimeline
                  ariaLabel={`Línea de seguimiento de ${propuesta.titulo}`}
                  steps={buildPropuestaTimelineSteps(propuesta)}
                />
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal amplio de Detalle y Revisión de Propuesta */}
      <Modal
        open={Boolean(propuestaSeleccionada)}
        onClose={() => setSeleccionadaId(null)}
        maxWidthClass="max-w-3xl"
        title={
          propuestaSeleccionada
            ? `Detalle de Propuesta #${propuestaSeleccionada.id} — ${etiquetaEstadoRevision(propuestaSeleccionada)}`
            : "Detalle de Propuesta"
        }
      >
        {propuestaSeleccionada && (
          <div className="space-y-5 text-sm">
            {/* Datos de la Propuesta y del Organismo */}
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-white">
                  {propuestaSeleccionada.titulo}
                </h2>
                <p className="mt-0.5 text-xs text-gh-muted">
                  Presentada el{" "}
                  {formatearFecha(propuestaSeleccionada.createdAt, "long")}
                </p>
              </div>
              <Badge
                variant={badgeVariantPorEstado(
                  normalizarCodigoEstado(propuestaSeleccionada.Estado?.codigo),
                )}
              >
                {etiquetaEstadoRevision(propuestaSeleccionada)}
              </Badge>
            </div>

            <StatusTimeline
              ariaLabel={`Seguimiento detallado de ${propuestaSeleccionada.titulo}`}
              steps={buildPropuestaTimelineSteps(propuestaSeleccionada)}
            />

            <div className="grid gap-4 rounded-lg border border-gh-border bg-gh-canvas p-4 sm:grid-cols-2">
              <div>
                <p className="text-xs text-gh-muted">
                  Solicitante / Organismo
                </p>
                <p className="mt-0.5 font-semibold text-white">
                  {obtenerNombreOrganismo(propuestaSeleccionada)}
                </p>
              </div>

              <div>
                <p className="text-xs text-gh-muted">Área orientada</p>
                <p className="mt-0.5 font-semibold text-status-info">
                  {propuestaSeleccionada.Sector?.nombre || "General"}
                </p>
              </div>

              <div>
                <p className="text-xs text-gh-muted">Correo electrónico</p>
                <p className="mt-0.5 break-all text-gh-text">
                  {obtenerEmailOrganismo(propuestaSeleccionada)}
                </p>
              </div>

              <div>
                <p className="text-xs text-gh-muted">Teléfono de contacto</p>
                <p className="mt-0.5 text-gh-text">
                  {propuestaSeleccionada.telefono_contacto || "No especificado"}
                </p>
              </div>
            </div>

                  {/* Descripción de utilidad y funciones */}
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-cit-accent-emphasis">
                      Descripción de su utilidad y funciones
                    </h3>
                    <p className="mt-1.5 whitespace-pre-line rounded-md border border-gh-border bg-gh-canvas/60 p-3 text-gh-text">
                      {propuestaSeleccionada.problematica}
                    </p>
                  </div>

                  {/* Bienes o recursos que propone */}
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-cit-accent-emphasis">
                      Bienes o recursos que propone
                    </h3>
                    <p className="mt-1.5 whitespace-pre-line rounded-md border border-gh-border bg-gh-canvas/60 p-3 text-gh-muted">
                      {propuestaSeleccionada.bienes_recursos ||
                        "Sin bienes o recursos adicionales especificados en la presentación."}
                    </p>
                  </div>

                  {/* Archivos adjuntos y documentación */}
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-cit-accent-emphasis">
                      Archivos adjuntos y documentación
                    </h3>
                    {propuestaSeleccionada.documento_url ? (
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-gh-border bg-gh-canvas p-3">
                        <span className="truncate text-xs font-medium text-white">
                          📄{" "}
                          {propuestaSeleccionada.documento_nombre ||
                            "Documentación técnica adjunta"}
                        </span>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            onClick={() =>
                              setDocPreview({
                                endpoint: `/propuestas/${propuestaSeleccionada.id}/documento`,
                                fileName:
                                  propuestaSeleccionada.documento_nombre ||
                                  `propuesta-${propuestaSeleccionada.id}.pdf`,
                                title:
                                  propuestaSeleccionada.documento_nombre ||
                                  "Documentación técnica adjunta",
                              })
                            }
                          >
                            Visualizar / Descargar
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-gh-muted">
                        No se adjuntaron documentos en esta propuesta.
                      </p>
                    )}
                  </div>

                  {/* Registro de auditoría y trazabilidad con el servicio generado */}
                  {(propuestaSeleccionada.Revisor ||
                    propuestaSeleccionada.citFechaRevision ||
                    propuestaSeleccionada.citJustificacion ||
                    propuestaSeleccionada.servicio_generado_id) && (
                    <div className="space-y-2 rounded-lg border border-cit-forest-border/50 bg-cit-forest/40 p-3.5 text-xs">
                      <p className="font-semibold text-cit-accent-emphasis">
                        Trazabilidad de Revisión CIT
                      </p>
                      {propuestaSeleccionada.Revisor && (
                        <p className="text-gh-text">
                          Revisor:{" "}
                          <strong>
                            {obtenerNombreVisible({
                              nombre:
                                propuestaSeleccionada.Revisor.Profile?.first_name,
                              apellido:
                                propuestaSeleccionada.Revisor.Profile?.last_name,
                              username: propuestaSeleccionada.Revisor.username,
                            })}
                          </strong>{" "}
                          (@{propuestaSeleccionada.Revisor.username})
                        </p>
                      )}
                      {propuestaSeleccionada.citFechaRevision && (
                        <p className="text-gh-muted">
                          Fecha de actualización:{" "}
                          {formatearFecha(
                            propuestaSeleccionada.citFechaRevision,
                            "long",
                          )}
                        </p>
                      )}
                      {propuestaSeleccionada.citJustificacion && (
                        <p className="text-gh-text">
                          Dictamen técnico:{" "}
                          <em>{propuestaSeleccionada.citJustificacion}</em>
                        </p>
                      )}
                      {propuestaSeleccionada.servicio_generado_id && (
                        <div className="pt-1">
                          <Link
                            to={`/servicios/${propuestaSeleccionada.servicio_generado_id}`}
                            className="inline-flex items-center gap-1 font-semibold text-cit-accent-emphasis underline hover:text-white"
                          >
                            Ver servicio incorporado en el catálogo (ID #
                            {propuestaSeleccionada.servicio_generado_id}) →
                          </Link>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Acciones de Revisión (si está PENDIENTE o EN_REVISION) */}
                  {["PENDIENTE", "EN_REVISION"].includes(
                    normalizarCodigoEstado(propuestaSeleccionada.Estado?.codigo),
                  ) && (
                    <div className="space-y-4 border-t border-gh-border pt-4">
                      {normalizarCodigoEstado(
                        propuestaSeleccionada.Estado?.codigo,
                      ) === "PENDIENTE" && (
                        <div className="flex items-center justify-between rounded-md border border-status-warning-emphasis/40 bg-status-warning-emphasis/10 p-3">
                          <span className="text-xs text-status-warning">
                            ¿Deseás asignarte esta propuesta e iniciar su análisis?
                          </span>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={tomandoRevision}
                            onClick={() =>
                              void handleTomarParaRevision(propuestaSeleccionada)
                            }
                          >
                            Tomar para revisión
                          </Button>
                        </div>
                      )}

                      <form
                        onSubmit={handleConfirmarDecision}
                        className="space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold uppercase tracking-wide text-white">
                            Emitir decisión sobre la propuesta
                          </p>
                          <Link
                            to="/mensajes"
                            className="inline-flex items-center gap-1 rounded-md border border-gh-border bg-gh-elevated px-2.5 py-1 text-xs font-medium text-gh-text transition-colors hover:border-cit-accent-emphasis hover:text-white"
                            title="Abrir el chat CITio para pedir aclaraciones al proponente"
                          >
                            <span aria-hidden="true">📩</span>
                            <span>Consultar por chat</span>
                          </Link>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <label
                            className={`flex cursor-pointer items-center justify-center gap-2 rounded-md border p-2 text-xs font-semibold transition-colors ${
                              decision === "ACEPTADA"
                                ? "border-cit-accent-emphasis bg-cit-accent/25 text-white"
                                : "border-gh-border bg-gh-canvas text-gh-muted"
                            }`}
                          >
                            <input
                              type="radio"
                              name="decision-propuesta"
                              value="ACEPTADA"
                              checked={decision === "ACEPTADA"}
                              onChange={() => setDecision("ACEPTADA")}
                            />
                            Aceptar propuesta
                          </label>

                          <label
                            className={`flex cursor-pointer items-center justify-center gap-2 rounded-md border p-2 text-xs font-semibold transition-colors ${
                              decision === "RECHAZADO"
                                ? "border-status-danger bg-status-danger-emphasis/25 text-white"
                                : "border-gh-border bg-gh-canvas text-gh-muted"
                            }`}
                          >
                            <input
                              type="radio"
                              name="decision-propuesta"
                              value="RECHAZADO"
                              checked={decision === "RECHAZADO"}
                              onChange={() => setDecision("RECHAZADO")}
                            />
                            Rechazar propuesta
                          </label>
                        </div>

                        {decision === "ACEPTADA" && (
                          <div className="space-y-3 rounded-md border border-gh-border bg-gh-canvas p-3">
                            <label className="flex items-center gap-2 text-xs font-semibold text-cit-accent-emphasis">
                              <input
                                type="checkbox"
                                checked={publicarServicio}
                                onChange={(e) =>
                                  setPublicarServicio(e.target.checked)
                                }
                                className="h-4 w-4 rounded border-gh-border accent-cit-accent"
                              />
                              <span>
                                Publicar también como nuevo servicio en el catálogo
                              </span>
                            </label>
                            {publicarServicio && (
                              <>
                                <div>
                                  <label
                                    htmlFor="srv-nombre"
                                    className="mb-1 block text-xs text-gh-muted"
                                  >
                                    Nombre del servicio *
                                  </label>
                                  <input
                                    id="srv-nombre"
                                    required
                                    maxLength={120}
                                    value={servicioNombre}
                                    onChange={(e) =>
                                      setServicioNombre(e.target.value)
                                    }
                                    className="input-base"
                                  />
                                </div>
                            <div>
                              <label
                                htmlFor="srv-precio"
                                className="mb-1 block text-xs text-gh-muted"
                              >
                                Arancel en ARS (0 para &ldquo;Consultar&rdquo;) *
                              </label>
                              <input
                                id="srv-precio"
                                type="number"
                                min="0"
                                step="0.01"
                                required
                                value={servicioPrecio}
                                onChange={(e) =>
                                  setServicioPrecio(e.target.value)
                                }
                                className="input-base"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor="srv-desc"
                                className="mb-1 block text-xs text-gh-muted"
                              >
                                Descripción del servicio *
                              </label>
                              <textarea
                                id="srv-desc"
                                rows={2}
                                required
                                maxLength={350}
                                value={servicioDescripcion}
                                onChange={(e) =>
                                  setServicioDescripcion(e.target.value)
                                }
                                className="input-base"
                              />
                            </div>
                              </>
                            )}
                          </div>
                        )}

                        <div>
                          <label
                            htmlFor="justificacion-revision"
                            className="mb-1 block text-xs text-gh-muted"
                          >
                            Justificación técnica (mínimo {MINIMO_JUSTIFICACION}{" "}
                            caracteres) *
                          </label>
                          <textarea
                            id="justificacion-revision"
                            rows={3}
                            required
                            minLength={MINIMO_JUSTIFICACION}
                            placeholder="Fundamentá técnicamente la aceptación o el rechazo de la propuesta…"
                            value={justificacion}
                            onChange={(e) => setJustificacion(e.target.value)}
                            className="input-base"
                          />
                        </div>

                        <Button
                          type="submit"
                          className="w-full"
                          loading={procesandoDictamen}
                        >
                          {procesandoDictamen
                            ? "Registrando decisión…"
                            : "Confirmar decisión"}
                        </Button>
                      </form>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 border-t border-gh-border pt-3">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setSeleccionadaId(null)}
                    >
                      Cerrar
                    </Button>
                    <Button
                      variant="danger"
                      loading={deletingId === propuestaSeleccionada.id}
                      onClick={() => void handleDeletePropuesta(propuestaSeleccionada)}
                    >
                      Eliminar propuesta
                    </Button>
                  </div>
                </div>
              )}
      </Modal>
        </>
      ) : (
        <section
          className="space-y-4"
          aria-label="Gestión de Solicitudes de Servicios y Entrega de Resultados"
        >
          {loading ? (
            <Card>
              <Skeleton lines={4} />
            </Card>
          ) : solicitudesServicio.length === 0 ? (
            <EmptyState
              title="No hay solicitudes de servicios registradas"
              description="Las contrataciones de ensayos, diagnósticos y servicios solicitadas por productores aparecerán aquí para su seguimiento y entrega de informes."
            />
          ) : (
            <div className="grid gap-4">
              {solicitudesServicio.map((sol) => {
                const codigoEstado = (
                  sol.Estado?.codigo ?? "PENDIENTE"
                ).toUpperCase();
                const nombreServicio =
                  sol.Servicio?.servicio_nombre ||
                  `Servicio #${sol.servicio_id}`;
                const nombreSolicitante = sol.Solicitante
                  ? obtenerNombreVisible({
                      nombre: sol.Solicitante.Profile?.first_name,
                      apellido: sol.Solicitante.Profile?.last_name,
                      username: sol.Solicitante.username,
                    })
                  : `Usuario #${sol.user_id}`;

                return (
                  <Card key={sol.id} className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="info">
                            {sol.Servicio?.Sector?.nombre || "General"}
                          </Badge>
                          <span className="text-xs font-medium text-gh-text">
                            Solicitante: {nombreSolicitante}
                            {sol.Solicitante?.email
                              ? ` (${sol.Solicitante.email})`
                              : ""}
                          </span>
                          <span className="text-xs text-gh-muted">
                            · Solicitud #{sol.id} ·{" "}
                            {formatearFecha(
                              sol.fecha_solicitud || sol.createdAt,
                            )}
                          </span>
                          {sol.Servicio?.servicio_precio !== undefined && (
                            <span className="text-xs font-medium text-cit-accent-emphasis">
                              · {formatearPrecio(sol.Servicio.servicio_precio)}
                            </span>
                          )}
                        </div>
                        <h3 className="text-lg font-bold text-gh-text">
                          {nombreServicio}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={badgeVariantPorEstado(codigoEstado)}>
                          {sol.Estado?.nombre ?? codigoEstado}
                        </Badge>

                        <Link
                          to="/mensajes"
                          className="inline-flex items-center gap-1 rounded-md border border-gh-border bg-gh-elevated px-2.5 py-1 text-xs font-medium text-gh-text transition-colors hover:border-cit-accent-emphasis hover:text-white"
                          title="Abrir el chat de la plataforma para coordinar muestras o insumos"
                        >
                          <span aria-hidden="true">📩</span>
                          <span>Chat CITio</span>
                        </Link>

                        <select
                          aria-label={`Cambiar estado de solicitud #${sol.id}`}
                          value={codigoEstado}
                          disabled={updatingSolicitudId === sol.id}
                          onChange={(e) =>
                            void handleCambiarEstadoSolicitud(
                              sol,
                              e.target.value,
                            )
                          }
                          className="input-base py-1 text-xs"
                        >
                          <option value="PENDIENTE">Pendiente</option>
                          <option value="EN_REVISION">En revisión / Muestras</option>
                          <option value="ACEPTADA">En laboratorio</option>
                          <option value="FINALIZADA">Finalizada</option>
                          <option value="RECHAZADO">Rechazada</option>
                        </select>

                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          onClick={() => abrirModalResultado(sol)}
                        >
                          {sol.fecha_entrega_resultado || sol.resultado_archivo_url
                            ? "Actualizar resultado"
                            : "Emitir resultado"}
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          loading={deletingSolicitudId === sol.id}
                          onClick={() => void handleEliminarSolicitudCIT(sol)}
                          aria-label={`Eliminar solicitud ${nombreServicio}`}
                        >
                          Eliminar
                        </Button>
                      </div>
                    </div>

                    <StatusTimeline
                      ariaLabel={`Progreso de solicitud #${sol.id}`}
                      steps={buildSolicitudTimelineSteps(sol)}
                    />

                    {(sol.fecha_entrega_resultado ||
                      sol.resultado_archivo_url ||
                      sol.resultado_dictamen) && (() => {
                      const metaDictamen = obtenerMetaDictamen(
                        sol.resultado_dictamen,
                      );
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cit-accent/50 bg-cit-forest/35 p-3 text-xs">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={metaDictamen.badgeVariant}>
                                {metaDictamen.etiqueta}
                              </Badge>
                              {sol.resultado_archivo_url && (
                                <span className="font-semibold text-cit-accent-emphasis">
                                  📄 {sol.resultado_nombre || "Resultado.pdf"}
                                </span>
                              )}
                            </div>
                            {(sol.resultado_observaciones ||
                              sol.observaciones_cit) && (
                              <p className="text-gh-muted">
                                {sol.resultado_observaciones ||
                                  sol.observaciones_cit}
                              </p>
                            )}
                          </div>
                          {sol.resultado_archivo_url && (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setDocPreview({
                                  endpoint: `/solicitudes/${sol.id}/resultado`,
                                  fileName:
                                    sol.resultado_nombre ||
                                    `Informe-Solicitud-${sol.id}.pdf`,
                                  title: `Informe técnico — Solicitud #${sol.id}`,
                                })
                              }
                            >
                              Ver informe adjunto ↗
                            </Button>
                          )}
                        </div>
                      );
                    })()}
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Modal para emitir o actualizar el Resultado Técnico */}
      <Modal
        open={Boolean(solicitudResultadoModal)}
        onClose={() => setSolicitudResultadoModal(null)}
        title={
          solicitudResultadoModal
            ? `Emitir Resultado Técnico — Solicitud #${solicitudResultadoModal.id}`
            : "Emitir Resultado Técnico"
        }
      >
        {solicitudResultadoModal && (
          <form onSubmit={handleSubirResultado} className="space-y-4">
            <div className="rounded-lg border border-gh-elevated bg-gh-canvas p-3 text-xs">
              <p className="font-semibold text-gh-text">
                {solicitudResultadoModal.Servicio?.servicio_nombre ||
                  `Servicio #${solicitudResultadoModal.servicio_id}`}
              </p>
              <p className="mt-0.5 text-gh-muted">
                Registrá el dictamen y las conclusiones técnicas del laboratorio. El archivo PDF es opcional (útil para protocolos firmados o planillas SENASA).
              </p>
            </div>

            <div>
              <label
                htmlFor="select-dictamen-resultado"
                className="mb-1.5 block text-xs font-medium text-gh-text"
              >
                Tipo de resultado / Dictamen técnico *
              </label>
              <select
                id="select-dictamen-resultado"
                value={dictamenResultado}
                onChange={(e) => {
                  const val = e.target.value as DictamenResultadoSolicitud;
                  setDictamenResultado(val);
                  if (val === "MUESTRA_NO_APTA") {
                    setFinalizarAlEmitir(false);
                  } else {
                    setFinalizarAlEmitir(true);
                  }
                }}
                className="input-base"
              >
                {DICTAMENES_RESULTADO.map((d) => (
                  <option key={d.codigo} value={d.codigo}>
                    {d.etiqueta}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-gh-muted">
                {obtenerMetaDictamen(dictamenResultado).descripcion}
              </p>
            </div>

            <div>
              <label
                htmlFor="input-observaciones-resultado"
                className="mb-1.5 block text-xs font-medium text-gh-text"
              >
                Conclusión, estatus sanitario y recomendaciones técnicas *
              </label>
              <textarea
                id="input-observaciones-resultado"
                rows={4}
                placeholder="Ej.: Se analizaron 25 muestras de suero bovino para Brucelosis: 23 negativas y 2 positivas. Se recomienda aislar reactores y repetir muestreo en 30 días."
                value={observacionesResultado}
                onChange={(e) => setObservacionesResultado(e.target.value)}
                className="input-base"
              />
            </div>

            <div>
              <label
                htmlFor="input-archivo-resultado"
                className="mb-1.5 block text-xs font-medium text-gh-text"
              >
                Adjuntar informe o certificado oficial (PDF, PNG, JPG o WEBP — opcional, máx. 10 MB)
              </label>
              <input
                id="input-archivo-resultado"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                onChange={handleArchivoResultadoChange}
                className="block w-full text-xs text-gh-muted file:mr-4 file:rounded-md file:border-0 file:bg-gh-elevated file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-gh-text hover:file:bg-gh-border"
              />
              {archivoResultado ? (
                <p className="mt-1 text-xs text-cit-accent-emphasis">
                  Archivo seleccionado: {archivoResultado.name}
                </p>
              ) : solicitudResultadoModal.resultado_archivo_url ? (
                <p className="mt-1 text-xs text-gh-muted">
                  Informe adjunto actual: {solicitudResultadoModal.resultado_nombre} (podés dejarlo vacío para conservarlo).
                </p>
              ) : null}
            </div>

            <label className="flex items-center gap-2 text-xs text-gh-text">
              <input
                type="checkbox"
                checked={finalizarAlEmitir}
                onChange={(e) => setFinalizarAlEmitir(e.target.checked)}
                className="h-4 w-4 rounded border-gh-border accent-cit-accent"
              />
              <span>
                Marcar la solicitud como <strong>Finalizada</strong> al emitir este resultado
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setSolicitudResultadoModal(null)}
              >
                Cancelar
              </Button>
              <Button type="submit" loading={subiendoResultado}>
                Emitir y notificar resultado
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <DocumentPreviewModal
        open={Boolean(docPreview)}
        onClose={() => setDocPreview(null)}
        title={docPreview?.title || "Vista previa de documento"}
        endpoint={docPreview?.endpoint ?? null}
        fileName={docPreview?.fileName ?? null}
      />
    </div>
  );
}
