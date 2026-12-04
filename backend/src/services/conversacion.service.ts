import { promises as fsPromises } from "node:fs";
import path from "node:path";
import { fileTypeFromBuffer } from "file-type";
import { Op } from "sequelize";
import { ROL, type Rol } from "../constants/roles.js";
import {
    conflictError,
    forbiddenError,
    notFoundError,
    validationError,
} from "../errors/AppError.js";
import {
    ESTADOS_CONVERSACION,
    TIPOS_CONVERSACION,
    type EstadoConversacion,
    type TipoConversacion,
} from "../models/conversacion.model.js";
import {
    Conversacion,
    Mensaje,
    Profile,
    User,
} from "../models/index.js";
import * as chatRealtime from "./chatRealtime.service.js";
import * as notificacionService from "./notificacion.service.js";
import * as storageService from "./storage.service.js";

const ALLOWED_EXTENSIONS = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp"]);
const ALLOWED_MIMES = new Set([
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/webp",
]);
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

const esPersonalCIT = (role?: string): boolean =>
    role === ROL.CIT || role === ROL.ADMIN;

const safeUnlink = async (filePath?: string): Promise<void> => {
    if (!filePath) return;
    try {
        await fsPromises.unlink(filePath);
    } catch {
        // Ignorar
    }
};

const validarYGuardarAdjunto = async (
    file: Express.Multer.File,
): Promise<{ archivoUrl: string; archivoNombre: string; archivoTipo: string }> => {
    const originalName = path.basename(file.originalname || "adjunto");
    const ext = path.extname(originalName).toLowerCase();

    if (!ALLOWED_EXTENSIONS.has(ext)) {
        await safeUnlink(file.path);
        throw validationError(
            "Formato de archivo no permitido. Solo se aceptan documentos PDF o imágenes PNG/JPG.",
        );
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
        await safeUnlink(file.path);
        throw validationError(
            "El archivo adjunto no puede estar vacío ni superar los 5 MB.",
        );
    }

    const buffer = await fsPromises.readFile(file.path);
    const detected = await fileTypeFromBuffer(buffer);
    const head = buffer.subarray(0, 1024).toString("latin1");
    const esEjecutableOScript =
        (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) ||
        (buffer.length >= 4 && buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) ||
        /<script[\s>]/i.test(head);

    const esPdfPorCabecera = buffer.length >= 4 && head.includes("%PDF-");
    const mimeReportado = (file.mimetype || "").toLowerCase();
    const mimeReportadoOk =
        !mimeReportado ||
        mimeReportado === "application/octet-stream" ||
        ALLOWED_MIMES.has(mimeReportado) ||
        mimeReportado === "application/x-pdf" ||
        mimeReportado === "image/jpg" ||
        mimeReportado === "image/x-png" ||
        mimeReportado === "image/pjpeg";

    const mimeValido =
        !esEjecutableOScript &&
        ((detected && ALLOWED_MIMES.has(detected.mime)) ||
            (ext === ".pdf" && (esPdfPorCabecera || mimeReportadoOk)) ||
            (ext !== ".pdf" && mimeReportadoOk));

    if (!mimeValido) {
        await safeUnlink(file.path);
        throw validationError(
            "El contenido del archivo no corresponde a un PDF o imagen PNG/JPG/WEBP válida.",
        );
    }

    const resolvedMime =
        detected?.mime ||
        (ext === ".pdf"
            ? "application/pdf"
            : ext === ".png"
              ? "image/png"
              : ext === ".webp"
                ? "image/webp"
                : "image/jpeg");
    const safeStoredFilename = path.basename(file.filename);

    await storageService.storeUploadedFile(file.path, safeStoredFilename, resolvedMime);

    return {
        archivoUrl: safeStoredFilename,
        archivoNombre: originalName.slice(0, 255),
        archivoTipo: resolvedMime,
    };
};

const userInclude = (as: "Usuario" | "Remitente") => ({
    model: User,
    as,
    attributes: ["id", "username", "email", "role"],
    include: [{ model: Profile, as: "Profile" }],
});

