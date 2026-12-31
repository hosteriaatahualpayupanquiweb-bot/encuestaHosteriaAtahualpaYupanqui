/* ============================================================================
   ALTA REAL · Hostería Municipal Atahualpa Yupanqui (Tafí Viejo, Tucumán)
   [v2 — 31/12/2026] Requiere schema.sql v2 ya ejecutado.
   ----------------------------------------------------------------------------
   CORRE ESTE ARCHIVO DESPUÉS de schema.sql, una sola vez.
   No son datos de ejemplo: es la configuración de TU encuesta de Recepción
   (fiel al PDF ENCUESTA RECEPCION) + la frase del panel admin.

   Idempotente: UUIDs fijos + ON CONFLICT. Podés re-ejecutarlo tras editar.
   Para un NUEVO cliente: copiá este archivo, cambiá slugs/uuids/preguntas.
   ============================================================================ */

begin;

/* ---------- 1. Cliente ---------- */
insert into public.clientes (id, nombre, slug, ciudad) values
  ('c1143700-0000-4000-8000-000000000001',
   'Hostería Municipal Atahualpa Yupanqui', 'atahualpa', 'Tafí Viejo, Tucumán')
on conflict (id) do update
  set nombre = excluded.nombre, ciudad = excluded.ciudad;

/* ---------- 2. Encuesta (el token viaja en la web; rotalo si se filtra) ---------- */
insert into public.encuestas
  (id, cliente_id, nombre, slug, area, descripcion, activa, version, token_publico)
values
  ('c1143700-0000-4000-8000-000000000101',
   'c1143700-0000-4000-8000-000000000001',
   'Recepción', 'recepcion', 'recepcion',
   'Encuesta de satisfacción del área Recepción', true, 1,
   'd0c00000-0000-4000-8000-000000000001')
on conflict (id) do update
  set nombre = excluded.nombre,
      activa = excluded.activa;

-- Para rotar el token en el futuro (y actualizar js/supabase-config.js si la web
-- lo leyera fijo; hoy lo obtiene solo vía RPC encuesta_publica):
-- update public.encuestas set token_publico = gen_random_uuid() where id = 'c1143700-0000-4000-8000-000000000101';

/* ---------- 3. Secciones (orden del PDF) ---------- */
insert into public.secciones (id, encuesta_id, nombre, clave, orden) values
  ('c1143700-0000-4000-8000-000000000201', 'c1143700-0000-4000-8000-000000000101', 'Información de la estadía',             'estadia',       1),
  ('c1143700-0000-4000-8000-000000000202', 'c1143700-0000-4000-8000-000000000101', 'Evaluación del personal de recepción', 'recepcion',     2),
  ('c1143700-0000-4000-8000-000000000203', 'c1143700-0000-4000-8000-000000000101', 'Limpieza e higiene',                    'limpieza',      3),
  ('c1143700-0000-4000-8000-000000000204', 'c1143700-0000-4000-8000-000000000101', 'Gastronomía y servicio de alimentos',   'gastronomia',   4),
  ('c1143700-0000-4000-8000-000000000205', 'c1143700-0000-4000-8000-000000000101', 'Instalaciones y comodidad',             'instalaciones', 5),
  ('c1143700-0000-4000-8000-000000000206', 'c1143700-0000-4000-8000-000000000101', 'Servicios complementarios',             'servicios',     6),
  ('c1143700-0000-4000-8000-000000000207', 'c1143700-0000-4000-8000-000000000101', 'Evaluación general',                    'general',       7),
  ('c1143700-0000-4000-8000-000000000208', 'c1143700-0000-4000-8000-000000000101', 'Opiniones y sugerencias',               'opiniones',     8)
on conflict (id) do update
  set nombre = excluded.nombre, orden = excluded.orden;

/* ---------- 4. Preguntas (clave = cómo llega el dato en el JSON de la app) ---------- */
insert into public.preguntas
  (id, seccion_id, enunciado, clave, tipo, ruta, obligatoria, escala_min, escala_max, orden)
