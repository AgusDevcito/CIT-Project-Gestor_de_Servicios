import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  SearchFilterBar,
  Skeleton,
  StatusTimeline,
  type TimelineStep,
} from "../components/ui";
import { LinkButton } from "../components/ui/LinkButton";
import { useAuth } from "../context/useAuth";
import { getApiError } from "../domain/errors";
import type {
  EstadoInscripcionCapacitacion,
  InscripcionCapacitacion,
  Publicacion,
  Sector,
} from "../domain/entidades";
import { obtenerMetaCategoriaPublicacion } from "../domain/publicaciones";
import { esPersonalCIT } from "../domain/roles";
import {
  formatearFecha,
  obtenerNombreVisible,
  recortarTexto,
} from "../lib/formatters";
import {
  getSectores,
  SECTORES_OFICIALES_CIT,
} from "../services/catalogosService";
import {
  cancelInscripcionCapacitacion,
  enrollInCapacitacion,
  getInscriptosCapacitacion,
  getMisCapacitaciones,
  updateEstadoInscripcionCapacitacion,
} from "../services/profileService";
import {
  addArchivo,
  createPublicacion,
  getPublicaciones,
} from "../services/publicacionesService";
import { uploadImagen, validateImageFile } from "../services/mediaService";

const TIPOS_FORMATIVOS = new Set(["capacitacion", "jornada", "inscripcion"]);

const ESTADOS_CURSADA: readonly {
  codigo: EstadoInscripcionCapacitacion;
  etiqueta: string;
}[] = [
  { codigo: "PENDIENTE", etiqueta: "Pendiente de aprobación" },
  { codigo: "INSCRIPTO", etiqueta: "Inscripto" },
  { codigo: "EN_CURSO", etiqueta: "En curso" },
  { codigo: "FINALIZADO", etiqueta: "Finalizado" },
  { codigo: "RECHAZADO", etiqueta: "Rechazado" },
];

const badgeVariantInscripcion = (
  estado: EstadoInscripcionCapacitacion,
): "warning" | "success" | "danger" | "info" => {
  if (estado === "PENDIENTE") return "warning";
  if (estado === "RECHAZADO") return "danger";
  if (estado === "EN_CURSO") return "info";
  return "success";
};

export function buildCapacitacionTimelineSteps(
  inscripcion: InscripcionCapacitacion,
): TimelineStep[] {
  const estado = (inscripcion.estado ?? "PENDIENTE").toUpperCase();
  const fechaInscripcion = formatearFecha(inscripcion.createdAt);

  if (estado === "PENDIENTE") {
    return [
      {
        id: "pendiente",
        label: "1. Solicitud enviada",
        date: fechaInscripcion,
        description:
          "Tu solicitud de inscripción está pendiente de aprobación por el equipo del CIT.",
        status: "current",
      },
      {
        id: "inscripto",
        label: "2. Cupo confirmado",
        description: "Aprobación del CIT para confirmar tu lugar.",
        status: "upcoming",
      },
      {
        id: "finalizado",
        label: "3. Cursada y acreditación",
        description: "Participación y cierre de la actividad.",
        status: "upcoming",
      },
    ];
  }

  if (estado === "RECHAZADO") {
    return [
      {
        id: "solicitud",
        label: "1. Solicitud enviada",
        date: fechaInscripcion,
        description: "Solicitud registrada en la plataforma.",
        status: "completed",
      },
      {
        id: "rechazado",
        label: "2. Solicitud rechazada",
        description:
          inscripcion.observaciones ||
          "No se pudo confirmar tu cupo en esta oportunidad. Podés volver a solicitar inscripción.",
        status: "rejected",
      },
    ];
  }

  if (estado === "FINALIZADO") {
    return [
      {
        id: "inscripto",
        label: "1. Inscripto",
        date: fechaInscripcion,
        description: "Cupo confirmado en la capacitación.",
        status: "completed",
      },
      {
        id: "cursando",
        label: "2. En curso",
        description: "Participación y asistencia validadas.",
        status: "completed",
      },
      {
        id: "finalizado",
        label: "3. Finalizado",
        description:
          inscripcion.observaciones || "Actividad formativa completada.",
        status: "completed",
      },
    ];
  }

  if (estado === "EN_CURSO") {
    return [
      {
        id: "inscripto",
        label: "1. Inscripto",
        date: fechaInscripcion,
        description: "Inscripción registrada.",
        status: "completed",
      },
      {
        id: "cursando",
        label: "2. En curso",
        description:
          inscripcion.observaciones ||
          "Cursada o jornada actualmente en desarrollo.",
        status: "current",
      },
      {
        id: "finalizado",
        label: "3. Finalizado",
        description: "Acreditación al concluir la actividad.",
        status: "upcoming",
      },
    ];
  }

  return [
    {
      id: "inscripto",
      label: "1. Inscripto",
      date: fechaInscripcion,
      description: "Tu lugar quedó reservado en la actividad.",
      status: "current",
    },
    {
      id: "cursando",
      label: "2. En curso",
      description: "Inicio de clases o jornada técnica.",
      status: "upcoming",
    },
    {
      id: "finalizado",
      label: "3. Finalizado",
      description: "Cierre y registro de participación.",
      status: "upcoming",
    },
  ];
}