const serializeMensaje = (m: Mensaje) => ({
    id: m.id,
    conversacion_id: m.conversacion_id,
    remitente_id: m.remitente_id,
    contenido: m.contenido,
    archivo_url: m.archivo_url ? `/api/mensajes/${m.id}/archivo` : null,
    archivo_nombre: m.archivo_nombre ?? null,
    archivo_tipo: m.archivo_tipo ?? null,
    leido: m.leido,
    createdAt: m.createdAt,
    Remitente: m.Remitente
        ? {
              id: m.Remitente.id,
              username: m.Remitente.username,
              email: m.Remitente.email,
              role: m.Remitente.role,
              Profile: m.Remitente.Profile ?? null,
          }
        : undefined,
});

export const list = async (
    user: { id: number; role: Rol },
    filters: { estado?: string; tipo?: string } = {},
) => {
    const where: Record<string, unknown> = {};
    if (!esPersonalCIT(user.role)) {
        where.usuario_id = user.id;
    }

    const estadoUpper = filters.estado?.trim().toUpperCase();
    if (
        estadoUpper &&
        ESTADOS_CONVERSACION.includes(estadoUpper as EstadoConversacion)
    ) {
        where.estado = estadoUpper;
    }

    const tipoUpper = filters.tipo?.trim().toUpperCase();
    if (tipoUpper && TIPOS_CONVERSACION.includes(tipoUpper as TipoConversacion)) {
        where.tipo = tipoUpper;
    }

    const conversaciones = await Conversacion.findAll({
        where,
        include: [userInclude("Usuario")],
        order: [["ultimo_mensaje_at", "DESC"]],
    });

    const ids = conversaciones.map((c) => c.id);
    if (ids.length === 0) {
        return { totalUnread: 0, data: [] };
    }

    const allMsgs = await Mensaje.findAll({
        where: { conversacion_id: { [Op.in]: ids } },
        order: [["createdAt", "DESC"]],
    });

    const unreadByConv = new Map<number, number>();
    const lastMsgByConv = new Map<number, Mensaje>();

    for (const msg of allMsgs) {
        if (!lastMsgByConv.has(msg.conversacion_id)) {
            lastMsgByConv.set(msg.conversacion_id, msg);
        }
        if (!msg.leido && msg.remitente_id !== user.id) {
            unreadByConv.set(
                msg.conversacion_id,
                (unreadByConv.get(msg.conversacion_id) ?? 0) + 1,
            );
        }
    }

    let totalUnread = 0;
    const data = conversaciones.map((conv) => {
        const unreadCount = unreadByConv.get(conv.id) ?? 0;
        totalUnread += unreadCount;
        const ultimo = lastMsgByConv.get(conv.id);
        return {
            id: conv.id,
            usuario_id: conv.usuario_id,
            tipo: conv.tipo,
            referencia_id: conv.referencia_id,
            asunto: conv.asunto,
            estado: conv.estado,
            ultimo_mensaje_at: conv.ultimo_mensaje_at,
            createdAt: conv.createdAt,
            Usuario: conv.Usuario ?? undefined,
            unreadCount,
            ultimoMensaje: ultimo
                ? {
                      id: ultimo.id,
                      contenido:
                          ultimo.contenido ||
                          (ultimo.archivo_nombre
                              ? `📎 ${ultimo.archivo_nombre}`
                              : ""),
                      remitente_id: ultimo.remitente_id,
                      createdAt: ultimo.createdAt,
                  }
                : null,
        };
    });

    return { totalUnread, data };
};

