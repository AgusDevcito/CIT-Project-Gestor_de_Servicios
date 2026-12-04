import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import {
  Alert,
  Badge,
  Button,
  Card,
  DocumentPreviewModal,
  EmptyState,
  PageHeader,
  Skeleton,
} from "../components/ui";
import { useAuth } from "../context/useAuth";
import type {
  ConversacionResumen,
  EstadoConversacion,
  MensajeChat,
  TipoConversacion,
} from "../domain/conversaciones";
import { getApiError } from "../domain/errors";
import { esPersonalCIT, labelDeRol } from "../domain/roles";
import {
  formatearFecha,
  obtenerInicialesUsuario,
  obtenerNombreVisible,
} from "../lib/formatters";
import {
  createConversacion,
  fetchAdjuntoMensaje,
  getChatStreamUrl,
  getConversaciones,
  getMensajes,
  sendMensaje,
  updateEstadoConversacion,
} from "../services/conversacionesService";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXT = [".pdf", ".png", ".jpg", ".jpeg", ".webp"];

const URL_REGEX = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;

function renderTextoConEnlaces(texto: string, esPropio: boolean) {
  const partes = texto.split(URL_REGEX);
  return partes.map((parte, idx) => {
    if (!parte) return null;
    if (/^(https?:\/\/|www\.)/i.test(parte)) {
      const href = /^https?:\/\//i.test(parte) ? parte : `https://${parte}`;
      return (
        <a
          key={idx}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={`underline break-all font-medium ${
            esPropio
              ? "text-white hover:text-white/80"
              : "text-status-info hover:underline"
          }`}
        >
          {parte}
        </a>
      );
    }
    return <span key={idx}>{parte}</span>;
  });
}

const etiquetaTipo = (tipo: TipoConversacion): string => {
  if (tipo === "SERVICIO") return "Servicio STAN";
  if (tipo === "CAPACITACION") return "Capacitación";
  return "Consulta general";
};