values
  /* 1 · Información de la estadía */
  ('c1143700-0000-4000-8000-000000003101', 'c1143700-0000-4000-8000-000000000201', 'Fecha de estadía',                                     'fecha',           'fecha',          'estadia.fecha',             true,  null, null, 1),
  ('c1143700-0000-4000-8000-000000003102', 'c1143700-0000-4000-8000-000000000201', 'Número de habitación',                                 'habitacion',      'texto_corto',    'estadia.habitacion',        true,  null, null, 2),
  ('c1143700-0000-4000-8000-000000003103', 'c1143700-0000-4000-8000-000000000201', '¿Es la primera vez que se hospeda en nuestro hotel?',  'primera_visita',  'seleccion_unica', 'estadia.primeraVisita',    true,  null, null, 3),
  ('c1143700-0000-4000-8000-000000003104', 'c1143700-0000-4000-8000-000000000201', '¿Cuál fue el motivo de su visita?',                    'motivo',          'seleccion_unica', 'estadia.motivo',           true,  null, null, 4),
  ('c1143700-0000-4000-8000-000000003105', 'c1143700-0000-4000-8000-000000000201', 'Otro motivo (especifique)',                            'motivo_otro',     'texto_corto',    'estadia.motivoOtro',        false, null, null, 5),

  /* 2 · Evaluación del personal de recepción */
  ('c1143700-0000-4000-8000-000000003201', 'c1143700-0000-4000-8000-000000000202', '¿Qué recepcionista lo atendió durante su estadía?',    'recepcionista',   'seleccion_unica', 'recepcionista',             true,  null, null, 1),
  ('c1143700-0000-4000-8000-000000003202', 'c1143700-0000-4000-8000-000000000202', 'Amabilidad y cordialidad del recepcionista',           'amabilidad',      'estrellas',      'estrellas.recepcion.amabilidad',     true, 1, 5, 2),
  ('c1143700-0000-4000-8000-000000003203', 'c1143700-0000-4000-8000-000000000202', 'Predisposición para ayudar',                           'predisposicion',  'estrellas',      'estrellas.recepcion.predisposicion', true, 1, 5, 3),
  ('c1143700-0000-4000-8000-000000003204', 'c1143700-0000-4000-8000-000000000202', 'Rapidez en la atención',                               'rapidez',         'estrellas',      'estrellas.recepcion.rapidez',        true, 1, 5, 4),
  ('c1143700-0000-4000-8000-000000003205', 'c1143700-0000-4000-8000-000000000202', 'Claridad de la información brindada',                  'claridad',        'estrellas',      'estrellas.recepcion.claridad',       true, 1, 5, 5),
  ('c1143700-0000-4000-8000-000000003206', 'c1143700-0000-4000-8000-000000000202', 'Presentación y profesionalismo',                       'presentacion',    'estrellas',      'estrellas.recepcion.presentacion',   true, 1, 5, 6),
  ('c1143700-0000-4000-8000-000000003207', 'c1143700-0000-4000-8000-000000000202', 'Resolución de consultas o inconvenientes',             'resolucion',      'estrellas',      'estrellas.recepcion.resolucion',     true, 1, 5, 7),

  /* 3 · Limpieza e higiene */
  ('c1143700-0000-4000-8000-000000003301', 'c1143700-0000-4000-8000-000000000203', 'Limpieza general del hotel',                           'general',        'estrellas',      'estrellas.limpieza.general',      true, 1, 5, 1),
  ('c1143700-0000-4000-8000-000000003302', 'c1143700-0000-4000-8000-000000000203', 'Limpieza de su habitación',                            'habitacion',     'estrellas',      'estrellas.limpieza.habitacion',   true, 1, 5, 2),
  ('c1143700-0000-4000-8000-000000003303', 'c1143700-0000-4000-8000-000000000203', 'Limpieza del baño',                                    'bano',           'estrellas',      'estrellas.limpieza.bano',         true, 1, 5, 3),
  ('c1143700-0000-4000-8000-000000003304', 'c1143700-0000-4000-8000-000000000203', 'Estado de las sábanas y toallas',                      'sabanas',        'estrellas',      'estrellas.limpieza.sabanas',      true, 1, 5, 4),
  ('c1143700-0000-4000-8000-000000003305', 'c1143700-0000-4000-8000-000000000203', 'Limpieza de los espacios comunes',                     'comunes',        'estrellas',      'estrellas.limpieza.comunes',      true, 1, 5, 5),
  ('c1143700-0000-4000-8000-000000003306', 'c1143700-0000-4000-8000-000000000203', 'Higiene de los sectores gastronómicos',                'gastronomica',   'estrellas',      'estrellas.limpieza.gastronomica', true, 1, 5, 6),

  /* 4 · Gastronomía y servicio de alimentos */
  ('c1143700-0000-4000-8000-000000003401', 'c1143700-0000-4000-8000-000000000204', 'Calidad de la gastronomía',                            'calidad',        'estrellas',      'estrellas.gastronomia.calidad', true, 1, 5, 1),
  ('c1143700-0000-4000-8000-000000003402', 'c1143700-0000-4000-8000-000000000204', 'Sabor y presentación de los platos',                   'sabor',          'estrellas',      'estrellas.gastronomia.sabor',   true, 1, 5, 2),
  ('c1143700-0000-4000-8000-000000003403', 'c1143700-0000-4000-8000-000000000204', 'Atención del personal gastronómico',                   'atencion',       'estrellas',      'estrellas.gastronomia.atencion',true, 1, 5, 3),
  ('c1143700-0000-4000-8000-000000003404', 'c1143700-0000-4000-8000-000000000204', 'Rapidez del servicio',                                 'rapidez',        'estrellas',      'estrellas.gastronomia.rapidez', true, 1, 5, 4),
  ('c1143700-0000-4000-8000-000000003405', 'c1143700-0000-4000-8000-000000000204', 'Relación entre calidad y precio',                      'relacion',       'estrellas',      'estrellas.gastronomia.relacion',true, 1, 5, 5),

  /* 5 · Instalaciones y comodidad */
  ('c1143700-0000-4000-8000-000000003501', 'c1143700-0000-4000-8000-000000000205', 'Comodidad de la habitación',                           'comodidad',      'estrellas',      'estrellas.instalaciones.comodidad',     true, 1, 5, 1),
  ('c1143700-0000-4000-8000-000000003502', 'c1143700-0000-4000-8000-000000000205', 'Estado del mobiliario',                                'mobiliario',     'estrellas',      'estrellas.instalaciones.mobiliario',    true, 1, 5, 2),
  ('c1143700-0000-4000-8000-000000003503', 'c1143700-0000-4000-8000-000000000205', 'Funcionamiento del aire acondicionado',                'aire',           'estrellas',      'estrellas.instalaciones.aire',          true, 1, 5, 3),
  ('c1143700-0000-4000-8000-000000003504', 'c1143700-0000-4000-8000-000000000205', 'Estado de los baños',                                  'banos',          'estrellas',      'estrellas.instalaciones.banos',         true, 1, 5, 4),
  ('c1143700-0000-4000-8000-000000003505', 'c1143700-0000-4000-8000-000000000205', 'Iluminación y ambiente',                               'iluminacion',    'estrellas',      'estrellas.instalaciones.iluminacion',   true, 1, 5, 5),
  ('c1143700-0000-4000-8000-000000003506', 'c1143700-0000-4000-8000-000000000205', 'Mantenimiento general de las instalaciones',           'mantenimiento',  'estrellas',      'estrellas.instalaciones.mantenimiento', true, 1, 5, 6),

  /* 6 · Servicios complementarios */
  ('c1143700-0000-4000-8000-000000003601', 'c1143700-0000-4000-8000-000000000206', 'Su experiencia en el restaurante',                     'restaurante',    'estrellas',      'estrellas.servicios.restaurante',   true, 1, 5, 1),
  ('c1143700-0000-4000-8000-000000003602', 'c1143700-0000-4000-8000-000000000206', 'Servicio de bar',                                      'bar',            'estrellas',      'estrellas.servicios.bar',           true, 1, 5, 2),
  ('c1143700-0000-4000-8000-000000003603', 'c1143700-0000-4000-8000-000000000206', 'Atención recibida durante toda su estadía',            'atencion',       'estrellas',      'estrellas.servicios.atencion',      true, 1, 5, 3),
  ('c1143700-0000-4000-8000-000000003604', 'c1143700-0000-4000-8000-000000000206', 'Disponibilidad y funcionamiento de los servicios',     'disponibilidad', 'estrellas',      'estrellas.servicios.disponibilidad',  true, 1, 5, 4),

  /* 7 · Evaluación general */
  ('c1143700-0000-4000-8000-000000003701', 'c1143700-0000-4000-8000-000000000207', '¿Cómo calificaría su experiencia general en el hotel?', 'experiencia',   'seleccion_unica', 'general.experiencia',  true, null, null, 1),
  ('c1143700-0000-4000-8000-000000003702', 'c1143700-0000-4000-8000-000000000207', '¿Considera que el hotel cumplió con sus expectativas?', 'expectativas', 'seleccion_unica', 'general.expectativas', true, null, null, 2),
  ('c1143700-0000-4000-8000-000000003703', 'c1143700-0000-4000-8000-000000000207', '¿Recomendaría nuestro hotel a familiares o amigos?',   'recomendaria',  'seleccion_unica', 'general.recomendaria', true, null, null, 3),
  ('c1143700-0000-4000-8000-000000003704', 'c1143700-0000-4000-8000-000000000207', '¿Volvería a hospedarse con nosotros?',                  'volveria',      'seleccion_unica', 'general.volveria',     true, null, null, 4),

  /* 8 · Opiniones y sugerencias */
  ('c1143700-0000-4000-8000-000000003801', 'c1143700-0000-4000-8000-000000000208', '¿Qué fue lo que más le gustó de su estadía?',           'gusto',                 'texto_largo',     'opiniones.gusto',                  false, null, null, 1),
  ('c1143700-0000-4000-8000-000000003802', 'c1143700-0000-4000-8000-000000000208', '¿Qué aspecto considera que deberíamos mejorar?',        'mejorar',               'texto_largo',     'opiniones.mejorar',                false, null, null, 2),
  ('c1143700-0000-4000-8000-000000003803', 'c1143700-0000-4000-8000-000000000208', '¿Tuvo algún inconveniente durante su estadía?',         'inconveniente',         'seleccion_unica', 'opiniones.inconveniente',        true,  null, null, 3),
  ('c1143700-0000-4000-8000-000000003804', 'c1143700-0000-4000-8000-000000000208', 'En caso afirmativo, ¿podría comentarnos qué sucedió?',   'inconveniente_detalle', 'texto_largo',     'opiniones.inconvenienteDetalle', false, null, null, 4),
  ('c1143700-0000-4000-8000-000000003805', 'c1143700-0000-4000-8000-000000000208', '¿Desea dejarnos alguna sugerencia adicional?',          'sugerencia',            'texto_largo',     'opiniones.sugerencia',             false, null, null, 5)
