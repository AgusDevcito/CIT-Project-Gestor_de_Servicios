-- Migración 009: Dictamen técnico estructurado para resultados de solicitudes de servicios
-- Permite emitir resultados técnicos con estatus sanitario/diagnóstico sin exigir PDF obligatorio.

ALTER TABLE "Solicituds"
  ADD COLUMN IF NOT EXISTS "resultado_dictamen" VARCHAR(40);