export default function Capacitaciones() {
  const { user } = useAuth();
  const isCIT = esPersonalCIT(user?.rol);

  const [capacitaciones, setCapacitaciones] = useState<Publicacion[]>([]);
  const [misInscripciones, setMisInscripciones] = useState<
    InscripcionCapacitacion[]
  >([]);
  const [sectores, setSectores] = useState<Sector[]>(SECTORES_OFICIALES_CIT);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // Filtros
  const [busqueda, setBusqueda] = useState("");
  const [sectorFiltro, setSectorFiltro] = useState("");
  const [tipoFiltro, setTipoFiltro] = useState("");

  // Modal de solicitud de inscripción (datos personales requeridos)
  const [capacitacionAInscribir, setCapacitacionAInscribir] =
    useState<Publicacion | null>(null);
  const [formInscripcion, setFormInscripcion] = useState({
    nombre_completo: "",
    edad: "",
    correo: "",
    dni: "",
  });
  const [formInscripcionError, setFormInscripcionError] = useState("");
  const [enrollingId, setEnrollingId] = useState<number | null>(null);

  // Modal de creación de nueva capacitación (solo CIT/Admin)
  const [modalNuevaCapAbierto, setModalNuevaCapAbierto] = useState(false);
  const [nuevaCapForm, setNuevaCapForm] = useState({
    titulo: "",
    tipo_contenido: "capacitacion" as "capacitacion" | "jornada" | "inscripcion",
    sector_id: "",
    contenido: "",
    portada_url: "",
  });
  const [nuevaCapFile, setNuevaCapFile] = useState<File | null>(null);
  const [nuevaCapPreview, setNuevaCapPreview] = useState<string | null>(null);
  const [savingNuevaCap, setSavingNuevaCap] = useState(false);
  const [errorNuevaCap, setErrorNuevaCap] = useState("");

  // Modal de gestión de inscriptos (solo CIT/Admin)
  const [capacitacionActivaCIT, setCapacitacionActivaCIT] =
    useState<Publicacion | null>(null);
  const [inscriptosCIT, setInscriptosCIT] = useState<InscripcionCapacitacion[]>(
    [],
  );
  const [loadingInscriptos, setLoadingInscriptos] = useState(false);
  const [updatingInscripcionId, setUpdatingInscripcionId] = useState<
    number | null
  >(null);
  const [removingInscripcionId, setRemovingInscripcionId] = useState<
    number | null
  >(null);

  const exportarInscriptosCSV = () => {
    if (!capacitacionActivaCIT || inscriptosCIT.length === 0) return;
    const escapar = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const encabezado = [
      "Nombre completo",
      "DNI",
      "Edad",
      "Correo electrónico",
      "Usuario",
      "Teléfono",
      "Localidad",
      "Estado",
      "Observaciones",
      "Fecha de solicitud",
    ];
    const filas = inscriptosCIT.map((item) => {
      const nombre =
        item.nombre_completo ||
        (item.Participante
          ? obtenerNombreVisible({
              nombre: item.Participante.Profile?.first_name,
              apellido: item.Participante.Profile?.last_name,
              username: item.Participante.username,
            })
          : `Usuario #${item.user_id}`);
      return [
        nombre,
        item.dni ?? "",
        item.edad != null ? String(item.edad) : "",
        item.correo || item.Participante?.email || "",
        item.Participante?.username ?? "",
        item.Participante?.Profile?.telefono_whatsapp ?? "",
        item.Participante?.Profile?.localidad ?? "",
        item.estado,
        item.observaciones ?? "",
        formatearFecha(item.createdAt),
      ]
        .map(escapar)
        .join(",");
    });
    const csv = "\uFEFF" + [encabezado.map(escapar).join(","), ...filas].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const slug = capacitacionActivaCIT.titulo
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40);
    a.download = `inscriptos-${slug || capacitacionActivaCIT.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleEliminarInscripcion = async (inscripcion: InscripcionCapacitacion) => {
    if (!window.confirm("¿Seguro que deseás dar de baja esta inscripción?")) {
      return;
    }
    setRemovingInscripcionId(inscripcion.id);
    setError("");
    try {
      await cancelInscripcionCapacitacion(inscripcion.id);
      setInscriptosCIT((prev) => prev.filter((item) => item.id !== inscripcion.id));
      setMisInscripciones((prev) => prev.filter((item) => item.id !== inscripcion.id));
      setFeedback("Inscripción dada de baja correctamente.");
    } catch (err) {
      setError(getApiError(err, "No se pudo dar de baja la inscripción."));
    } finally {
      setRemovingInscripcionId(null);
    }
  };

  const cargarDatos = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError("");
    }

    const sectoresPromise = getSectores().catch(() => SECTORES_OFICIALES_CIT);
    const misInscripcionesPromise = user
      ? getMisCapacitaciones().catch(() => [] as InscripcionCapacitacion[])
      : Promise.resolve([] as InscripcionCapacitacion[]);

    try {
      const [publicacionesData, sectoresData, inscripcionesData] =
        await Promise.all([
          getPublicaciones(),
          sectoresPromise,
          misInscripcionesPromise,
        ]);

      const soloFormativas = publicacionesData.filter((pub) =>
        TIPOS_FORMATIVOS.has(pub.tipo_contenido),
      );
      setCapacitaciones(soloFormativas);
      setSectores(
        sectoresData.length > 0 ? sectoresData : SECTORES_OFICIALES_CIT,
      );
      setMisInscripciones(inscripcionesData);
    } catch (err) {
      if (!silent) {
        setError(
          getApiError(err, "No se pudieron cargar las capacitaciones del CIT."),
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void cargarDatos(false);
  }, [cargarDatos]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void cargarDatos(true);
      }
    }, 15000);
    const onFocus = () => void cargarDatos(true);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [cargarDatos]);

  const mapaInscripciones = useMemo(() => {
    const map = new Map<number, InscripcionCapacitacion>();
    for (const item of misInscripciones) {
      map.set(item.publicacion_id, item);
    }
    return map;
  }, [misInscripciones]);

  const capacitacionesFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return capacitaciones.filter((pub) => {
      if (tipoFiltro && pub.tipo_contenido !== tipoFiltro) return false;
      if (
        sectorFiltro &&
        String(pub.sector_id) !== sectorFiltro &&
        pub.Sector?.codigo !== sectorFiltro
      ) {
        return false;
      }
      if (!q) return true;
      return (
        pub.titulo.toLowerCase().includes(q) ||
        pub.contenido.toLowerCase().includes(q) ||
        (pub.Sector?.nombre ?? "").toLowerCase().includes(q)
      );
    });
  }, [capacitaciones, busqueda, sectorFiltro, tipoFiltro]);

  const abrirModalInscripcion = (
    pub: Publicacion,
    inscripcionPrevia?: InscripcionCapacitacion,
  ) => {
    if (!user) return;
    const nombrePrecargado =
      inscripcionPrevia?.nombre_completo ||
      [user.nombre, user.apellido].filter(Boolean).join(" ").trim() ||
      obtenerNombreVisible(user);
    setFormInscripcion({
      nombre_completo: nombrePrecargado,
      edad:
        inscripcionPrevia?.edad != null ? String(inscripcionPrevia.edad) : "",
      correo: inscripcionPrevia?.correo || user.email || "",
      dni: inscripcionPrevia?.dni || "",
    });
    setFormInscripcionError("");
    setCapacitacionAInscribir(pub);
  };

  const handleEnviarSolicitudInscripcion = async (
    e: React.FormEvent<HTMLFormElement>,
  ) => {
    e.preventDefault();
    if (!user || !capacitacionAInscribir) return;

    const nombreCompleto = formInscripcion.nombre_completo.trim();
    const edadNum = Number(formInscripcion.edad);
    const correo = formInscripcion.correo.trim();
    const dniLimpio = formInscripcion.dni.trim().replace(/[.\s-]/g, "");

    if (nombreCompleto.length < 3) {
      setFormInscripcionError("Ingresá tu nombre completo (mínimo 3 caracteres).");
      return;
    }
    if (!Number.isInteger(edadNum) || edadNum < 14 || edadNum > 110) {
      setFormInscripcionError("Ingresá una edad válida (entre 14 y 110 años).");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      setFormInscripcionError("Ingresá un correo electrónico válido.");
      return;
    }
    if (!/^\d{6,12}$/.test(dniLimpio)) {
      setFormInscripcionError("Ingresá un DNI válido (6 a 12 dígitos, sin letras).");
      return;
    }

    setError("");
    setFeedback("");
    setFormInscripcionError("");
    setEnrollingId(capacitacionAInscribir.id);
    try {
      const res = await enrollInCapacitacion(capacitacionAInscribir.id, {
        nombre_completo: nombreCompleto,
        edad: edadNum,
        correo,
        dni: dniLimpio,
      });
      setMisInscripciones((prev) => [
        res.data,
        ...prev.filter((i) => i.publicacion_id !== capacitacionAInscribir.id),
      ]);
      setFeedback(
        res.msg ||
          `Solicitud de inscripción enviada para "${capacitacionAInscribir.titulo}". Te avisaremos cuando el CIT la apruebe.`,
      );
      setCapacitacionAInscribir(null);
    } catch (err) {
      setFormInscripcionError(
        getApiError(err, "No se pudo registrar la solicitud de inscripción."),
      );
    } finally {
      setEnrollingId(null);
    }
  };

  const abrirModalNuevaCapacitacion = () => {
    setNuevaCapForm({
      titulo: "",
      tipo_contenido: "capacitacion",
      sector_id: sectores[0]?.id ? String(sectores[0].id) : "",
      contenido: "",
      portada_url: "",
    });
    setNuevaCapFile(null);
    setNuevaCapPreview(null);
    setErrorNuevaCap("");
    setModalNuevaCapAbierto(true);
  };

  const handleNuevaCapPortadaChange = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    setErrorNuevaCap("");
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setNuevaCapFile(null);
      setNuevaCapPreview(null);
      return;
    }
    const errMsg = validateImageFile(file);
    if (errMsg) {
      setErrorNuevaCap(errMsg);
      e.target.value = "";
      setNuevaCapFile(null);
      setNuevaCapPreview(null);
      return;
    }
    setNuevaCapFile(file);
    setNuevaCapPreview(URL.createObjectURL(file));
  };

  const handleCrearNuevaCapacitacion = async (
    e: React.FormEvent<HTMLFormElement>,
  ) => {
    e.preventDefault();
    const titulo = nuevaCapForm.titulo.trim();
    const contenido = nuevaCapForm.contenido.trim();
    const sectorId = Number(nuevaCapForm.sector_id);

    if (titulo.length < 4) {
      setErrorNuevaCap("Ingresá un título de al menos 4 caracteres.");
      return;
    }
    if (!Number.isInteger(sectorId) || sectorId <= 0) {
      setErrorNuevaCap("Seleccioná el sector o área de la capacitación.");
      return;
    }
    if (contenido.length < 20) {
      setErrorNuevaCap(
        "Ingresá una descripción o programa de al menos 20 caracteres.",
      );
      return;
    }

    setErrorNuevaCap("");
    setError("");
    setFeedback("");
    setSavingNuevaCap(true);
    try {
      let portadaFinal = nuevaCapForm.portada_url.trim();
      if (nuevaCapFile) {
        portadaFinal = await uploadImagen(nuevaCapFile);
      }

      const sectorSeleccionado = sectores.find((s) => s.id === sectorId);
      const creada = await createPublicacion({
        titulo,
        tipo_contenido: nuevaCapForm.tipo_contenido,
        sector: sectorSeleccionado?.codigo || String(sectorId),
        contenido,
        publicado: true,
      });

      if (portadaFinal && creada?.id) {
        await addArchivo(creada.id, {
          tipo: "imagen",
          archivo_url: portadaFinal,
          archivo_nombre: nuevaCapFile?.name || `Portada ${titulo}`,
          orden: 0,
        }).catch(() => {});
      }

      setModalNuevaCapAbierto(false);
      setNuevaCapFile(null);
      setNuevaCapPreview(null);
      setFeedback(`La capacitación "${titulo}" fue publicada correctamente.`);
      await cargarDatos();
    } catch (err) {
      setErrorNuevaCap(
        getApiError(err, "No se pudo crear la capacitación."),
      );
    } finally {
      setSavingNuevaCap(false);
    }
  };

  const abrirModalInscriptos = async (pub: Publicacion) => {
    setCapacitacionActivaCIT(pub);
    setLoadingInscriptos(true);
    setError("");
    try {
      const lista = await getInscriptosCapacitacion(pub.id);
      setInscriptosCIT(lista);
    } catch (err) {
      setError(
        getApiError(
          err,
          "No se pudo cargar la nómina de inscriptos de esta capacitación.",
        ),
      );
    } finally {
      setLoadingInscriptos(false);
    }
  };

  const handleCambiarEstadoInscripto = async (
    inscripcion: InscripcionCapacitacion,
    nuevoEstado: EstadoInscripcionCapacitacion,
    observacionesOverride?: string | null,
  ) => {
    setUpdatingInscripcionId(inscripcion.id);
    setError("");
    try {
      const res = await updateEstadoInscripcionCapacitacion(
        inscripcion.id,
        nuevoEstado,
        observacionesOverride !== undefined
          ? observacionesOverride
          : inscripcion.observaciones,
      );
      setInscriptosCIT((prev) =>
        prev.map((item) => (item.id === inscripcion.id ? res.data : item)),
      );
      setMisInscripciones((prev) =>
        prev.map((item) => (item.id === inscripcion.id ? res.data : item)),
      );
      setFeedback(
        nuevoEstado === "INSCRIPTO" && inscripcion.estado === "PENDIENTE"
          ? "Solicitud de inscripción aceptada correctamente."
          : nuevoEstado === "RECHAZADO"
            ? "Solicitud de inscripción rechazada."
            : "Estado de participación actualizado correctamente.",
      );
    } catch (err) {
      setError(
        getApiError(err, "No se pudo actualizar el estado del participante."),
      );
    } finally {
      setUpdatingInscripcionId(null);
    }
  };

  const handleRechazarSolicitud = async (
    inscripcion: InscripcionCapacitacion,
    nombreParticipante: string,
  ) => {
    const motivo = window.prompt(
      `Motivo del rechazo para ${nombreParticipante} (opcional):`,
      inscripcion.observaciones ?? "",
    );
    if (motivo === null) return;
    await handleCambiarEstadoInscripto(
      inscripcion,
      "RECHAZADO",
      motivo.trim() || null,
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Capacitaciones y Jornadas Técnicas"
        subtitle="Talleres, cursos de transferencia científica y jornadas de campo organizadas por el CIT Formosa para productores y técnicos."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {user && !isCIT && (
              <LinkButton to="/mis-servicios?tab=capacitaciones" variant="secondary">
                Ver mis capacitaciones (
                {misInscripciones.filter((i) => i.estado !== "RECHAZADO").length})
              </LinkButton>
            )}
            {isCIT && (
              <>
                <Button
                  type="button"
                  variant="primary"
                  onClick={abrirModalNuevaCapacitacion}
                >
                  + Nueva capacitación
                </Button>
                <LinkButton to="/publicaciones" variant="secondary">
                  Gestionar en Publicaciones
                </LinkButton>
              </>
            )}
          </div>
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

      <SearchFilterBar
        searchValue={busqueda}
        onSearchChange={setBusqueda}
        searchPlaceholder="Buscar capacitación por tema, cultivo, sanidad o localidad…"
      >
        <select
          aria-label="Filtrar por sector"
          value={sectorFiltro}
          onChange={(e) => setSectorFiltro(e.target.value)}
          className="input-base sm:w-52 shrink-0"
        >
          <option value="">Todos los sectores</option>
          {sectores.map((sec) => (
            <option key={sec.id} value={String(sec.id)}>
              {sec.nombre}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por modalidad"
          value={tipoFiltro}
          onChange={(e) => setTipoFiltro(e.target.value)}
          className="input-base sm:w-56 shrink-0"
        >
          <option value="">Todas las modalidades</option>
          <option value="capacitacion">Capacitaciones</option>
          <option value="jornada">Jornadas técnicas</option>
          <option value="inscripcion">Convocatorias abiertas</option>
        </select>
      </SearchFilterBar>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
          <Skeleton className="h-56 w-full rounded-xl" />
          <Skeleton className="h-56 w-full rounded-xl" />
        </div>
      ) : capacitacionesFiltradas.length === 0 ? (
        <EmptyState
          title="No se encontraron capacitaciones con esos filtros"
          description="Probá limpiando los filtros de búsqueda o consultá todas las publicaciones técnicas del CIT."
          action={
            <LinkButton to="/publicaciones">
              Explorar todas las publicaciones
            </LinkButton>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {capacitacionesFiltradas.map((cap) => {
            const meta = obtenerMetaCategoriaPublicacion(cap.tipo_contenido);
            const inscripcion = mapaInscripciones.get(cap.id);
            const portadaUrl =
              cap.Archivo?.find((a) => a.tipo === "imagen")?.archivo_url ?? null;

            return (
              <Card
                key={cap.id}
                className="flex flex-col justify-between space-y-4 border-gh-border"
              >
                <div className="space-y-3">
                  {portadaUrl && (
                    <Link
                      to={`/publicaciones/${cap.id}`}
                      className="block overflow-hidden rounded-lg border border-gh-border"
                    >
                      <img
                        src={portadaUrl}
                        alt={cap.titulo}
                        loading="lazy"
                        className="h-44 w-full object-cover transition-transform duration-200 hover:scale-[1.02]"
                      />
                    </Link>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={meta.badgeVariant}>{meta.etiqueta}</Badge>
                      {cap.Sector?.nombre && (
                        <Badge variant="neutral">{cap.Sector.nombre}</Badge>
                      )}
                    </div>
                    <span className="text-xs text-gh-muted">
                      {formatearFecha(cap.createdAt)}
                    </span>
                  </div>

                  <h2 className="text-lg font-bold text-gh-text">
                    <Link
                      to={`/publicaciones/${cap.id}`}
                      className="hover:text-cit-accent-emphasis hover:underline"
                    >
                      {cap.titulo}
                    </Link>
                  </h2>

                  <p className="text-sm leading-relaxed text-gh-muted">
                    {recortarTexto(cap.contenido, 200)}
                  </p>

                  {!isCIT && inscripcion && (
                    <StatusTimeline
                      ariaLabel={`Seguimiento de capacitación ${cap.titulo}`}
                      steps={buildCapacitacionTimelineSteps(inscripcion)}
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gh-elevated pt-3">
                  <Link
                    to={`/publicaciones/${cap.id}`}
                    className="text-xs font-medium text-status-info hover:underline"
                  >
                    Ver programa completo →
                  </Link>

                  <div className="flex flex-wrap items-center gap-2">
                    {user && !isCIT && (
                      <LinkButton
                        to={`/mensajes?tipo=CAPACITACION&ref=${cap.id}&asunto=${encodeURIComponent(
                          cap.titulo,
                        )}`}
                        size="sm"
                        variant="secondary"
                      >
                        💬 Consultar
                      </LinkButton>
                    )}

                    {isCIT && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void abrirModalInscriptos(cap)}
                      >
                        Gestionar inscriptos
                      </Button>
                    )}

                    {!isCIT &&
                      (user ? (
                        inscripcion ? (
                          inscripcion.estado === "RECHAZADO" ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="danger">Rechazado</Badge>
                              <Button
                                type="button"
                                size="sm"
                                variant="primary"
                                loading={enrollingId === cap.id}
                                onClick={() => abrirModalInscripcion(cap, inscripcion)}
                              >
                                Volver a solicitar
                              </Button>
                            </div>
                          ) : (
                            <Badge variant={badgeVariantInscripcion(inscripcion.estado)}>
                              {inscripcion.estado === "PENDIENTE" ? "⏳ " : "✓ "}
                              {ESTADOS_CURSADA.find(
                                (e) => e.codigo === inscripcion.estado,
                              )?.etiqueta ?? inscripcion.estado}
                            </Badge>
                          )
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            loading={enrollingId === cap.id}
                            onClick={() => abrirModalInscripcion(cap)}
                          >
                            Inscribirme
                          </Button>
                        )
                      ) : (
                        <LinkButton to="/login" variant="secondary" size="sm">
                          Iniciá sesión para inscribirte
                        </LinkButton>
                      ))}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal CIT para crear nueva capacitación */}
      <Modal
        open={isCIT && modalNuevaCapAbierto}
        onClose={() => {
          if (!savingNuevaCap) setModalNuevaCapAbierto(false);
        }}
        title="Publicar nueva capacitación o jornada"
      >
        <form
          onSubmit={(e) => void handleCrearNuevaCapacitacion(e)}
          className="space-y-4"
        >
          {errorNuevaCap && (
            <Alert variant="error" onDismiss={() => setErrorNuevaCap("")}>
              {errorNuevaCap}
            </Alert>
          )}

          <div>
            <label
              htmlFor="cap-titulo"
              className="mb-1 block text-xs font-medium text-gh-muted"
            >
              Título de la actividad *
            </label>
            <input
              id="cap-titulo"
              type="text"
              required
              minLength={4}
              maxLength={180}
              placeholder="Ej. Jornada de Manejo Sanitario en Rodeos Bovinos"
              value={nuevaCapForm.titulo}
              onChange={(e) =>
                setNuevaCapForm((prev) => ({ ...prev, titulo: e.target.value }))
              }
              className="input-base"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="cap-tipo"
                className="mb-1 block text-xs font-medium text-gh-muted"
              >
                Modalidad *
              </label>
              <select
                id="cap-tipo"
                value={nuevaCapForm.tipo_contenido}
                onChange={(e) =>
                  setNuevaCapForm((prev) => ({
                    ...prev,
                    tipo_contenido: e.target.value as
                      | "capacitacion"
                      | "jornada"
                      | "inscripcion",
                  }))
                }
                className="input-base"
              >
                <option value="capacitacion">Capacitación / Curso</option>
                <option value="jornada">Jornada técnica</option>
                <option value="inscripcion">Convocatoria abierta</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="cap-sector"
                className="mb-1 block text-xs font-medium text-gh-muted"
              >
                Área / Sector *
              </label>
              <select
                id="cap-sector"
                required
                value={nuevaCapForm.sector_id}
                onChange={(e) =>
                  setNuevaCapForm((prev) => ({
                    ...prev,
                    sector_id: e.target.value,
                  }))
                }
                className="input-base"
              >
                <option value="">Seleccionar sector…</option>
                {sectores.map((sec) => (
                  <option key={sec.id} value={String(sec.id)}>
                    {sec.nombre}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-gh-border bg-gh-canvas p-3">
            <label
              htmlFor="cap-portada-file"
              className="block text-xs font-medium text-gh-text"
            >
              Subir imagen de portada desde tu PC (PNG, JPG o WEBP — máx. 5 MB, opcional)
            </label>
            <input
              id="cap-portada-file"
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              onChange={handleNuevaCapPortadaChange}
              className="block w-full text-xs text-gh-muted file:mr-4 file:rounded-md file:border-0 file:bg-gh-elevated file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-gh-text hover:file:bg-gh-border"
            />
            {nuevaCapPreview && (
              <div className="flex items-center gap-3 pt-1">
                <img
                  src={nuevaCapPreview}
                  alt="Vista previa de portada"
                  className="h-16 w-24 rounded-md border border-gh-border object-cover"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setNuevaCapFile(null);
                    setNuevaCapPreview(null);
                  }}
                >
                  Quitar imagen
                </Button>
              </div>
            )}
            <div className="pt-1">
              <label
                htmlFor="cap-portada-url"
                className="mb-1 block text-[11px] text-gh-muted"
              >
                O pegá una URL de portada externa (opcional)
              </label>
              <input
                id="cap-portada-url"
                type="url"
                placeholder="https://…"
                value={nuevaCapForm.portada_url}
                onChange={(e) =>
                  setNuevaCapForm((prev) => ({
                    ...prev,
                    portada_url: e.target.value,
                  }))
                }
                className="input-base text-xs"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="cap-contenido"
              className="mb-1 block text-xs font-medium text-gh-muted"
            >
              Descripción, programa, fechas y modalidad * (mín. 20 caracteres)
            </label>
            <textarea
              id="cap-contenido"
              required
              minLength={20}
              rows={4}
              placeholder="Detallá los contenidos del curso, docentes, lugar, modalidad (presencial/virtual) y destinatarios…"
              value={nuevaCapForm.contenido}
              onChange={(e) =>
                setNuevaCapForm((prev) => ({
                  ...prev,
                  contenido: e.target.value,
                }))
              }
              className="input-base"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-gh-border pt-3">
            <Button
              type="button"
              variant="secondary"
              disabled={savingNuevaCap}
              onClick={() => setModalNuevaCapAbierto(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={savingNuevaCap}>
              {savingNuevaCap ? "Publicando…" : "Publicar capacitación"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal de solicitud de inscripción (Productor / Usuario) */}
      <Modal
        open={Boolean(capacitacionAInscribir)}
        onClose={() => {
          if (enrollingId === null) setCapacitacionAInscribir(null);
        }}
        title={
          capacitacionAInscribir
            ? `Inscripción: ${capacitacionAInscribir.titulo}`
            : "Solicitar inscripción"
        }
      >
        <form
          onSubmit={(e) => void handleEnviarSolicitudInscripcion(e)}
          className="space-y-4"
        >
          <p className="text-xs leading-relaxed text-gh-muted">
            Completá tus datos para enviar la solicitud de inscripción. El equipo del CIT revisará tu pedido y te notificará cuando sea aprobado.
          </p>

          {formInscripcionError && (
            <Alert
              variant="error"
              onDismiss={() => setFormInscripcionError("")}
            >
              {formInscripcionError}
            </Alert>
          )}

          <div>
            <label
              htmlFor="insc-nombre"
              className="mb-1 block text-xs font-medium text-gh-muted"
            >
              Nombre completo *
            </label>
            <input
              id="insc-nombre"
              type="text"
              required
              minLength={3}
              maxLength={150}
              placeholder="Ej. Juan Carlos Pérez"
              value={formInscripcion.nombre_completo}
              onChange={(e) =>
                setFormInscripcion((prev) => ({
                  ...prev,
                  nombre_completo: e.target.value,
                }))
              }
              className="input-base"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="insc-dni"
                className="mb-1 block text-xs font-medium text-gh-muted"
              >
                DNI *
              </label>
              <input
                id="insc-dni"
                type="text"
                inputMode="numeric"
                required
                placeholder="Ej. 38123456"
                value={formInscripcion.dni}
                onChange={(e) =>
                  setFormInscripcion((prev) => ({
                    ...prev,
                    dni: e.target.value,
                  }))
                }
                className="input-base"
              />
            </div>

            <div>
              <label
                htmlFor="insc-edad"
                className="mb-1 block text-xs font-medium text-gh-muted"
              >
                Edad *
              </label>
              <input
                id="insc-edad"
                type="number"
                required
                min={14}
                max={110}
                placeholder="Ej. 32"
                value={formInscripcion.edad}
                onChange={(e) =>
                  setFormInscripcion((prev) => ({
                    ...prev,
                    edad: e.target.value,
                  }))
                }
                className="input-base"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="insc-correo"
              className="mb-1 block text-xs font-medium text-gh-muted"
            >
              Correo electrónico *
            </label>
            <input
              id="insc-correo"
              type="email"
              required
              maxLength={160}
              placeholder="Ej. nombre@correo.com"
              value={formInscripcion.correo}
              onChange={(e) =>
                setFormInscripcion((prev) => ({
                  ...prev,
                  correo: e.target.value,
                }))
              }
              className="input-base"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-gh-border pt-3">
            <Button
              type="button"
              variant="secondary"
              disabled={enrollingId !== null}
              onClick={() => setCapacitacionAInscribir(null)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={enrollingId !== null}
            >
              Enviar solicitud
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal CIT para gestionar solicitudes e inscriptos */}
      <Modal
        open={Boolean(capacitacionActivaCIT)}
        onClose={() => setCapacitacionActivaCIT(null)}
        title={
          capacitacionActivaCIT
            ? `Inscriptos: ${capacitacionActivaCIT.titulo}`
            : "Gestión de inscriptos"
        }
      >
        {loadingInscriptos ? (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-14 w-full rounded-lg" />
          </div>
        ) : inscriptosCIT.length === 0 ? (
          <p className="text-sm text-gh-muted">
            Aún no hay productores ni usuarios inscriptos en esta actividad.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-gh-muted">
                <span>
                  Cupos activos:{" "}
                  <strong className="text-gh-text">
                    {inscriptosCIT.filter((i) => i.estado !== "RECHAZADO").length}
                  </strong>
                </span>
                {inscriptosCIT.some((i) => i.estado === "PENDIENTE") && (
                  <Badge variant="warning">
                    {inscriptosCIT.filter((i) => i.estado === "PENDIENTE").length}{" "}
                    pendiente(s)
                  </Badge>
                )}
                {inscriptosCIT.some((i) => i.estado === "RECHAZADO") && (
                  <span>
                    · {inscriptosCIT.filter((i) => i.estado === "RECHAZADO").length}{" "}
                    rechazado(s)
                  </span>
                )}
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={exportarInscriptosCSV}
              >
                ⬇ Exportar CSV
              </Button>
            </div>
            {inscriptosCIT.map((item) => {
              const nombreParticipante =
                item.nombre_completo ||
                (item.Participante
                  ? obtenerNombreVisible({
                      nombre: item.Participante.Profile?.first_name,
                      apellido: item.Participante.Profile?.last_name,
                      username: item.Participante.username,
                    })
                  : `Usuario #${item.user_id}`);
              const correoParticipante =
                item.correo || item.Participante?.email || "";
              const localidad = item.Participante?.Profile?.localidad;
              const esPendiente = item.estado === "PENDIENTE";
              const esRechazado = item.estado === "RECHAZADO";

              return (
                <div
                  key={item.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 ${
                    esPendiente
                      ? "border-status-warning-emphasis/50 bg-status-warning-emphasis/5"
                      : esRechazado
                        ? "border-gh-border bg-gh-canvas/50 opacity-80"
                        : "border-gh-border bg-gh-canvas"
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-gh-text">
                        {nombreParticipante}
                      </p>
                      <Badge variant={badgeVariantInscripcion(item.estado)}>
                        {ESTADOS_CURSADA.find((e) => e.codigo === item.estado)
                          ?.etiqueta ?? item.estado}
                      </Badge>
                    </div>
                    <p className="text-xs text-gh-muted">
                      {item.dni ? `DNI ${item.dni} · ` : ""}
                      {item.edad != null ? `${item.edad} años · ` : ""}
                      {correoParticipante ? `${correoParticipante} · ` : ""}
                      {localidad ? `${localidad} · ` : ""}
                      Solicitud: {formatearFecha(item.createdAt)}
                    </p>
                    {item.observaciones && (
                      <p className="text-xs italic text-gh-muted">
                        Obs.: {item.observaciones}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {esPendiente ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          loading={updatingInscripcionId === item.id}
                          onClick={() =>
                            void handleCambiarEstadoInscripto(
                              item,
                              "INSCRIPTO",
                              null,
                            )
                          }
                        >
                          ✓ Aceptar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          disabled={updatingInscripcionId === item.id}
                          onClick={() =>
                            void handleRechazarSolicitud(
                              item,
                              nombreParticipante,
                            )
                          }
                        >
                          ✕ Rechazar
                        </Button>
                      </>
                    ) : (
                      <>
                        <select
                          aria-label={`Estado de ${nombreParticipante}`}
                          value={item.estado}
                          disabled={updatingInscripcionId === item.id}
                          onChange={(e) =>
                            void handleCambiarEstadoInscripto(
                              item,
                              e.target.value as EstadoInscripcionCapacitacion,
                            )
                          }
                          className="input-base py-1 text-xs"
                        >
                          {ESTADOS_CURSADA.map((est) => (
                            <option key={est.codigo} value={est.codigo}>
                              {est.etiqueta}
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          loading={removingInscripcionId === item.id}
                          onClick={() => void handleEliminarInscripcion(item)}
                          aria-label={`Dar de baja a ${nombreParticipante}`}
                        >
                          Baja
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}
