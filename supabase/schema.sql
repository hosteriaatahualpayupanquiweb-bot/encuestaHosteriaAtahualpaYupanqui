/* ============================================================================
   PLATAFORMA DE ENCUESTAS · SUPABASE — SOLO ESTRUCTURA (sin datos)
   [v2 — 31/12/2026] ⚠️ CORREGIDO: las tablas se crean ANTES que los helpers
   private.* (evita: 42P01 relation "public.clientes" does not exist).
   Si al inicio de tu copia leíste "1. ESQUEMA PRIVADO", es la v1 VIEJA:
   volvé a copiar el archivo entero desde el disco.
   ----------------------------------------------------------------------------
   Proyecto: baomalayoqesxpyrwuqt
   Ejecución: Supabase → SQL Editor → New query → pegar TODO → Run.
   Idempotente: se puede correr más de una vez.
   Después de este archivo corre `alta-hosteria.sql` (una sola vez).

   ⚠ Las funciones `language sql` y las FK resuelven tablas AL CREARSE:
     por eso las tablas (sección 2) van ANTES que cualquier helper (sección 3).

   Accesos previstos:
     · Huésped (anon)  → INSERT en respuestas con token válido (RPC
       encuesta_publica le da id+token). No lee nada.
     · Panel admin     → RPCs panel_datos / panel_borrar protegidas por frase
       (en base se guarda solo su hash SHA-256). La publishable key sola
       NO puede leer las tablas.
     · service_role    → mantenimiento (dashboard, CLI).
   ============================================================================ */

begin;

/* ============================================================================
   1. EXTENSIONES Y ESQUEMAS (sin dependencias de tablas)
   ============================================================================ */

/* ============================================================================
   1. EXTENSIONES Y ESQUEMAS (sin dependencias de tablas)
   ============================================================================ */

/* pgcrypto provee digest(); NO está disponible en todas las instancias de
   Postgres embebido. Se intenta crear pero no se aborta si falta: el smoke
   test local inyecta un stub de extensions.digest. En Supabase SÍ existe. */
do $ini$ begin
  create extension if not exists pgcrypto with schema extensions;
exception when others then
  raise notice 'pgcrypto no disponible: % (se usará el stub local si existe)', sqlerrm;
end $ini$;

create schema if not exists private;
comment on schema private is 'Tablas y funciones internas (no expuestas por la API).';

/* ============================================================================
   2. TABLAS (primero: todo lo demás depende de ellas)
   ============================================================================ */

create table if not exists public.clientes (
  id        uuid primary key default gen_random_uuid(),
  nombre    text not null,
  slug      text not null unique,
  ciudad    text,
  logo_url  text,
  activo    boolean not null default true,
  creado_at timestamptz not null default now()
);
comment on table public.clientes is 'Cada negocio de la plataforma (hotel, motel, cabañas…).';

create table if not exists public.encuestas (
  id            uuid primary key default gen_random_uuid(),
  cliente_id    uuid not null references public.clientes (id) on delete cascade,
  nombre        text not null,
  slug          text not null,
  area          text,
  descripcion   text,
  activa        boolean not null default true,
  version       int not null default 1,
  token_publico uuid not null default gen_random_uuid(),
  creado_at     timestamptz not null default now(),
  constraint encuestas_slug_por_cliente unique (cliente_id, slug),
  constraint encuestas_version_positiva check (version > 0)
);
comment on table public.encuestas is 'Encuestas por cliente. Cada QR/URL apunta a una (slug).';

create table if not exists public.secciones (
  id          uuid primary key default gen_random_uuid(),
  encuesta_id uuid not null references public.encuestas (id) on delete cascade,
  nombre      text not null,
  clave       text,
  orden       smallint not null default 1,
  constraint secciones_clave_por_encuesta unique (encuesta_id, clave)
);