on conflict (id) do update
  set enunciado = excluded.enunciado,
      tipo = excluded.tipo,
      ruta = excluded.ruta,
      obligatoria = excluded.obligatoria,
      orden = excluded.orden;

/* ---------- 5. Opciones de las preguntas de selección ---------- */
insert into public.opciones (id, pregunta_id, valor, orden) values
  /* ¿Primera vez? */
  ('c1143700-0000-4000-8000-000000000411', 'c1143700-0000-4000-8000-000000003103', 'Sí', 1),
  ('c1143700-0000-4000-8000-000000000412', 'c1143700-0000-4000-8000-000000003103', 'No', 2),
  /* Motivo */
  ('c1143700-0000-4000-8000-000000000413', 'c1143700-0000-4000-8000-000000003104', 'Turismo', 1),
  ('c1143700-0000-4000-8000-000000000414', 'c1143700-0000-4000-8000-000000003104', 'Trabajo', 2),
  ('c1143700-0000-4000-8000-000000000415', 'c1143700-0000-4000-8000-000000003104', 'Eventos', 3),
  ('c1143700-0000-4000-8000-000000000416', 'c1143700-0000-4000-8000-000000003104', 'Otro', 4),
  /* Recepcionistas */
  ('c1143700-0000-4000-8000-000000000417', 'c1143700-0000-4000-8000-000000003201', 'Aldana', 1),
  ('c1143700-0000-4000-8000-000000000418', 'c1143700-0000-4000-8000-000000003201', 'Franco', 2),
  ('c1143700-0000-4000-8000-000000000419', 'c1143700-0000-4000-8000-000000003201', 'Matías', 3),
  ('c1143700-0000-4000-8000-000000000420', 'c1143700-0000-4000-8000-000000003201', 'Fabricio', 4),
  ('c1143700-0000-4000-8000-000000000421', 'c1143700-0000-4000-8000-000000003201', 'No recuerda / Otro', 5),
  /* Experiencia general */
  ('c1143700-0000-4000-8000-000000000422', 'c1143700-0000-4000-8000-000000003701', 'Excelente', 1),
  ('c1143700-0000-4000-8000-000000000423', 'c1143700-0000-4000-8000-000000003701', 'Muy buena', 2),
  ('c1143700-0000-4000-8000-000000000424', 'c1143700-0000-4000-8000-000000003701', 'Buena', 3),
  ('c1143700-0000-4000-8000-000000000425', 'c1143700-0000-4000-8000-000000003701', 'Regular', 4),
  ('c1143700-0000-4000-8000-000000000426', 'c1143700-0000-4000-8000-000000003701', 'Mala', 5),
  /* Expectativas */
  ('c1143700-0000-4000-8000-000000000427', 'c1143700-0000-4000-8000-000000003702', 'Sí, completamente', 1),
  ('c1143700-0000-4000-8000-000000000428', 'c1143700-0000-4000-8000-000000003702', 'Parcialmente', 2),
  ('c1143700-0000-4000-8000-000000000429', 'c1143700-0000-4000-8000-000000003702', 'No', 3),
  /* ¿Recomendaría? */
  ('c1143700-0000-4000-8000-000000000430', 'c1143700-0000-4000-8000-000000003703', 'Sí', 1),
  ('c1143700-0000-4000-8000-000000000431', 'c1143700-0000-4000-8000-000000003703', 'No', 2),
  ('c1143700-0000-4000-8000-000000000432', 'c1143700-0000-4000-8000-000000003703', 'Tal vez', 3),
  /* ¿Volvería? */
  ('c1143700-0000-4000-8000-000000000433', 'c1143700-0000-4000-8000-000000003704', 'Sí', 1),
  ('c1143700-0000-4000-8000-000000000434', 'c1143700-0000-4000-8000-000000003704', 'No', 2),
  ('c1143700-0000-4000-8000-000000000435', 'c1143700-0000-4000-8000-000000003704', 'Tal vez', 3),
  /* ¿Inconveniente? */
  ('c1143700-0000-4000-8000-000000000436', 'c1143700-0000-4000-8000-000000003803', 'Sí', 1),
  ('c1143700-0000-4000-8000-000000000437', 'c1143700-0000-4000-8000-000000003803', 'No', 2)
