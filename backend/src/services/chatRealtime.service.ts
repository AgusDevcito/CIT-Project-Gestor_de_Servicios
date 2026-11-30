import type { Request, Response } from "express";
import { ROL, type Rol } from "../constants/roles.js";

interface SseClient {
    res: Response;
    userId: number;
    role: Rol;
    heartbeat: NodeJS.Timeout;
}

const clients = new Set<SseClient>();

const writeEvent = (res: Response, eventName: string, payload: unknown): void => {
    try {
        res.write(`event: ${eventName}\n`);
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {
        // Cliente desconectado
    }
};

export const registerChatSseClient = (
    req: Request,
    res: Response,
    user: { id: number; role: Rol },
): void => {
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    writeEvent(res, "connected", { ok: true, userId: user.id });

    const heartbeat = setInterval(() => {
        try {
            res.write(": ping\n\n");
        } catch {
            // Se limpiará en close
        }
    }, 25_000);
    heartbeat.unref?.();

    const client: SseClient = {
        res,
        userId: user.id,
        role: user.role,
        heartbeat,
    };

    clients.add(client);

    req.on("close", () => {
        clearInterval(heartbeat);
        clients.delete(client);
    });
};

export const emitToConversationParticipants = (
    conversacionOwnerId: number,
    eventName: string,
    payload: unknown,
): void => {
    for (const client of clients) {
        const esStaff = client.role === ROL.CIT || client.role === ROL.ADMIN;
        if (esStaff || client.userId === conversacionOwnerId) {
            writeEvent(client.res, eventName, payload);
        }
    }
};