create table if not exists public.preguntas (
  id          uuid primary key default gen_random_uuid(),
  seccion_id  uuid not null references public.secciones (id) on delete cascade,
  enunciado   text not null,
  clave       text not null,
  tipo        text not null check (tipo in
              ('estrellas','seleccion_unica','seleccion_multiple','fecha','numero','texto_corto','texto_largo')),
  ruta        text,   -- camino del valor dentro de datos: p.ej. 'estrellas.recepcion.amabilidad'
  obligatoria boolean not null default true,
  escala_min  smallint default 1,
  escala_max  smallint default 5,
  orden       smallint not null default 1,
  constraint preguntas_clave_por_seccion unique (seccion_id, clave)
);
comment on column public.preguntas.ruta is 'La usan los triggers para extraer el valor del JSONB: alta de preguntas sin tocar código.';

create table if not exists public.opciones (
  id          uuid primary key default gen_random_uuid(),
  pregunta_id uuid not null references public.preguntas (id) on delete cascade,
  valor       text not null,
  orden       smallint not null default 1,
  constraint opciones_valor_por_pregunta unique (pregunta_id, valor)
);

create table if not exists public.respuestas (
  id                   uuid primary key default gen_random_uuid(),
  encuesta_id          uuid not null references public.encuestas (id) on delete cascade,
  cliente_id           uuid not null,           -- lo completa el trigger
  token_publico        uuid not null,           -- probado por trigger/policy; deja auditoría
  datos                jsonb not null check (jsonb_typeof (datos) = 'object'),
  /* Columnas derivadas por trigger (filtros rápidos sin parsear JSON) */
  promedio             numeric (3,2) check (promedio is null or promedio between 0 and 5),
  fecha_estadia        date,
  habitacion           text,
  recepcionista        text,
  primera_visita       text,
  motivo               text,
  experiencia          text,
  expectativa_cumplida text,
  recomendaria         text,
  volveria             text,
  origen               text not null default 'web',
  creado_at            timestamptz not null default now(),
  completado_at        timestamptz not null default now()
);
comment on table public.respuestas is 'DATOS replica la forma que genera js/store.js; las columnas derivadas las mantiene fn_respuestas_before.';

create table if not exists public.respuesta_items (
  respuesta_id   uuid not null references public.respuestas (id) on delete cascade,
  pregunta_id    uuid not null references public.preguntas (id) on delete cascade,
  valor_estrella smallint check (valor_estrella between 1 and 5),
  valor_texto    text,
  respondido_en  timestamptz not null default now(),
  primary key (respuesta_id, pregunta_id)
);
comment on table public.respuesta_items is 'Analítica normalizada. La escribe solo el trigger definer; la API no puede tocarla.';

create table if not exists public.miembros (
  user_id    uuid not null references auth.users (id) on delete cascade,
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  rol        text not null check (rol in ('admin','operador','lector')),
  creado_at  timestamptz not null default now(),
  primary key (user_id, cliente_id)
);
comment on table public.miembros is 'Preparado para el día que el panel use Supabase Auth. Hoy el login es local + frase de panel.';

/* ============================================================================
   3. ESQUEMA PRIVADO: frases + helpers security definer para RLS
   ----------------------------------------------------------------------------
   Ahora que las tablas existen: las FK y las funciones language sql
   pueden referenciarlas. DEFINER evita recursión de RLS;
   (select auth.uid()) cachea la identidad.
   ============================================================================ */

create table if not exists private.frases_panel (
  cliente_id     uuid primary key references public.clientes (id) on delete cascade,
  hash           text not null,   -- hex sha256
  actualizado_at timestamptz not null default now()
);
comment on table private.frases_panel is 'Las RPC panel_* comparan la frase recibida contra este hash. La frase real nunca se almacena.';

/* Huéspedes: ¿encuesta activa + token correcto? */
create or replace function private.encuesta_acepta_token(p_encuesta uuid, p_token uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.encuestas e
    where e.id = p_encuesta and e.activa and e.token_publico = p_token
  );
$$;

/* ¿El usuario autenticado pertenece al cliente? (políticas de miembros) */
create or replace function private.es_miembro(p_cliente uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.miembros m
    where m.cliente_id = p_cliente and m.user_id = (select auth.uid())
  );
