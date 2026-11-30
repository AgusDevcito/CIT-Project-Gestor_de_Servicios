import nodemailer from "nodemailer";
import { env } from "../config/env.js";
import OutboxNotification from "../models/outboxNotification.model.js";
import * as outboxRepo from "../repositories/outbox.repository.js";

// Reuse transporter configuration similar to utils/mail.ts
const transporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT) || 587,
    secure: env.db.ssl || (process.env.EMAIL_SECURE === "true"),
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
    },
});

const MAX_ATTEMPTS = 3;

export const processOutbox = async (): Promise<void> => {
    const pending = await outboxRepo.findPending();
    for (const notification of pending) {
        // Las notificaciones WhatsApp se despachan por whatsapp.provider.ts
        if (notification.recipient.startsWith("whatsapp:")) {
            continue;
        }
        // Si no hay SMTP configurado en el entorno local, omitir sin marcar error
        if (!process.env.EMAIL_HOST) {
            continue;
        }
        try {
            await transporter.sendMail({
                from: process.env.EMAIL_FROM ?? "Gestor de Servicios <no-reply@example.com>",
                to: notification.recipient,
                subject: notification.subject,
                text: notification.body,
            });
            await outboxRepo.markSent(notification.id);
        } catch (err) {
            console.error(`Error enviando notificación Outbox #${notification.id}:`, err);
            const attempts = (notification.attempts ?? 0) + 1;
            if (attempts >= MAX_ATTEMPTS) {
                await outboxRepo.markFailed(notification.id);
            } else {
                await OutboxNotification.update({ attempts }, { where: { id: notification.id } });
            }
        }
    }
};

export const startOutboxWorker = (intervalMs = 60_000): (() => void) => {
    const timer = setInterval(() => {
        processOutbox().catch((err) => {
            console.error("Error en el worker Outbox:", err);
        });
    }, intervalMs);

    timer.unref?.();

    return () => {
        clearInterval(timer);
    };
};

// Si se ejecuta como proceso independiente, iniciar el bucle
if (import.meta?.url === `file://${process.argv[1]}`) {
    startOutboxWorker();
}
