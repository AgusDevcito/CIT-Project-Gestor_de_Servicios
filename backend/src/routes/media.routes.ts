import { promises as fsPromises } from "node:fs";
import path from "node:path";
import { Router, type Request, type Response } from "express";
import { fileTypeFromBuffer } from "file-type";
import { validationError } from "../errors/AppError.js";
import { uploadDocument } from "../helpers/upload.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import * as storageService from "../services/storage.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const ALLOWED_IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const ALLOWED_IMAGE_MIMES = new Set([
    "image/png",
    "image/jpeg",
    "image/webp",
]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const safeUnlink = async (filePath?: string): Promise<void> => {
    if (!filePath) return;
    try {
        await fsPromises.unlink(filePath);
    } catch {
        // Ignorar
    }
};

export const mediaRouter = Router();

// Subida autenticada de imágenes (foto de perfil, servicios, portadas de capacitaciones)
mediaRouter.post(
    "/media/imagen",
    requireAuth,
    uploadDocument.single("imagen"),
    asyncHandler(async (req: Request, res: Response) => {
        const file = req.file;
        if (!file) {
            throw validationError("Debés seleccionar una imagen (PNG, JPG o WEBP).");
        }

        const originalName = path.basename(file.originalname || "imagen.png");
        const ext = path.extname(originalName).toLowerCase();

        if (!ALLOWED_IMAGE_EXT.has(ext)) {
            await safeUnlink(file.path);
            throw validationError(
                "Formato no permitido. Solo se aceptan imágenes PNG, JPG o WEBP.",
            );
        }

        if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
            await safeUnlink(file.path);
            throw validationError(
                "La imagen no puede estar vacía ni superar los 5 MB.",
            );
        }

        const buffer = await fsPromises.readFile(file.path);
        const detected = await fileTypeFromBuffer(buffer);
        const head = buffer.subarray(0, 512).toString("latin1");
        const esEjecutableOScript =
            (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) ||
            /<script[\s>]/i.test(head);
        const mimeReportado = (file.mimetype || "").toLowerCase();
        const resolvedMime =
            (detected && ALLOWED_IMAGE_MIMES.has(detected.mime)
                ? detected.mime
                : null) ||
            (ALLOWED_IMAGE_MIMES.has(mimeReportado)
                ? mimeReportado
                : ext === ".png"
                  ? "image/png"
                  : ext === ".webp"
                    ? "image/webp"
                    : "image/jpeg");

        if (esEjecutableOScript) {
            await safeUnlink(file.path);
            throw validationError(
                "El archivo seleccionado no es una imagen PNG, JPG o WEBP válida.",
            );
        }

        const safeFilename = path.basename(file.filename);
        await storageService.storeUploadedFile(
            file.path,
            safeFilename,
            resolvedMime,
        );

        const baseUrl = `${req.protocol}://${req.get("host")}`;
        const url = `${baseUrl}/api/media/${safeFilename}`;

        res.status(201).json({
            msg: "Imagen subida correctamente.",
            url,
            filename: safeFilename,
        });
    }),
);

// Lectura pública controlada solo para imágenes (bloquea PDFs u otros documentos privados)
mediaRouter.get(
    "/media/:filename",
    asyncHandler(async (req: Request, res: Response) => {
        const safeFilename = path.basename(String(req.params.filename || ""));
        const ext = path.extname(safeFilename).toLowerCase();

        if (!safeFilename || !ALLOWED_IMAGE_EXT.has(ext)) {
            res.status(404).json({ msg: "Imagen no encontrada." });
            return;
        }

        const stored = await storageService.readStoredFile(safeFilename);
        if (!stored) {
            res.status(404).json({ msg: "Imagen no encontrada." });
            return;
        }

        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "public, max-age=86400");
        res.setHeader("Content-Type", stored.contentType);
        res.send(stored.buffer);
    }),
);