$$;

/* ¿Tiene un rol puntual? */
create or replace function private.tiene_rol(p_cliente uuid, p_rol text)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.miembros m
    where m.cliente_id = p_cliente
      and m.user_id = (select auth.uid())
      and m.rol = p_rol
  );
$$;

/* ¿El usuario puede leer los items de esta respuesta? */
create or replace function private.item_es_miembro(p_respuesta uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.respuestas r
    join public.miembros m on m.cliente_id = r.cliente_id
    where r.id = p_respuesta and m.user_id = (select auth.uid())
  );
$$;

/* Hash de la frase para el panel. En Supabase usa digest() de pgcrypto;
   si no existe (Postgres de prueba sin extensión), usa sha256() nativo
   (PostgreSQL ≥ 18) como alternativa. */
create or replace function private.sha256_hex(p_text text)
returns text
language plpgsql
set search_path = ''
stable
as $$
begin
  begin
    return encode(extensions.digest(p_text, 'sha256'), 'hex');
  exception when undefined_function or undefined_table or invalid_schema_name then
    return encode(sha256(convert(p_text, 'UTF8')), 'hex');   -- PG ≥ 18
  end;
end;
$$;

/* Comprobador interno de frase: hash(p_frase) coincide con el guardado */
create or replace function private.frase_valida(p_cliente uuid, p_frase text)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from private.frases_panel f
    where f.cliente_id = p_cliente
      and f.hash = private.sha256_hex(p_frase)
  );
$$;

/* ============================================================================
   4. ÍNDICES
   ============================================================================ */

create index if not exists idx_encuestas_cliente      on public.encuestas (cliente_id);
create index if not exists idx_secciones_encuesta     on public.secciones (encuesta_id, orden);
create index if not exists idx_preguntas_seccion      on public.preguntas (seccion_id, orden);
create index if not exists idx_opciones_pregunta      on public.opciones (pregunta_id, orden);
create index if not exists idx_respuestas_cliente_fch on public.respuestas (cliente_id, completado_at desc);
create index if not exists idx_respuestas_encuesta_f  on public.respuestas (encuesta_id, completado_at desc);
create index if not exists idx_respuestas_recepcion   on public.respuestas (recepcionista) where recepcionista is not null;
create index if not exists idx_respuestas_datos_gin   on public.respuestas using gin (datos jsonb_path_ops);
create index if not exists idx_items_pregunta         on public.respuesta_items (pregunta_id);
create index if not exists idx_items_estrella         on public.respuesta_items (pregunta_id, valor_estrella) where valor_estrella is not null;

/* ============================================================================
   5. TRIGGERS
   ============================================================================ */

create or replace function public.fn_respuestas_before()
returns trigger
language plpgsql
security definer          -- lee encuestas y valida token como owner (anon no ve esas tablas)
set search_path = ''
as $$
declare
  v_promedio numeric;
begin
  select e.cliente_id into new.cliente_id
  from public.encuestas e
  where e.id = new.encuesta_id;

  if new.cliente_id is null then
    raise exception 'Encuesta inexistente: %', new.encuesta_id;
  end if;

  if not (select private.encuesta_acepta_token(new.encuesta_id, new.token_publico)) then
    raise exception 'Token no valido para la encuesta o encuesta inactiva';
  end if;

  begin
    new.completado_at := coalesce(nullif(new.datos ->> 'completado', '')::timestamptz, now());
  exception when others then
    new.completado_at := now();
  end;

  begin
    new.fecha_estadia := nullif(new.datos -> 'estadia' ->> 'fecha', '')::date;
  exception when others then
    new.fecha_estadia := null;
  end;
  new.habitacion           := nullif(trim(new.datos -> 'estadia' ->> 'habitacion'), '');
  new.primera_visita       := nullif(new.datos -> 'estadia' ->> 'primeraVisita', '');
  new.motivo               := nullif(new.datos -> 'estadia' ->> 'motivo', '');
  new.recepcionista        := nullif(new.datos ->> 'recepcionista', '');
  new.experiencia          := nullif(new.datos -> 'general' ->> 'experiencia', '');
  new.expectativa_cumplida := nullif(new.datos -> 'general' ->> 'expectativas', '');
  new.recomendaria         := nullif(new.datos -> 'general' ->> 'recomendaria', '');
  new.volveria             := nullif(new.datos -> 'general' ->> 'volveria', '');

  select round(avg((x.value)::numeric), 2) into v_promedio
  from jsonb_each(
         case when jsonb_typeof(new.datos -> 'estrellas') = 'object'
              then new.datos -> 'estrellas' else '{}' end
       ) as s
  cross join lateral jsonb_each(
         case when jsonb_typeof(s.value) = 'object'
              then s.value else '{}' end
       ) as x
  where jsonb_typeof(x.value) = 'number';

  new.promedio := v_promedio;
  return new;
