-- Migración 008: Datos de solicitud de inscripción a capacitaciones y flujo de aprobación (PENDIENTE / INSCRIPTO / RECHAZADO)
-- Agrega campos personales para planillas/certificados y permite gestionar solicitudes pendientes y rechazadas.

ALTER TABLE "InscripcionesCapacitaciones"
  ADD COLUMN IF NOT EXISTS "nombre_completo" VARCHAR(150),
  ADD COLUMN IF NOT EXISTS "edad" INTEGER,
  ADD COLUMN IF NOT EXISTS "correo" VARCHAR(160),
  ADD COLUMN IF NOT EXISTS "dni" VARCHAR(20);

ALTER TABLE "InscripcionesCapacitaciones"
  ALTER COLUMN "estado" SET DEFAULT 'PENDIENTE';
