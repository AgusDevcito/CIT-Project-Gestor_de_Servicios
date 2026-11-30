import type { Request, Response } from "express";
import { verifyToken } from "../helpers/jwt.js";
import { getAuthUser } from "../middlewares/auth.middleware.js";
import * as chatRealtime from "../services/chatRealtime.service.js";
import * as conversacionService from "../services/conversacion.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const streamConversaciones = (req: Request, res: Response): void => {
    const authHeader = req.headers.authorization;
    const headerToken = authHeader?.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : "";
    const queryToken =
        typeof req.query.token === "string" ? req.query.token.trim() : "";
    const token = headerToken || queryToken;

    if (!token) {
        res.status(401).json({ msg: "Se requiere un token de autenticación." });
        return;
    }

    try {
        const user = verifyToken(token);
        chatRealtime.registerChatSseClient(req, res, user);
    } catch {
        res.status(401).json({ msg: "El token es inválido o ha expirado." });
    }
};

export const listConversaciones = asyncHandler(
    async (req: Request, res: Response) => {
        const user = getAuthUser(req);
        const estado =
            typeof req.query.estado === "string" ? req.query.estado : undefined;
        const tipo =
            typeof req.query.tipo === "string" ? req.query.tipo : undefined;
        const result = await conversacionService.list(user, { estado, tipo });
        res.json(result);
    },
);

export const createConversacion = asyncHandler(
    async (req: Request, res: Response) => {
        const user = getAuthUser(req);
        const result = await conversacionService.createOrReuse(
            user,
            req.body ?? {},
            req.file ?? null,
        );
        res.status(201).json({
            msg: "Consulta iniciada correctamente.",
            data: result,
        });
    },
);

export const getMensajesConversacion = asyncHandler(
    async (req: Request, res: Response) => {
        const user = getAuthUser(req);
        const result = await conversacionService.getMessages(
            Number(req.params.id),
            user,
        );
        res.json(result);
    },
);

export const sendMensajeConversacion = asyncHandler(
    async (req: Request, res: Response) => {
        const user = getAuthUser(req);
        const data = await conversacionService.sendMessage(
            Number(req.params.id),
            user,
            req.body?.contenido,
            req.file ?? null,
        );
        res.status(201).json({ msg: "Mensaje enviado.", data });
    },
);

export const updateEstadoConversacion = asyncHandler(
    async (req: Request, res: Response) => {
        const user = getAuthUser(req);
        const data = await conversacionService.updateEstado(
            Number(req.params.id),
            req.body?.estado,
            user,
        );
        res.json({ msg: "Estado de la consulta actualizado.", data });
    },
);

export const downloadArchivoMensaje = asyncHandler(
    async (req: Request, res: Response) => {
        const user = getAuthUser(req);
        const file = await conversacionService.getMensajeArchivo(
            Number(req.params.mensajeId),
            user,
        );
        const safeName = file.filename.replace(/["\r\n]/g, "_");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Type", file.contentType);
        res.setHeader("Content-Disposition", `inline; filename="${safeName}"`);
        res.send(file.buffer);
    },
);
