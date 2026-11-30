import { Router } from "express";
import { ROL } from "../constants/roles.js";
import {
    createConversacion,
    downloadArchivoMensaje,
    getMensajesConversacion,
    listConversaciones,
    sendMensajeConversacion,
    streamConversaciones,
    updateEstadoConversacion,
} from "../controllers/conversacion.controller.js";
import { uploadDocument } from "../helpers/upload.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { requireRole } from "../middlewares/role.middleware.js";

export const conversacionesRouter = Router();

// Tiempo real (Server-Sent Events)
conversacionesRouter.get("/conversaciones/stream", streamConversaciones);

// Bandeja y creación de consultas
conversacionesRouter.get("/conversaciones", requireAuth, listConversaciones);
conversacionesRouter.post(
    "/conversaciones",
    requireAuth,
    uploadDocument.single("archivo"),
    createConversacion,
);

// Mensajes por conversación
conversacionesRouter.get(
    "/conversaciones/:id/mensajes",
    requireAuth,
    getMensajesConversacion,
);
conversacionesRouter.post(
    "/conversaciones/:id/mensajes",
    requireAuth,
    uploadDocument.single("archivo"),
    sendMensajeConversacion,
);

// Cerrar / reabrir consulta (CIT / Admin)
conversacionesRouter.patch(
    "/conversaciones/:id/estado",
    requireAuth,
    requireRole(ROL.CIT, ROL.ADMIN),
    updateEstadoConversacion,
);

// Descarga/visualización autenticada de adjunto del chat
conversacionesRouter.get(
    "/mensajes/:mensajeId/archivo",
    requireAuth,
    downloadArchivoMensaje,
);
