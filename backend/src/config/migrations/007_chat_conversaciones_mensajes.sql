-- Migración 007: Módulo de Consultas / Chat en tiempo real con adjuntos

CREATE TABLE IF NOT EXISTS public."Conversaciones" (
    "id" SERIAL PRIMARY KEY,
    "usuario_id" INTEGER NOT NULL REFERENCES public."Users"("id") ON DELETE CASCADE,
    "tipo" VARCHAR(30) NOT NULL DEFAULT 'GENERAL',
    "referencia_id" INTEGER NULL,
    "asunto" VARCHAR(200) NOT NULL,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'ABIERTA',
    "ultimo_mensaje_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_conversaciones_usuario_estado"
    ON public."Conversaciones" ("usuario_id", "estado");

CREATE INDEX IF NOT EXISTS "idx_conversaciones_ultimo_mensaje"
    ON public."Conversaciones" ("ultimo_mensaje_at" DESC);

CREATE TABLE IF NOT EXISTS public."Mensajes" (
    "id" SERIAL PRIMARY KEY,
    "conversacion_id" INTEGER NOT NULL REFERENCES public."Conversaciones"("id") ON DELETE CASCADE,
    "remitente_id" INTEGER NOT NULL REFERENCES public."Users"("id") ON DELETE CASCADE,
    "contenido" TEXT NOT NULL DEFAULT '',
    "archivo_url" VARCHAR(500) NULL,
    "archivo_nombre" VARCHAR(255) NULL,
    "archivo_tipo" VARCHAR(80) NULL,
    "leido" BOOLEAN NOT NULL DEFAULT FALSE,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_mensajes_conversacion_created"
    ON public."Mensajes" ("conversacion_id", "createdAt" ASC);
