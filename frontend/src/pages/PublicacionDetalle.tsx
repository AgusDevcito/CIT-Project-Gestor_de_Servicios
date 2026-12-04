import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import {
  Alert,
  Badge,
  Button,
  Card,
  Modal,
  Skeleton,
} from "../components/ui";
import { useAuth } from "../context/useAuth";
import { getApiError } from "../domain/errors";
import {
  obtenerMetaCategoriaPublicacion,
  type ArchivoPublicacion,
  type Publicacion,
  type TipoArchivo,
} from "../domain/publicaciones";
import { esPersonalCIT } from "../domain/roles";
import { formatearFecha, obtenerNombreVisible } from "../lib/formatters";
import {
  addArchivo,
  deleteArchivo,
  getPublicacionById,
  toggleEstadoPublicacion,
} from "../services/publicacionesService";
import { enrollInCapacitacion } from "../services/profileService";

export default function PublicacionDetalle() {
  const { id } = useParams();
  const publicacionId = Number(id);
  const { user } = useAuth();
  const isCIT = esPersonalCIT(user?.rol);

  const [publicacion, setPublicacion] = useState<Publicacion | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // Gestión de archivos adjuntos (exclusivo CIT/Admin)
  const [tipoArchivo, setTipoArchivo] = useState<TipoArchivo>("imagen");
  const [archivoUrl, setArchivoUrl] = useState("");
  const [archivoNombre, setArchivoNombre] = useState("");
  const [archivoOrden, setArchivoOrden] = useState<number>(0);
  const [submittingArchivo, setSubmittingArchivo] = useState(false);
  const [deletingArchivoId, setDeletingArchivoId] = useState<number | null>(null);
  const [togglingEstado, setTogglingEstado] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [enrolled, setEnrolled] = useState(false);
  const [modalInscripcionAbierto, setModalInscripcionAbierto] = useState(false);
  const [formInscripcion, setFormInscripcion] = useState({
    nombre_completo: "",
    edad: "",
    correo: "",
    dni: "",
  });
  const [errorInscripcion, setErrorInscripcion] = useState("");

  // Lightbox para ampliar imagen
  const [imagenAmpliada, setImagenAmpliada] =
    useState<ArchivoPublicacion | null>(null);

  const cargarPublicacion = useCallback(async () => {
    if (!Number.isFinite(publicacionId) || publicacionId <= 0) {
      setError("La publicación solicitada no es válida.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const data = await getPublicacionById(publicacionId);
      setPublicacion(data);
      setArchivoOrden((data.Archivo?.length ?? 0) + 1);
    } catch (err) {
      setError(getApiError(err, "No se pudo cargar la publicación."));
    } finally {
      setLoading(false);
    }
  }, [publicacionId]);

  useEffect(() => {
    void cargarPublicacion();
  }, [cargarPublicacion]);

  const handleToggleEstado = async () => {
    if (!publicacion) return;
    setError("");
    setFeedback("");
    setTogglingEstado(true);
    try {
      const actualizada = await toggleEstadoPublicacion(
        publicacion.id,
        !publicacion.publicado,
      );
      setPublicacion(actualizada);
      setFeedback(
        actualizada.publicado
          ? "La publicación fue publicada y ya es visible para todos los usuarios."
          : "La publicación fue despublicada y quedó como borrador interno.",
      );
    } catch (err) {
      setError(
        getApiError(err, "No se pudo cambiar el estado de la publicación."),
      );
    } finally {
      setTogglingEstado(false);
    }
  };

  const handleAgregarArchivo = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!publicacion) return;
    setError("");
    setFeedback("");

    if (!archivoUrl.trim()) {
      setError("La URL del archivo o recurso visual es obligatoria.");
      return;
    }

    setSubmittingArchivo(true);
    try {
      const nuevo = await addArchivo(publicacion.id, {
        tipo: tipoArchivo,
        archivo_url: archivoUrl.trim(),
        archivo_nombre: archivoNombre.trim() || publicacion.titulo,
        orden: Number.isFinite(archivoOrden) ? archivoOrden : 0,
      });

      const nuevosArchivos = [...(publicacion.Archivo ?? []), nuevo].sort(
        (a, b) => (a.orden ?? 0) - (b.orden ?? 0) || a.id - b.id,
      );
      setPublicacion({
        ...publicacion,
        Archivo: nuevosArchivos,
      });
      setArchivoUrl("");
      setArchivoNombre("");
      setArchivoOrden(nuevosArchivos.length + 1);
      setFeedback("Recurso adjunto incorporado correctamente.");
    } catch (err) {
      setError(getApiError(err, "No se pudo adjuntar el archivo."));
    } finally {
      setSubmittingArchivo(false);
    }
  };

  const handleEliminarArchivo = async (archivo: ArchivoPublicacion) => {
    if (!publicacion) return;
    setError("");
    setFeedback("");
    setDeletingArchivoId(archivo.id);
    try {
      await deleteArchivo(archivo.id);
      setPublicacion({
        ...publicacion,
        Archivo: (publicacion.Archivo ?? []).filter(
          (item) => item.id !== archivo.id,
        ),
      });
      setFeedback("El recurso adjunto fue eliminado.");
    } catch (err) {
      setError(getApiError(err, "No se pudo eliminar el archivo adjunto."));
    } finally {
      setDeletingArchivoId(null);
    }
  };

  const abrirModalInscripcion = () => {
    if (!user) return;
    const nombrePrecargado =
      [user.nombre, user.apellido].filter(Boolean).join(" ").trim() ||
      obtenerNombreVisible(user);
    setFormInscripcion({
      nombre_completo: nombrePrecargado,
      edad: "",
      correo: user.email || "",
      dni: "",
    });
    setErrorInscripcion("");
    setModalInscripcionAbierto(true);
  };

  const handleInscribirse = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!publicacion) return;
    const nombreCompleto = formInscripcion.nombre_completo.trim();
    const edadNum = Number(formInscripcion.edad);
    const correo = formInscripcion.correo.trim();
    const dniLimpio = formInscripcion.dni.trim().replace(/[.\s-]/g, "");

    if (nombreCompleto.length < 3) {
      setErrorInscripcion("Ingresá tu nombre completo (mínimo 3 caracteres).");
      return;
    }
    if (!Number.isInteger(edadNum) || edadNum < 14 || edadNum > 110) {
      setErrorInscripcion("Ingresá una edad válida (entre 14 y 110 años).");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      setErrorInscripcion("Ingresá un correo electrónico válido.");
      return;
    }
    if (!/^\d{6,12}$/.test(dniLimpio)) {
      setErrorInscripcion("Ingresá un DNI válido (6 a 12 dígitos, sin letras).");
      return;
    }

    setError("");
    setFeedback("");
    setErrorInscripcion("");
    setEnrolling(true);
    try {
      const res = await enrollInCapacitacion(publicacion.id, {
        nombre_completo: nombreCompleto,
        edad: edadNum,
        correo,
        dni: dniLimpio,
      });
      setEnrolled(true);
      setModalInscripcionAbierto(false);
      setFeedback(
        res.msg ||
          "Solicitud de inscripción enviada. El equipo del CIT la revisará a la brevedad.",
      );
    } catch (err) {
      setErrorInscripcion(
        getApiError(err, "No se pudo registrar la solicitud de inscripción."),
      );
    } finally {
      setEnrolling(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl space-y-4" aria-busy="true">
        <Skeleton className="h-6 w-48 rounded" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  if (error && !publicacion) {
    return (
      <div className="max-w-3xl space-y-4">
        <Link
          to="/publicaciones"
          className="text-sm font-medium text-status-info hover:underline"
        >
          ← Volver a Publicaciones
        </Link>
        <Alert variant="error">{error}</Alert>
      </div>
    );
  }

  if (!publicacion) return null;

  const metaCat = obtenerMetaCategoriaPublicacion(publicacion.tipo_contenido);
  const archivos = publicacion.Archivo ?? [];
  const estaPublicada = publicacion.publicado !== false;
  const autorVisible = publicacion.Autor
    ? obtenerNombreVisible({
        nombre: publicacion.Autor.Profile?.first_name,
        apellido: publicacion.Autor.Profile?.last_name,
        username: publicacion.Autor.username,
      })
    : null;

  return (
    <article className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/publicaciones"
          className="text-sm font-medium text-status-info hover:underline"
        >
          ← Volver a Publicaciones
        </Link>

        {isCIT && (
          <div className="flex items-center gap-2">
            <Badge variant={estaPublicada ? "success" : "warning"}>
              {estaPublicada ? "Publicada" : "Borrador / No publicada"}
            </Badge>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={togglingEstado}
              onClick={() => void handleToggleEstado()}
            >
              {estaPublicada ? "Despublicar" : "Publicar ahora"}
            </Button>
          </div>
        )}
      </div>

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

      <Card className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={metaCat.badgeVariant}>{metaCat.etiqueta}</Badge>
          <Badge variant="neutral">
            {publicacion.Sector?.nombre || "Sin sector"}
          </Badge>
        </div>

        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gh-text sm:text-3xl">
            {publicacion.titulo}
          </h1>
          <p className="mt-2 text-sm text-gh-muted">
            Publicado el {formatearFecha(publicacion.createdAt, "long")}
            {autorVisible ? ` · Por ${autorVisible}` : ""}
          </p>
        </div>

        <div className="border-t border-gh-elevated pt-5">
          <p className="whitespace-pre-line text-base leading-relaxed text-gh-text">
            {publicacion.contenido}
          </p>
        </div>

        {user &&
          !isCIT &&
          ["capacitacion", "inscripcion", "jornada"].includes(
            publicacion.tipo_contenido,
          ) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-cit-accent/40 bg-cit-forest/30 p-4">
              <div>
                <p className="text-sm font-semibold text-gh-text">
                  Inscripción a actividad formativa del CIT
                </p>
                <p className="text-xs text-gh-muted">
                  Registrá tu participación para hacer seguimiento desde la sección Mis Capacitaciones de tu perfil.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant={enrolled ? "secondary" : "primary"}
                disabled={enrolled}
                loading={enrolling}
                onClick={abrirModalInscripcion}
              >
                {enrolled ? "Solicitud enviada" : "Inscribirme a esta capacitación"}
              </Button>
            </div>
          )}
      </Card>

      {/* Galería de Recursos Visuales y Archivos Adjuntos */}
      {(archivos.length > 0 || isCIT) && (
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gh-elevated pb-3">
            <div>
              <h2 className="text-lg font-semibold text-gh-text">
                Recursos visuales y archivos adjuntos
              </h2>
              <p className="text-xs text-gh-muted">
                Imágenes, afiches de jornadas y material audiovisual complementario.
              </p>
            </div>
            <Badge variant="neutral">{archivos.length} adjuntos</Badge>
          </div>

          {archivos.length === 0 ? (
            <p className="text-sm text-gh-muted">
              Esta publicación aún no tiene recursos visuales adjuntos.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {archivos.map((archivo) => (
                <div
                  key={archivo.id}
                  className="flex flex-col justify-between overflow-hidden rounded-xl border border-gh-border bg-gh-canvas"
                >
                  {archivo.tipo === "imagen" ? (
                    <div className="h-52 w-full overflow-hidden bg-gh-surface">
                      <img
                        src={archivo.archivo_url}
                        alt={
                          archivo.archivo_nombre ||
                          "Imagen adjunta de la publicación"
                        }
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="flex h-52 flex-col items-center justify-center bg-gh-surface p-4 text-center">
                      <span className="text-3xl" aria-hidden="true">
                        🎬
                      </span>
                      <p className="mt-2 text-sm font-medium text-gh-text">
                        {archivo.archivo_nombre || "Recurso de video"}
                      </p>
                      <p className="mt-1 text-xs text-gh-muted">
                        Material audiovisual complementario
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gh-text">
                        {archivo.archivo_nombre || "Recurso sin título"}
                      </p>
                      <p className="text-xs uppercase text-gh-muted">
                        {archivo.tipo}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {archivo.tipo === "imagen" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setImagenAmpliada(archivo)}
                        >
                          Ampliar
                        </Button>
                      ) : (
                        <a
                          href={archivo.archivo_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center rounded-md border border-gh-border bg-gh-elevated px-3 py-1.5 text-xs font-medium text-status-info hover:bg-gh-border"
                        >
                          Abrir video
                        </a>
                      )}

                      {isCIT && (
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          loading={deletingArchivoId === archivo.id}
                          onClick={() => void handleEliminarArchivo(archivo)}
                        >
                          Eliminar
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {isCIT && (
            <form
              onSubmit={handleAgregarArchivo}
              className="mt-4 space-y-4 rounded-xl border border-gh-border bg-gh-canvas p-4"
            >
              <h3 className="text-sm font-semibold text-gh-text">
                Agregar archivo o recurso visual
              </h3>
              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label
                    htmlFor="adj-tipo"
                    className="mb-1 block text-xs text-gh-muted"
                  >
                    Tipo
                  </label>
                  <select
                    id="adj-tipo"
                    value={tipoArchivo}
                    onChange={(e) =>
                      setTipoArchivo(e.target.value as TipoArchivo)
                    }
                    className="input-base"
                  >
                    <option value="imagen">Imagen</option>
                    <option value="video">Video</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="adj-url"
                    className="mb-1 block text-xs text-gh-muted"
                  >
                    URL del recurso *
                  </label>
                  <input
                    id="adj-url"
                    type="url"
                    required
                    placeholder="https://ejemplo.gob.ar/imagen.jpg"
                    value={archivoUrl}
                    onChange={(e) => setArchivoUrl(e.target.value)}
                    className="input-base"
                  />
                </div>

                <div>
                  <label
                    htmlFor="adj-nombre"
                    className="mb-1 block text-xs text-gh-muted"
                  >
                    Nombre / Epígrafe
                  </label>
                  <input
                    id="adj-nombre"
                    placeholder="Flyer jornada"
                    value={archivoNombre}
                    onChange={(e) => setArchivoNombre(e.target.value)}
                    className="input-base"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" size="sm" loading={submittingArchivo}>
                  Adjuntar recurso
                </Button>
              </div>
            </form>
          )}
        </Card>
      )}

      {/* Modal de solicitud de inscripción */}
      <Modal
        open={modalInscripcionAbierto}
        onClose={() => {
          if (!enrolling) setModalInscripcionAbierto(false);
        }}
        title={`Inscripción: ${publicacion.titulo}`}
      >
        <form
          onSubmit={(e) => void handleInscribirse(e)}
          className="space-y-4"
        >
          <p className="text-xs leading-relaxed text-gh-muted">
            Completá tus datos para enviar la solicitud de inscripción. El equipo del CIT revisará tu pedido y te notificará cuando sea aprobado.
          </p>
          {errorInscripcion && (
            <Alert variant="error" onDismiss={() => setErrorInscripcion("")}>
              {errorInscripcion}
            </Alert>
          )}
          <div>
            <label
              htmlFor="pub-insc-nombre"
              className="mb-1 block text-xs font-medium text-gh-muted"
            >
              Nombre completo *
            </label>
            <input
              id="pub-insc-nombre"
              type="text"
              required
              minLength={3}
              maxLength={150}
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
                htmlFor="pub-insc-dni"
                className="mb-1 block text-xs font-medium text-gh-muted"
              >
                DNI *
              </label>
              <input
                id="pub-insc-dni"
                type="text"
                inputMode="numeric"
                required
                placeholder="Ej. 38123456"
                value={formInscripcion.dni}
                onChange={(e) =>
                  setFormInscripcion((prev) => ({ ...prev, dni: e.target.value }))
                }
                className="input-base"
              />
            </div>
            <div>
              <label
                htmlFor="pub-insc-edad"
                className="mb-1 block text-xs font-medium text-gh-muted"
              >
                Edad *
              </label>
              <input
                id="pub-insc-edad"
                type="number"
                required
                min={14}
                max={110}
                placeholder="Ej. 32"
                value={formInscripcion.edad}
                onChange={(e) =>
                  setFormInscripcion((prev) => ({ ...prev, edad: e.target.value }))
                }
                className="input-base"
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="pub-insc-correo"
              className="mb-1 block text-xs font-medium text-gh-muted"
            >
              Correo electrónico *
            </label>
            <input
              id="pub-insc-correo"
              type="email"
              required
              maxLength={160}
              value={formInscripcion.correo}
              onChange={(e) =>
                setFormInscripcion((prev) => ({ ...prev, correo: e.target.value }))
              }
              className="input-base"
            />
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-gh-border pt-3">
            <Button
              type="button"
              variant="secondary"
              disabled={enrolling}
              onClick={() => setModalInscripcionAbierto(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={enrolling}>
              Enviar solicitud
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(imagenAmpliada)}
        onClose={() => setImagenAmpliada(null)}
        title={imagenAmpliada?.archivo_nombre || publicacion.titulo}
      >
        {imagenAmpliada && (
          <div className="space-y-3">
            <img
              src={imagenAmpliada.archivo_url}
              alt={imagenAmpliada.archivo_nombre || publicacion.titulo}
              className="max-h-[70vh] w-full rounded-lg object-contain"
            />
            <div className="flex justify-end">
              <a
                href={imagenAmpliada.archivo_url}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-status-info hover:underline"
              >
                Abrir imagen original en pestaña nueva ↗
              </a>
            </div>
          </div>
        )}
      </Modal>
    </article>
  );
}
