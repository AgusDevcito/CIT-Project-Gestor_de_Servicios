import fs from "node:fs";
import { promises as fsPromises } from "node:fs";
import path from "node:path";

const uploadDir = path.resolve("uploads");

const getSupabaseStorageConfig = () => {
    const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "") ?? "";
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
    const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "citio-documentos";
    const enabled = Boolean(url && serviceRoleKey);
    return { enabled, url, serviceRoleKey, bucket };
};

export const isSupabaseStorageEnabled = (): boolean => getSupabaseStorageConfig().enabled;

const safeUnlink = async (filePath: string): Promise<void> => {
    try {
        await fsPromises.unlink(filePath);
    } catch {
        // Ignorar si ya fue eliminado
    }
};

/**
 * Sube un archivo previamente validado en disco temporal hacia Supabase Storage
 * (si está configurado) y elimina el archivo temporal local.
 * Si Supabase Storage no está configurado, mantiene el archivo en `uploads/` local.
 */
export const storeUploadedFile = async (
    localFilePath: string,
    storedFilename: string,
    contentType: string,
): Promise<{ driver: "supabase" | "local"; key: string }> => {
    const safeKey = path.basename(storedFilename);
    const cfg = getSupabaseStorageConfig();

    if (!cfg.enabled) {
        return { driver: "local", key: safeKey };
    }

    const buffer = await fsPromises.readFile(localFilePath);
    const endpoint = `${cfg.url}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${encodeURIComponent(safeKey)}`;

    const response = await fetch(endpoint, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${cfg.serviceRoleKey}`,
            apikey: cfg.serviceRoleKey,
            "Content-Type": contentType || "application/octet-stream",
            "x-upsert": "true",
        },
        body: buffer,
    });

    if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(
            `Error al subir archivo a Supabase Storage (${response.status}): ${detail.slice(0, 200)}`,
        );
    }

    await safeUnlink(localFilePath);
    return { driver: "supabase", key: safeKey };
};

/**
 * Descarga un archivo desde Supabase Storage (si está configurado) o desde disco local.
 */
export const readStoredFile = async (
    storedFilename: string,
): Promise<{ buffer: Buffer; contentType: string } | null> => {
    const safeKey = path.basename(storedFilename);
    const cfg = getSupabaseStorageConfig();

    if (cfg.enabled) {
        const endpoint = `${cfg.url}/storage/v1/object/authenticated/${encodeURIComponent(cfg.bucket)}/${encodeURIComponent(safeKey)}`;
        try {
            const response = await fetch(endpoint, {
                method: "GET",
                headers: {
                    Authorization: `Bearer ${cfg.serviceRoleKey}`,
                    apikey: cfg.serviceRoleKey,
                },
            });

            if (response.ok) {
                const arrayBuffer = await response.arrayBuffer();
                return {
                    buffer: Buffer.from(arrayBuffer),
                    contentType:
                        response.headers.get("content-type") || "application/octet-stream",
                };
            }
        } catch (err) {
            console.warn("Error leyendo desde Supabase Storage, intentando disco local:", err);
        }
    }

    const resolvedPath = path.resolve(uploadDir, safeKey);
    if (!resolvedPath.startsWith(uploadDir) || !fs.existsSync(resolvedPath)) {
        return null;
    }

    const buffer = await fsPromises.readFile(resolvedPath);
    const ext = path.extname(safeKey).toLowerCase();
    const contentType =
        ext === ".pdf"
            ? "application/pdf"
            : ext === ".png"
              ? "image/png"
              : ext === ".jpg" || ext === ".jpeg"
                ? "image/jpeg"
                : "application/octet-stream";

    return { buffer, contentType };
};

/**
 * Elimina un archivo en Supabase Storage (si está configurado) y/o en disco local.
 */
export const deleteStoredFile = async (storedFilename: string): Promise<void> => {
    const safeKey = path.basename(storedFilename);
    const cfg = getSupabaseStorageConfig();

    if (cfg.enabled) {
        const endpoint = `${cfg.url}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${encodeURIComponent(safeKey)}`;
        try {
            await fetch(endpoint, {
                method: "DELETE",
                headers: {
                    Authorization: `Bearer ${cfg.serviceRoleKey}`,
                    apikey: cfg.serviceRoleKey,
                },
            });
        } catch {
            // Best-effort cleanup
        }
    }

    const resolvedPath = path.resolve(uploadDir, safeKey);
    if (resolvedPath.startsWith(uploadDir)) {
        await safeUnlink(resolvedPath);
    }
};