export const createOrReuse = async (
    user: { id: number; role: Rol },
    input: {
        tipo?: string;
        referencia_id?: number | string | null;
        asunto?: string;
        contenido?: string;
    },
    file?: Express.Multer.File | null,
) => {
    const tipoRaw = (input.tipo ?? "GENERAL").trim().toUpperCase() as TipoConversacion;
    const tipo: TipoConversacion = TIPOS_CONVERSACION.includes(tipoRaw)
        ? tipoRaw
        : "GENERAL";

    const refNum =
        input.referencia_id !== undefined &&
        input.referencia_id !== null &&
        String(input.referencia_id).trim() !== ""
            ? Number(input.referencia_id)
            : null;
    const referencia_id =
        refNum !== null && Number.isInteger(refNum) && refNum > 0 ? refNum : null;

    const asunto = input.asunto?.trim().slice(0, 200) || "Consulta general al CIT";
    const contenido = input.contenido?.trim() ?? "";

    if (!contenido && !file) {
        throw validationError(
            "Escribí un mensaje o adjuntá una imagen/PDF para iniciar la consulta.",
        );
    }

    let conversacion: Conversacion | null = null;
    if (tipo !== "GENERAL" && referencia_id) {
        conversacion = await Conversacion.findOne({
            where: {
                usuario_id: user.id,
                tipo,
                referencia_id,
                estado: "ABIERTA",
            },
        });
    }

    if (!conversacion) {
        conversacion = await Conversacion.create({
            usuario_id: user.id,
            tipo,
            referencia_id,
            asunto,
            estado: "ABIERTA",
            ultimo_mensaje_at: new Date(),
        });
    }

    const mensaje = await sendMessage(conversacion.id, user, contenido, file);
    const fullConv = await Conversacion.findByPk(conversacion.id, {
        include: [userInclude("Usuario")],
    });

    return {
        conversacion: fullConv ?? conversacion,
        mensaje,
    };
};

export const getMessages = async (
    conversacionId: number,
    user: { id: number; role: Rol },
) => {
    if (!Number.isInteger(conversacionId) || conversacionId <= 0) {
        throw validationError("El identificador de la conversación no es válido.");
    }

    const conversacion = await Conversacion.findByPk(conversacionId, {
        include: [userInclude("Usuario")],
    });
    if (!conversacion) {
        throw notFoundError("Conversación no encontrada.");
    }

    if (!esPersonalCIT(user.role) && conversacion.usuario_id !== user.id) {
        throw forbiddenError("No tienes permisos para ver esta conversación.");
    }

    await Mensaje.update(
        { leido: true },
        {
            where: {
                conversacion_id: conversacionId,
                remitente_id: { [Op.ne]: user.id },
                leido: false,
            },
        },
    );

    const mensajes = await Mensaje.findAll({
        where: { conversacion_id: conversacionId },
        include: [userInclude("Remitente")],
        order: [["createdAt", "ASC"]],
    });

    return {
        conversacion,
        mensajes: mensajes.map(serializeMensaje),
    };
};

export const sendMessage = async (
    conversacionId: number,
    user: { id: number; role: Rol },
    rawContenido?: string,
    file?: Express.Multer.File | null,
) => {
    if (!Number.isInteger(conversacionId) || conversacionId <= 0) {
        if (file) await safeUnlink(file.path);
        throw validationError("El identificador de la conversación no es válido.");
    }

    const conversacion = await Conversacion.findByPk(conversacionId);
    if (!conversacion) {
        if (file) await safeUnlink(file.path);
        throw notFoundError("Conversación no encontrada.");
    }

    if (!esPersonalCIT(user.role) && conversacion.usuario_id !== user.id) {
        if (file) await safeUnlink(file.path);
        throw forbiddenError("No tienes permisos para escribir en esta conversación.");
    }

    if (conversacion.estado === "CERRADA") {
        if (file) await safeUnlink(file.path);
        throw conflictError(
            "Esta consulta fue cerrada y ya no admite nuevos mensajes.",
        );
    }

    const contenido = String(rawContenido ?? "").trim();
    if (!contenido && !file) {
        throw validationError("Debés escribir un mensaje o adjuntar un archivo.");
    }

    let adjunto: {
        archivoUrl: string;
        archivoNombre: string;
        archivoTipo: string;
    } | null = null;

    if (file) {
        adjunto = await validarYGuardarAdjunto(file);
    }

    const creado = await Mensaje.create({
        conversacion_id: conversacionId,
        remitente_id: user.id,
        contenido,
        archivo_url: adjunto?.archivoUrl ?? null,
        archivo_nombre: adjunto?.archivoNombre ?? null,
        archivo_tipo: adjunto?.archivoTipo ?? null,
        leido: false,
    });

    const ahora = new Date();
    await conversacion.update({
        ultimo_mensaje_at: ahora,
    });

    const completo =
        (await Mensaje.findByPk(creado.id, {
            include: [userInclude("Remitente")],
        })) ?? creado;

    const serialized = serializeMensaje(completo);

    chatRealtime.emitToConversationParticipants(
        conversacion.usuario_id,
        "nuevo_mensaje",
        {
            conversacion_id: conversacionId,
            asunto: conversacion.asunto,
            mensaje: serialized,
        },
    );

    const preview =
        contenido.slice(0, 140) ||
        (adjunto ? `Adjuntó el archivo ${adjunto.archivoNombre}` : "Nuevo mensaje");

    if (esPersonalCIT(user.role) && conversacion.usuario_id !== user.id) {
        void notificacionService
            .crearNotificacionParaUsuario({
                userId: conversacion.usuario_id,
                tipo: "ACTIVIDAD_USUARIO",
                titulo: `Respuesta del CIT: ${conversacion.asunto}`,
                mensaje: preview,
                enlace: `/mensajes?conversacion=${conversacionId}`,
                referencia_tipo: "sistema",
                referencia_id: conversacionId,
            })
            .catch(() => {});
    } else if (!esPersonalCIT(user.role)) {
        void notificacionService
            .notificarAPersonalCIT({
                tipo: "ACTIVIDAD_USUARIO",
                titulo: `Consulta de productor: ${conversacion.asunto}`,
                mensaje: preview,
                enlace: `/mensajes?conversacion=${conversacionId}`,
                referencia_tipo: "sistema",
                referencia_id: conversacionId,
                excludeUserId: user.id,
            })
            .catch(() => {});
    }

    return serialized;
};

