-- Prevent charging the same active school enrollment twice for the same month,
-- even when a different recurrent base reservation is selected.
-- Resolve any duplicates reported below before applying the unique index.
SELECT id_inscripcion_escuela, mes, "año", COUNT(*) AS registros,
       ARRAY_AGG(uuid ORDER BY fecha_creacion) AS mensualidad_uuids,
       ARRAY_AGG(id_reserva ORDER BY fecha_creacion) AS reserva_ids
  FROM reservas_periodo
 WHERE estado = false
 GROUP BY id_inscripcion_escuela, mes, "año"
HAVING COUNT(*) > 1
 ORDER BY id_inscripcion_escuela, "año", mes;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
          FROM reservas_periodo
         WHERE estado = false
         GROUP BY id_inscripcion_escuela, mes, "año"
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Duplicate active monthly details exist for the same school enrollment and period; resolve them before applying this migration';
    END IF;
END $$;

DROP INDEX IF EXISTS uk_res_periodo_base_estudiante_periodo;
CREATE UNIQUE INDEX IF NOT EXISTS uk_res_periodo_estudiante_periodo
    ON reservas_periodo (id_inscripcion_escuela, mes, "año")
    WHERE estado = false;