end;
$$;

drop trigger if exists trg_respuestas_before on public.respuestas;
create trigger trg_respuestas_before
  before insert or update on public.respuestas
  for each row execute function public.fn_respuestas_before();

create or replace function public.fn_respuesta_expandir_items()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.datos = old.datos then
    return new;
  end if;

  delete from public.respuesta_items where respuesta_id = new.id;

  insert into public.respuesta_items (respuesta_id, pregunta_id, valor_estrella, valor_texto)
  select new.id,
         p.id,
         case when p.tipo = 'estrellas'
              then nullif(jsonb_extract_path_text(new.datos,
                   variadic string_to_array(p.ruta, '.')), '')::smallint
         end,
         case when p.tipo <> 'estrellas'
              then nullif(jsonb_extract_path_text(new.datos,
                   variadic string_to_array(p.ruta, '.')), '')
         end
  from public.preguntas p
  join public.secciones s on s.id = p.seccion_id
  where s.encuesta_id = new.encuesta_id
    and p.ruta is not null
    and jsonb_extract_path_text(new.datos, variadic string_to_array(p.ruta, '.')) is not null;

  return new;
end;
$$;

drop trigger if exists trg_respuesta_items on public.respuestas;
create trigger trg_respuesta_items
  after insert or update on public.respuestas
  for each row execute function public.fn_respuesta_expandir_items();

/* ============================================================================
   6. FUNCIONES PÚBLICAS (API)
   ----------------------------------------------------------------------------
   Se revoca el EXECUTE heredado de PUBLIC y se otorga explícitamente.
   ============================================================================ */

/* La web la llama con los slugs: obtiene id + token de la encuesta activa.
   No devuelve datos sensibles (solo lo que ya va embebido en la web). */
create or replace function public.encuesta_publica(p_cliente text, p_encuesta text)
returns table (id uuid, token_publico uuid, nombre text, area text, version int)
language sql
security definer
set search_path = ''
stable
as $$
  select e.id, e.token_publico, e.nombre, e.area, e.version
  from public.encuestas e
  join public.clientes c on c.id = e.cliente_id
  where c.slug = p_cliente and e.slug = p_encuesta
    and e.activa and c.activo
  limit 1;
$$;

revoke all on function public.encuesta_publica (text, text) from public;
grant execute on function public.encuesta_publica (text, text) to anon, authenticated;

/* Panel admin: devuelve TODAS las respuestas del cliente como
   [{db, datos}] SOLO si la frase coincide con el hash guardado. */
create or replace function public.panel_datos(p_frase text, p_cliente text)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_cliente uuid;
begin
  select c.id into v_cliente
  from public.clientes c
  where c.slug = p_cliente and c.activo;

  if v_cliente is null then
    raise exception 'Cliente no encontrado' using errcode = 'P0002';
  end if;

  if not (select private.frase_valida(v_cliente, coalesce(p_frase, ''))) then
    raise exception 'Clave de panel incorrecta' using errcode = '42501';
  end if;

  return (
    select coalesce(
             jsonb_agg(jsonb_build_object('db', r.id, 'datos', r.datos)
                       order by r.completado_at desc),
             '[]'::jsonb)
    from public.respuestas r
    where r.cliente_id = v_cliente
  );