function ChatAvatar({
  avatarUrl,
  nombre,
  apellido,
  username,
  esPersonal,
}: {
  avatarUrl?: string | null;
  nombre?: string | null;
  apellido?: string | null;
  username?: string | null;
  esPersonal?: boolean;
}) {
  const [imgError, setImgError] = useState(false);
  const iniciales = obtenerInicialesUsuario({ nombre, apellido, username });

  if (avatarUrl && !imgError) {
    return (
      <img
        src={avatarUrl}
        alt={`Avatar de ${username || "usuario"}`}
        onError={() => setImgError(true)}
        className="h-8 w-8 shrink-0 rounded-full border border-gh-border object-cover"
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
        esPersonal
          ? "border-cit-accent/60 bg-cit-forest text-cit-accent-emphasis"
          : "border-gh-border bg-gh-elevated text-gh-text"
      }`}
    >
      {iniciales}
    </div>
  );
}

function MensajeAdjunto({
  mensaje,
  onPreviewDocumento,
}: {
  mensaje: MensajeChat;
  onPreviewDocumento: (endpoint: string, nombre: string) => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const esImagen = Boolean(mensaje.archivo_tipo?.startsWith("image/"));

  useEffect(() => {
    if (!esImagen || !mensaje.archivo_url) return;
    let active = true;
    let objectUrl: string | null = null;

    void fetchAdjuntoMensaje(mensaje.id)
      .then(({ blob }) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [esImagen, mensaje.id, mensaje.archivo_url]);

  const handleVerODescargar = async () => {
    if (!esImagen) {
      onPreviewDocumento(
        `/mensajes/${mensaje.id}/archivo`,
        mensaje.archivo_nombre || `documento-${mensaje.id}.pdf`,
      );
      return;
    }
    setLoading(true);
    try {
      const { blob } = await fetchAdjuntoMensaje(mensaje.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = mensaje.archivo_nombre || `adjunto-${mensaje.id}`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setLoading(false);
    }
  };

  if (!mensaje.archivo_url) return null;

  return (
    <div className="mt-2 space-y-1.5">
      {esImagen && previewUrl && (
        <button
          type="button"
          onClick={() =>
            onPreviewDocumento(
              `/mensajes/${mensaje.id}/archivo`,
              mensaje.archivo_nombre || `imagen-${mensaje.id}.png`,
            )
          }
          className="block"
        >
          <img
            src={previewUrl}
            alt={mensaje.archivo_nombre || "Imagen adjunta"}
            className="max-h-56 rounded-lg border border-white/15 object-contain"
          />
        </button>
      )}
      <button
        type="button"
        onClick={() => void handleVerODescargar()}
        disabled={loading}
        className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-black/20 px-2.5 py-1 text-xs font-medium text-inherit hover:bg-black/35 disabled:opacity-60"
      >
        <span aria-hidden="true">{esImagen ? "🖼️" : "📄"}</span>
        <span className="max-w-[200px] truncate">
          {loading
            ? "Descargando…"
            : esImagen
              ? mensaje.archivo_nombre || "Descargar imagen"
              : `Ver PDF: ${mensaje.archivo_nombre || "Documento"}`}
        </span>
      </button>
    </div>
  );
}

export default function Mensajes() {
  const { user } = useAuth();
  const isCIT = esPersonalCIT(user?.rol);
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversaciones, setConversaciones] = useState<ConversacionResumen[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [estadoFilter, setEstadoFilter] = useState<"" | EstadoConversacion>("");
  const [tipoFilter, setTipoFilter] = useState<"" | TipoConversacion>("");

  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const q = Number(searchParams.get("conversacion"));
    return Number.isInteger(q) && q > 0 ? q : null;
  });
  const [conversacionActiva, setConversacionActiva] =
    useState<ConversacionResumen | null>(null);
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  // Nueva consulta (puede venir precargada desde un servicio o capacitación)
  const initialTipoParam = (searchParams.get("tipo") || "").toUpperCase();
  const initialRefParam = Number(searchParams.get("ref") || 0) || null;
  const initialAsuntoParam = searchParams.get("asunto") || "";

  const [modoNueva, setModoNueva] = useState(Boolean(initialAsuntoParam));
  const [nuevoTipo, setNuevoTipo] = useState<TipoConversacion>(
    initialTipoParam === "SERVICIO" || initialTipoParam === "CAPACITACION"
      ? initialTipoParam
      : "GENERAL",
  );
  const [nuevoRefId, setNuevoRefId] = useState<number | null>(initialRefParam);
  const [nuevoAsunto, setNuevoAsunto] = useState(initialAsuntoParam);
  const [texto, setTexto] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [updatingEstado, setUpdatingEstado] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [error, setError] = useState("");
  const [docPreview, setDocPreview] = useState<{
    endpoint: string;
    fileName: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const selectedIdRef = useRef<number | null>(selectedId);
  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const cargarConversaciones = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingList(true);
      try {
        const res = await getConversaciones({
          estado: estadoFilter || undefined,
          tipo: tipoFilter || undefined,
        });
        setConversaciones(res.data);

        // Si vino con ?tipo y ?ref y ya existe una conversación ABIERTA, seleccionarla automáticamente
        if (initialTipoParam && initialRefParam && !selectedIdRef.current) {
          const existente = res.data.find(
            (c) =>
              c.tipo === initialTipoParam &&
              c.referencia_id === initialRefParam &&
              c.estado === "ABIERTA",
          );
          if (existente) {
            setSelectedId(existente.id);
            setModoNueva(false);
          }
        }
      } catch (err) {
        if (!silent) {
          setError(getApiError(err, "No se pudieron cargar las consultas."));
        }
      } finally {
        if (!silent) setLoadingList(false);
      }
    },
    [estadoFilter, tipoFilter, initialTipoParam, initialRefParam],
  );

  useEffect(() => {
    void cargarConversaciones(false);
  }, [cargarConversaciones]);

  const cargarMensajes = useCallback(async (convId: number, silent = false) => {
    if (!silent) setLoadingMsgs(true);
    try {
      const res = await getMensajes(convId);
      setConversacionActiva(res.conversacion);
      setMensajes(res.mensajes);
      setConversaciones((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c)),
      );
    } catch (err) {
      if (!silent) {
        setError(getApiError(err, "No se pudieron cargar los mensajes."));
      }
    } finally {
      if (!silent) setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) {
      void cargarMensajes(selectedId, false);
    } else {
      setConversacionActiva(null);
      setMensajes([]);
    }
  }, [selectedId, cargarMensajes]);

  // Auto-scroll al último mensaje
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [mensajes.length]);

  // Suscripción en tiempo real (Server-Sent Events)
  useEffect(() => {
    const streamUrl = getChatStreamUrl();
    if (!streamUrl || typeof EventSource === "undefined") return;

    const es = new EventSource(streamUrl);

    es.addEventListener("connected", () => setLiveConnected(true));
    es.onerror = () => setLiveConnected(false);

    es.addEventListener("nuevo_mensaje", (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as {
          conversacion_id: number;
          mensaje: MensajeChat;
        };
        if (payload.conversacion_id === selectedIdRef.current) {
          setMensajes((prev) =>
            prev.some((m) => m.id === payload.mensaje.id)
              ? prev
              : [...prev, payload.mensaje],
          );
          if (payload.mensaje.remitente_id !== user?.id) {
            void cargarMensajes(payload.conversacion_id, true);
          }
        }
        void cargarConversaciones(true);
      } catch {
        // Ignorar payload malformado
      }
    });

    es.addEventListener("estado_actualizado", (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as {
          conversacion_id: number;
          estado: EstadoConversacion;
        };
        if (payload.conversacion_id === selectedIdRef.current) {
          setConversacionActiva((prev) =>
            prev ? { ...prev, estado: payload.estado } : prev,
          );
        }
        void cargarConversaciones(true);
      } catch {
        // Ignorar
      }
    });

    return () => {
      es.close();
      setLiveConnected(false);
    };
  }, [user?.id, cargarConversaciones, cargarMensajes]);

  const handleArchivoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");
    const file = e.target.files?.[0];
    if (!file) {
      setArchivo(null);
      return;
    }
    const lower = file.name.toLowerCase();
    if (!ALLOWED_EXT.some((ext) => lower.endsWith(ext))) {
      setError("Solo se permiten imágenes PNG/JPG/WEBP o documentos PDF.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("El archivo supera el tamaño máximo de 10 MB.");
      e.target.value = "";
      return;
    }
    setArchivo(file);
  };

  const handleEnviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    const contenidoLimpio = texto.trim();
    if (!contenidoLimpio && !archivo) {
      setError("Escribí un mensaje o adjuntá una imagen/PDF.");
      return;
    }

    setError("");
    setSending(true);
    try {
      if (modoNueva || !selectedId) {
        const asuntoLimpio = nuevoAsunto.trim() || "Consulta general al CIT";
        const res = await createConversacion({
          tipo: nuevoTipo,
          referencia_id: nuevoRefId,
          asunto: asuntoLimpio,
          contenido: contenidoLimpio,
          archivo,
        });
        const newId = res.data.conversacion.id;
        setModoNueva(false);
        setSelectedId(newId);
        setSearchParams({ conversacion: String(newId) });
        setTexto("");
        setArchivo(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        await cargarConversaciones(true);
        await cargarMensajes(newId, false);
      } else {
        const res = await sendMensaje(selectedId, contenidoLimpio, archivo);
        setMensajes((prev) =>
          prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data],
        );
        setTexto("");
        setArchivo(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        void cargarConversaciones(true);
      }
    } catch (err) {
      setError(getApiError(err, "No se pudo enviar el mensaje."));
    } finally {
      setSending(false);
    }
  };

  const handleToggleEstado = async () => {
    if (!conversacionActiva || !isCIT) return;
    const siguiente: EstadoConversacion =
      conversacionActiva.estado === "ABIERTA" ? "CERRADA" : "ABIERTA";
    setUpdatingEstado(true);
    setError("");
    try {
      await updateEstadoConversacion(conversacionActiva.id, siguiente);
      setConversacionActiva((prev) =>
        prev ? { ...prev, estado: siguiente } : prev,
      );
      void cargarConversaciones(true);
    } catch (err) {
      setError(getApiError(err, "No se pudo cambiar el estado de la consulta."));
    } finally {
      setUpdatingEstado(false);
    }
  };

  const abrirNuevaConsulta = () => {
    setSelectedId(null);
    setModoNueva(true);
    setNuevoTipo("GENERAL");
    setNuevoRefId(null);
    setNuevoAsunto("");
    setTexto("");
    setArchivo(null);
    setError("");
    setSearchParams({});
  };

  const totalUnread = useMemo(
    () => conversaciones.reduce((acc, c) => acc + (c.unreadCount || 0), 0),
    [conversaciones],
  );

  const mostrarListaEnMovil = !selectedId && !modoNueva;

  return (
    <div className="space-y-5">
      <PageHeader
        title={isCIT ? "Bandeja de Consultas" : "Consultas con el CIT"}
        subtitle={
          isCIT
            ? "Respondé en tiempo real las consultas de productores sobre servicios STAN y capacitaciones."
            : "Chateá directamente con el equipo del CIT Formosa y adjuntá fotos o documentos sin salir de la plataforma."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={liveConnected ? "success" : "neutral"}>
              {liveConnected ? "● En vivo" : "○ Conectando…"}
            </Badge>
            {!isCIT && (
              <Button type="button" size="sm" onClick={abrirNuevaConsulta}>
                + Nueva consulta
              </Button>
            )}
          </div>
        }
      />

      {error && (
        <Alert variant="error" onDismiss={() => setError("")}>
          {error}
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Columna izquierda: Lista de conversaciones */}
        <div
          className={`space-y-3 lg:col-span-4 ${
            mostrarListaEnMovil ? "block" : "hidden lg:block"
          }`}
        >
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-gh-muted">
                Conversaciones ({conversaciones.length})
              </span>
              {totalUnread > 0 && (
                <Badge variant="success">{totalUnread} sin leer</Badge>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Filtrar por estado de consulta"
                value={estadoFilter}
                onChange={(e) =>
                  setEstadoFilter(e.target.value as "" | EstadoConversacion)
                }
                className="input-base py-1.5 text-xs"
              >
                <option value="">Todos los estados</option>
                <option value="ABIERTA">Abiertas</option>
                <option value="CERRADA">Cerradas</option>
              </select>

              <select
                aria-label="Filtrar por tipo de consulta"
                value={tipoFilter}
                onChange={(e) =>
                  setTipoFilter(e.target.value as "" | TipoConversacion)
                }
                className="input-base py-1.5 text-xs"
              >
                <option value="">Todos los temas</option>
                <option value="SERVICIO">Servicios</option>
                <option value="CAPACITACION">Capacitaciones</option>
                <option value="GENERAL">Generales</option>
              </select>
            </div>

            {loadingList ? (
              <div className="space-y-2" aria-busy="true">
                <Skeleton className="h-16 w-full rounded-lg" />
                <Skeleton className="h-16 w-full rounded-lg" />
              </div>
            ) : conversaciones.length === 0 ? (
              <p className="py-6 text-center text-xs text-gh-muted">
                {isCIT
                  ? "Todavía no hay consultas de productores."
                  : "Aún no iniciaste ninguna consulta. Tocá '+ Nueva consulta' para escribirnos."}
              </p>
            ) : (
              <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
                {conversaciones.map((conv) => {
                  const activa = conv.id === selectedId && !modoNueva;
                  const productorNombre = conv.Usuario
                    ? obtenerNombreVisible({
                        nombre: conv.Usuario.Profile?.first_name,
                        apellido: conv.Usuario.Profile?.last_name,
                        username: conv.Usuario.username,
                      })
                    : `Usuario #${conv.usuario_id}`;

                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => {
                        setModoNueva(false);
                        setSelectedId(conv.id);
                        setSearchParams({ conversacion: String(conv.id) });
                      }}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        activa
                          ? "border-cit-accent bg-cit-forest/40"
                          : "border-gh-border bg-gh-canvas hover:border-cit-forest-border"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="line-clamp-1 text-sm font-semibold text-gh-text">
                          {conv.asunto}
                        </p>
                        {conv.unreadCount > 0 && (
                          <span className="shrink-0 rounded-full bg-cit-accent px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge variant="info">{etiquetaTipo(conv.tipo)}</Badge>
                        {conv.estado === "CERRADA" && (
                          <Badge variant="neutral">Cerrada</Badge>
                        )}
                        {isCIT && (
                          <span className="truncate text-[11px] text-gh-muted">
                            · {productorNombre}
                          </span>
                        )}
                      </div>

                      {conv.ultimoMensaje && (
                        <p className="mt-1.5 line-clamp-1 text-xs text-gh-muted">
                          {conv.ultimoMensaje.contenido}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* Columna derecha: Hilo de mensajes o compositor de nueva consulta */}
        <div
          className={`lg:col-span-8 ${
            !mostrarListaEnMovil ? "block" : "hidden lg:block"
          }`}
        >
          {modoNueva ? (
            <Card className="space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-gh-border pb-3">
                <div>
                  <h2 className="text-base font-bold text-gh-text">
                    Nueva consulta al CIT Formosa
                  </h2>
                  <p className="text-xs text-gh-muted">
                    Escribí tu duda y adjuntá fotos o PDFs si necesitás mostrar una muestra o documento.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setModoNueva(false)}
                >
                  ← Volver
                </Button>
              </div>

              <form onSubmit={handleEnviar} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="chat-tipo"
                      className="mb-1 block text-xs font-medium text-gh-muted"
                    >
                      Tema
                    </label>
                    <select
                      id="chat-tipo"
                      value={nuevoTipo}
                      onChange={(e) =>
                        setNuevoTipo(e.target.value as TipoConversacion)
                      }
                      className="input-base text-sm"
                    >
                      <option value="GENERAL">Consulta general</option>
                      <option value="SERVICIO">Servicio STAN</option>
                      <option value="CAPACITACION">Capacitación / Jornada</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="chat-asunto"
                      className="mb-1 block text-xs font-medium text-gh-muted"
                    >
                      Asunto *
                    </label>
                    <input
                      id="chat-asunto"
                      type="text"
                      required
                      maxLength={200}
                      placeholder="Ej.: Consulta sobre muestra de Brucelosis"
                      value={nuevoAsunto}
                      onChange={(e) => setNuevoAsunto(e.target.value)}
                      className="input-base text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="chat-mensaje-inicial"
                    className="mb-1 block text-xs font-medium text-gh-muted"
                  >
                    Mensaje *
                  </label>
                  <textarea
                    id="chat-mensaje-inicial"
                    rows={4}
                    placeholder="Contanos en qué podemos ayudarte…"
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    className="input-base text-sm"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,image/png,image/jpeg,application/pdf"
                      onChange={handleArchivoChange}
                      className="text-xs text-gh-muted file:mr-2 file:rounded-md file:border file:border-gh-border file:bg-gh-elevated file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-gh-text hover:file:bg-gh-border"
                    />
                    {archivo && (
                      <button
                        type="button"
                        onClick={() => {
                          setArchivo(null);
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        className="text-xs text-status-danger hover:underline"
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                  <Button type="submit" loading={sending}>
                    {sending ? "Enviando…" : "Enviar consulta"}
                  </Button>
                </div>
              </form>
            </Card>
          ) : !selectedId || !conversacionActiva ? (
            <Card>
              <EmptyState
                title="Seleccioná una conversación"
                description={
                  isCIT
                    ? "Elegí una consulta de la lista izquierda para ver el historial y responder al productor en tiempo real."
                    : "Elegí una de tus consultas o iniciá una nueva para chatear con el CIT Formosa."
                }
                action={
                  !isCIT ? (
                    <Button type="button" onClick={abrirNuevaConsulta}>
                      + Iniciar consulta
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <div className="flex h-[70vh] min-h-[520px] max-h-[680px] flex-col overflow-hidden rounded-lg border border-gh-border bg-gh-surface text-gh-text">
              {/* Cabecera del hilo */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-gh-border px-4 py-3">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(null);
                      setSearchParams({});
                    }}
                    className="rounded-md border border-gh-border px-2 py-1 text-xs text-gh-muted hover:text-gh-text lg:hidden"
                  >
                    ← Lista
                  </button>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="truncate text-sm font-bold text-gh-text">
                        {conversacionActiva.asunto}
                      </h2>
                      <Badge variant="info">
                        {etiquetaTipo(conversacionActiva.tipo)}
                      </Badge>
                      <Badge
                        variant={
                          conversacionActiva.estado === "ABIERTA"
                            ? "success"
                            : "neutral"
                        }
                      >
                        {conversacionActiva.estado === "ABIERTA"
                          ? "Abierta"
                          : "Cerrada"}
                      </Badge>
                    </div>
                    {isCIT && conversacionActiva.Usuario && (
                      <p className="text-xs text-gh-muted">
                        Productor:{" "}
                        {obtenerNombreVisible({
                          nombre: conversacionActiva.Usuario.Profile?.first_name,
                          apellido: conversacionActiva.Usuario.Profile?.last_name,
                          username: conversacionActiva.Usuario.username,
                        })}
                        {conversacionActiva.Usuario.Profile?.localidad
                          ? ` · ${conversacionActiva.Usuario.Profile.localidad}`
                          : ""}
                      </p>
                    )}
                  </div>
                </div>

                {isCIT && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={updatingEstado}
                    onClick={() => void handleToggleEstado()}
                  >
                    {conversacionActiva.estado === "ABIERTA"
                      ? "Cerrar consulta"
                      : "Reabrir consulta"}
                  </Button>
                )}
              </div>

              {/* Lista de mensajes */}
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
                {loadingMsgs ? (
                  <div className="space-y-3" aria-busy="true">
                    <Skeleton className="h-14 w-2/3 rounded-xl" />
                    <Skeleton className="ml-auto h-14 w-2/3 rounded-xl" />
                  </div>
                ) : mensajes.length === 0 ? (
                  <p className="py-10 text-center text-xs text-gh-muted">
                    Aún no hay mensajes en esta conversación.
                  </p>
                ) : (
                  mensajes.map((msg) => {
                    const esPropio = msg.remitente_id === user?.id;
                    const autor = msg.Remitente
                      ? obtenerNombreVisible({
                          nombre: msg.Remitente.Profile?.first_name,
                          apellido: msg.Remitente.Profile?.last_name,
                          username: msg.Remitente.username,
                        })
                      : `Usuario #${msg.remitente_id}`;

                    const esStaff = Boolean(
                      msg.Remitente?.role && msg.Remitente.role !== "user",
                    );

                    return (
                      <div
                        key={msg.id}
                        className={`flex items-end gap-2 ${
                          esPropio ? "flex-row-reverse" : "flex-row"
                        }`}
                      >
                        <ChatAvatar
                          avatarUrl={msg.Remitente?.Profile?.avatar_url}
                          nombre={msg.Remitente?.Profile?.first_name}
                          apellido={msg.Remitente?.Profile?.last_name}
                          username={msg.Remitente?.username}
                          esPersonal={esStaff}
                        />
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs sm:max-w-[72%] ${
                            esPropio
                              ? "rounded-br-sm bg-cit-accent text-white"
                              : "rounded-bl-sm border border-gh-border bg-gh-elevated text-gh-text"
                          }`}
                        >
                          <div className="mb-1 flex items-center gap-2 text-[11px] opacity-80">
                            <span className="font-semibold">{autor}</span>
                            {esStaff && msg.Remitente?.role && (
                              <span className="rounded bg-black/20 px-1.5 py-0.5 text-[10px]">
                                {labelDeRol(msg.Remitente.role)}
                              </span>
                            )}
                          </div>

                          {msg.contenido && (
                            <p className="whitespace-pre-line break-words leading-relaxed">
                              {renderTextoConEnlaces(msg.contenido, esPropio)}
                            </p>
                          )}

                          <MensajeAdjunto
                            mensaje={msg}
                            onPreviewDocumento={(endpoint, fileName) =>
                              setDocPreview({ endpoint, fileName })
                            }
                          />

                          <p className="mt-1 text-right text-[10px] opacity-70">
                            {formatearFecha(msg.createdAt)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {/* Caja de envío o aviso de consulta cerrada */}
              {conversacionActiva.estado === "CERRADA" ? (
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-gh-border bg-gh-canvas/70 px-4 py-3 text-xs text-gh-muted">
                  <span>
                    🔒 Esta consulta fue cerrada y ya no admite nuevos mensajes.
                  </span>
                  {!isCIT && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={abrirNuevaConsulta}
                    >
                      + Nueva consulta
                    </Button>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={handleEnviar}
                  className="shrink-0 border-t border-gh-border bg-gh-canvas/60 p-3"
                >
                  {archivo && (
                    <div className="mb-2 flex items-center justify-between rounded-md border border-cit-accent/40 bg-cit-accent/10 px-2.5 py-1 text-xs">
                      <span className="truncate text-cit-accent-emphasis">
                        📎 {archivo.name} ({Math.round(archivo.size / 1024)} KB)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setArchivo(null);
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        className="ml-2 font-semibold text-status-danger hover:underline"
                      >
                        Quitar
                      </button>
                    </div>
                  )}

                  <div className="flex items-end gap-2">
                    <label
                      title="Adjuntar foto o PDF (máx. 5 MB)"
                      className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-md border border-gh-border bg-gh-elevated text-base hover:border-cit-accent-emphasis"
                    >
                      <span aria-hidden="true">📎</span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        aria-label="Adjuntar archivo al mensaje"
                        accept=".pdf,.png,.jpg,.jpeg,image/png,image/jpeg,application/pdf"
                        onChange={handleArchivoChange}
                        className="hidden"
                      />
                    </label>

                    <textarea
                      rows={1}
                      aria-label="Escribir mensaje"
                      placeholder="Escribí tu mensaje… (Enter para enviar)"
                      value={texto}
                      onChange={(e) => setTexto(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          e.currentTarget.form?.requestSubmit();
                        }
                      }}
                      className="input-base min-h-[40px] max-h-28 flex-1 resize-none py-2 text-sm"
                    />

                    <Button type="submit" loading={sending} className="h-10 shrink-0">
                      Enviar
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      <DocumentPreviewModal
        open={Boolean(docPreview)}
        onClose={() => setDocPreview(null)}
        title={docPreview?.fileName || "Vista previa de archivo"}
        endpoint={docPreview?.endpoint ?? null}
        fileName={docPreview?.fileName ?? null}
      />
    </div>
  );
}