on conflict (id) do update set valor = excluded.valor, orden = excluded.orden;

/* ---------- 6. Frase del panel admin (se guarda SOLO su hash) ---------- */
/* La frase de acceso es la misma del login del panel (123456).
   Para cambiarla: UPDATE abajo + actualizar js/supabase-config.js.
   Se usa el MISMO helper private.sha256_hex que valida las RPC panel_*  */
insert into private.frases_panel (cliente_id, hash)
values (
  'c1143700-0000-4000-8000-000000000001',
  private.sha256_hex('123456')
)
on conflict (cliente_id) do update
  set hash = excluded.hash, actualizado_at = now();

/* Cambiar la frase más adelante:
update private.frases_panel
set hash = private.sha256_hex('TU-NUEVA-FRASE')
where cliente_id = 'c1143700-0000-4000-8000-000000000001';
*/

commit;

/* ---------- 7. Verificación rápida ----------
   Debe dar: 1 cliente · 1 encuesta · 8 secciones · 42 preguntas ·
   27 opciones · 1 frase · rpc_encuesta_ok = true            */
select
  (select count(*) from public.clientes)      as clientes,
  (select count(*) from public.encuestas)     as encuestas,
  (select count(*) from public.secciones)     as secciones,
  (select count(*) from public.preguntas)     as preguntas,
  (select count(*) from public.opciones)      as opciones,
  (select count(*) from private.frases_panel) as frases_panel,
  (select count(*) > 0
     from public.encuesta_publica('atahualpa', 'recepcion')) as rpc_encuesta_ok;