end;
$$;

revoke all on function public.panel_datos (text, text) from public;
grant execute on function public.panel_datos (text, text) to anon, authenticated;

/* Panel admin: borra una respuesta (cascada a items) con la misma frase. */
create or replace function public.panel_borrar(p_frase text, p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cliente uuid;
begin
  select cliente_id into v_cliente from public.respuestas where id = p_id;
  if v_cliente is null then
    return false;
  end if;

  if not (select private.frase_valida(v_cliente, coalesce(p_frase, ''))) then
    raise exception 'Clave de panel incorrecta' using errcode = '42501';
  end if;

  delete from public.respuestas where id = p_id;   -- items caen por cascade
  return found;
end;
$$;

revoke all on function public.panel_borrar (text, uuid) from public;
grant execute on function public.panel_borrar (text, uuid) to anon, authenticated;

/* ============================================================================
   7. ROW LEVEL SECURITY
   ============================================================================ */

alter table public.clientes        enable row level security;
alter table public.encuestas       enable row level security;
alter table public.secciones       enable row level security;
alter table public.preguntas       enable row level security;
alter table public.opciones        enable row level security;
alter table public.respuestas      enable row level security;
alter table public.respuesta_items enable row level security;
alter table public.miembros        enable row level security;
alter table private.frases_panel   enable row level security;

/* ---- Huéspedes (anon): solo insertar respuestas válidas ---- */

drop policy if exists respuestas_insert_huesped on public.respuestas;
create policy respuestas_insert_huesped
  on public.respuestas
  for insert to anon
  with check (private.encuesta_acepta_token (encuesta_id, token_publico));

/* ---- Personal (authenticated): datos de SU cliente ---- */

drop policy if exists clientes_lectura_miembros on public.clientes;
create policy clientes_lectura_miembros
  on public.clientes
  for select to authenticated
  using (private.es_miembro (id));

drop policy if exists clientes_admin on public.clientes;
create policy clientes_admin
  on public.clientes
  for update to authenticated
  using (private.tiene_rol (id, 'admin'))
  with check (private.tiene_rol (id, 'admin'));

drop policy if exists encuestas_lectura on public.encuestas;
create policy encuestas_lectura
  on public.encuestas
  for select to authenticated
  using (private.es_miembro (cliente_id));

drop policy if exists encuestas_admin on public.encuestas;
create policy encuestas_admin
  on public.encuestas
  for all to authenticated
  using (private.tiene_rol (cliente_id, 'admin'))
  with check (private.tiene_rol (cliente_id, 'admin'));

drop policy if exists secciones_lectura on public.secciones;
create policy secciones_lectura
  on public.secciones
  for select to authenticated
  using (private.es_miembro ((select e.cliente_id from public.encuestas e where e.id = secciones.encuesta_id)));

drop policy if exists secciones_admin on public.secciones;
create policy secciones_admin
  on public.secciones
  for all to authenticated
  using (private.tiene_rol ((select e.cliente_id from public.encuestas e where e.id = secciones.encuesta_id), 'admin'))
  with check (private.tiene_rol ((select e.cliente_id from public.encuestas e where e.id = secciones.encuesta_id), 'admin'));

drop policy if exists preguntas_lectura on public.preguntas;
create policy preguntas_lectura
  on public.preguntas
  for select to authenticated
  using (private.es_miembro ((select e.cliente_id from public.encuestas e join public.secciones s on s.encuesta_id = e.id where s.id = preguntas.seccion_id)));

drop policy if exists preguntas_admin on public.preguntas;
create policy preguntas_admin
  on public.preguntas
  for all to authenticated
  using (private.tiene_rol ((select e.cliente_id from public.encuestas e join public.secciones s on s.encuesta_id = e.id where s.id = preguntas.seccion_id), 'admin'))
  with check (private.tiene_rol ((select e.cliente_id from public.encuestas e join public.secciones s on s.encuesta_id = e.id where s.id = preguntas.seccion_id), 'admin'));

drop policy if exists opciones_admin on public.opciones;
create policy opciones_admin
  on public.opciones
  for all to authenticated
  using (private.tiene_rol ((select e.cliente_id from public.encuestas e join public.secciones s on s.encuesta_id = e.id join public.preguntas p on p.seccion_id = s.id where p.id = opciones.pregunta_id), 'admin'))
  with check (private.tiene_rol ((select e.cliente_id from public.encuestas e join public.secciones s on s.encuesta_id = e.id join public.preguntas p on p.seccion_id = s.id where p.id = opciones.pregunta_id), 'admin'));

drop policy if exists respuestas_lectura on public.respuestas;
create policy respuestas_lectura
  on public.respuestas
  for select to authenticated
  using (private.es_miembro (cliente_id));

drop policy if exists respuestas_baja_admin on public.respuestas;
create policy respuestas_baja_admin
  on public.respuestas
  for delete to authenticated
  using (private.tiene_rol (cliente_id, 'admin'));

drop policy if exists items_lectura on public.respuesta_items;
create policy items_lectura
  on public.respuesta_items
  for select to authenticated
  using (private.item_es_miembro (respuesta_id));

drop policy if exists miembros_lectura on public.miembros;
create policy miembros_lectura
  on public.miembros
  for select to authenticated
  using (user_id = (select auth.uid()) or private.tiene_rol (cliente_id, 'admin'));

drop policy if exists miembros_admin on public.miembros;
create policy miembros_admin
  on public.miembros
  for all to authenticated
  using (private.tiene_rol (cliente_id, 'admin'))
  with check (private.tiene_rol (cliente_id, 'admin'));

/* frases_panel: SIN políticas → inaccesible hasta para authenticated.
   Solo lo leen las funciones definer internas. */

/* ============================================================================
   8. RPC DE ESTADÍSTICAS (para cuando el panel use Supabase Auth; hoy el
   admin calcula del JSON de panel_datos. Quedan listas y no estorban.)
   ============================================================================ */

create or replace function public.resumen_kpis (p_encuesta uuid)
returns table (total_respuestas bigint, promedio_general numeric,
               pct_recomendaria numeric, pct_volveria numeric, pct_expectativa numeric)
language sql
stable
as $$
  select count (*),
         round (avg (promedio), 2),
         round (100.0 * count (*) filter (where recomendaria = 'Sí') / nullif (count (*), 0)),
         round (100.0 * count (*) filter (where volveria = 'Sí') / nullif (count (*), 0)),
         round (100.0 * count (*) filter (where expectativa_cumplida = 'Sí, completamente') / nullif (count (*), 0))
  from public.respuestas
  where encuesta_id = p_encuesta;
$$;

create or replace function public.promedios_por_seccion (p_encuesta uuid)
returns table (seccion text, orden smallint, promedio numeric, total bigint)
language sql
stable
as $$
  select s.nombre, s.orden, round (avg (i.valor_estrella), 2), count (distinct i.respuesta_id)
  from public.secciones s
  join public.preguntas p on p.seccion_id = s.id and p.tipo = 'estrellas'
  join public.respuesta_items i on i.pregunta_id = p.id and i.valor_estrella is not null
  where s.encuesta_id = p_encuesta
  group by s.id
  order by s.orden;
$$;

create or replace function public.ranking_recepcionistas (p_encuesta uuid)
returns table (recepcionista text, total bigint, promedio_recepcion numeric, promedio_general numeric)
language sql
stable
as $$
  select r.recepcionista,
         count (distinct r.id),
         round (avg (case when s.clave = 'recepcion' and p.tipo = 'estrellas'
                          then i.valor_estrella end), 2),
         round (avg (r.promedio), 2)
  from public.respuestas r
  join public.respuesta_items i on i.respuesta_id = r.id
  join public.preguntas p on p.id = i.pregunta_id
  join public.secciones s on s.id = p.seccion_id and s.encuesta_id = p_encuesta
  where r.encuesta_id = p_encuesta and r.recepcionista is not null
  group by r.recepcionista
  order by 3 desc nulls last;
$$;

create or replace function public.distribucion_respuestas (p_encuesta uuid, p_clave text)
returns table (respuesta text, total bigint, pct numeric)
language sql
stable
as $$
  select i.valor_texto,
         count (*),
         round (100.0 * count (*) / nullif (sum (count (*)) over (), 0))
  from public.preguntas p
  join public.secciones s on s.id = p.seccion_id and s.encuesta_id = p_encuesta
  join public.respuesta_items i on i.pregunta_id = p.id and i.valor_texto is not null
  where p.clave = p_clave
  group by i.valor_texto
  order by count (*) desc;
$$;

create or replace function public.tendencia_mensual (p_cliente uuid)
returns table (mes date, total bigint, promedio numeric)
language sql
stable
as $$
  select date_trunc ('month', completado_at)::date, count (*), round (avg (promedio), 2)
  from public.respuestas
  where cliente_id = p_cliente
  group by 1
  order by 1;
$$;

/* Vista con nombres legibles; security_invoker respeta RLS del que consulta */
create or replace view public.v_respuestas_completas
with (security_invoker = on)
as
select r.id,
       c.nombre as cliente,
       e.nombre as encuesta,
       e.slug   as encuesta_slug,
       r.cliente_id,
       r.encuesta_id,
       r.fecha_estadia,
       r.habitacion,
       r.recepcionista,
       r.promedio,
       r.experiencia,
       r.recomendaria,
       r.volveria,
       r.datos,
       r.completado_at
from public.respuestas r
join public.encuestas e on e.id = r.encuesta_id
join public.clientes c on c.id = r.cliente_id;

/* ============================================================================
   9. PERMISOS EXPLÍCITOS (por si la Data API no otorga automáticamente)
   ============================================================================ */

grant usage on schema private to anon, authenticated;
grant execute on function private.encuesta_acepta_token (uuid, uuid) to anon, authenticated;
grant execute on function private.es_miembro (uuid) to authenticated;
grant execute on function private.tiene_rol (uuid, text) to authenticated;
grant execute on function private.item_es_miembro (uuid) to authenticated;
grant execute on function private.frase_valida (uuid, text) to anon, authenticated;

grant select, insert, update, delete on public.clientes  to authenticated;
grant select, insert, update, delete on public.encuestas to authenticated;
grant select, insert, update, delete on public.secciones to authenticated;
grant select, insert, update, delete on public.preguntas to authenticated;
grant select, insert, update, delete on public.opciones  to authenticated;
grant select, delete                  on public.miembros to authenticated;
grant select                          on public.v_respuestas_completas to authenticated;

/* El huésped (anon) SOLO puede insertar estas columnas de respuestas */
grant insert (encuesta_id, token_publico, datos, origen) on public.respuestas to anon;

revoke execute on function public.resumen_kpis (uuid) from public, anon;
revoke execute on function public.promedios_por_seccion (uuid) from public, anon;
revoke execute on function public.ranking_recepcionistas (uuid) from public, anon;
revoke execute on function public.distribucion_respuestas (uuid, text) from public, anon;
revoke execute on function public.tendencia_mensual (uuid) from public, anon;
grant execute on function public.resumen_kpis (uuid) to authenticated;
grant execute on function public.promedios_por_seccion (uuid) to authenticated;
grant execute on function public.ranking_recepcionistas (uuid) to authenticated;
grant execute on function public.distribucion_respuestas (uuid, text) to authenticated;
grant execute on function public.tendencia_mensual (uuid) to authenticated;

commit;

/* ============================================================================
   ✔ Estructura lista. Ahora ejecutá `alta-hosteria.sql` para cargar tu
   encuesta real (cliente, secciones, preguntas, opciones y frase del panel).
   ============================================================================ */