export const updateEstado = async (
    conversacionId: number,
    nuevoEstado: unknown,
    user: { id: number; role: Rol },
) => {
    if (!Number.isInteger(conversacionId) || conversacionId <= 0) {
        throw validationError("El identificador de la conversación no es válido.");
    }

    const estadoUpper =
        typeof nuevoEstado === "string"
            ? (nuevoEstado.trim().toUpperCase() as EstadoConversacion)
            : ("" as EstadoConversacion);

    if (!ESTADOS_CONVERSACION.includes(estadoUpper)) {
        throw validationError("El estado debe ser ABIERTA o CERRADA.");
    }

    const conversacion = await Conversacion.findByPk(conversacionId, {
        include: [userInclude("Usuario")],
    });
    if (!conversacion) {
        throw notFoundError("Conversación no encontrada.");
    }

    if (!esPersonalCIT(user.role) && conversacion.usuario_id !== user.id) {
        throw forbiddenError("No tienes permisos para modificar esta conversación.");
    }

    await conversacion.update({ estado: estadoUpper });

    chatRealtime.emitToConversationParticipants(
        conversacion.usuario_id,
        "estado_actualizado",
        {
            conversacion_id: conversacionId,
            estado: estadoUpper,
        },
    );

    return conversacion;
};

export const getMensajeArchivo = async (
    mensajeId: number,
    user: { id: number; role: Rol },
) => {
    if (!Number.isInteger(mensajeId) || mensajeId <= 0) {
        throw validationError("Identificador de mensaje inválido.");
    }

    const mensaje = await Mensaje.findByPk(mensajeId, {
        include: [{ model: Conversacion, as: "Conversacion" }],
    });
    if (!mensaje || !mensaje.archivo_url || !mensaje.Conversacion) {
        throw notFoundError("Archivo adjunto no encontrado.");
    }

    if (
        !esPersonalCIT(user.role) &&
        mensaje.Conversacion.usuario_id !== user.id
    ) {
        throw forbiddenError("No tienes permisos para acceder a este archivo.");
    }

    const stored = await storageService.readStoredFile(mensaje.archivo_url);
    if (!stored) {
        throw notFoundError("El archivo adjunto no está disponible en el servidor.");
    }

    return {
        buffer: stored.buffer,
        contentType: mensaje.archivo_tipo || stored.contentType,
        filename: mensaje.archivo_nombre || path.basename(mensaje.archivo_url),
    };
};
