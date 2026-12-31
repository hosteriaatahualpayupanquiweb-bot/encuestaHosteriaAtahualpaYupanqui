# -*- coding: utf-8 -*-
"""Smoke test REAL de supabase/schema.sql + alta-hosteria.sql sobre un
PostgreSQL efímero (pgserver), emulando el entorno Supabase:
roles anon/authenticated, esquema auth (users + uid()) y schema extensions.

Prueba de verdad, no solo parseo:
  · Ejecuta ambos archivos SQL completos.
  · Verifica conteos del alta y la RPC encuesta_publica.
  · COMO ROL anon: insert válido OK · token inválido RECHAZADO ·
    select de respuestas → 0 filas.
  · Trigger: columnas derivadas (promedio/recepcionista) + respuesta_items.
  · panel_datos rechaza frase mala, devuelve [{db,datos}] con la correcta,
    y panel_borrar elimina (items por cascade).
"""
import io
import os
import sys
import subprocess

import pgserver

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
BASE = os.path.dirname(os.path.abspath(__file__))

def leer(p):
    with open(os.path.join(BASE, p), encoding="utf-8") as f:
        return f.read()

ENCUESTA = "c1143700-0000-4000-8000-000000000101"
TOKEN = "d0c00000-0000-4000-8000-000000000001"

DATOS = ('{"id":"enc_smoke_1","completado":"2026-12-31T12:00:00Z",'
         '"estadia":{"fecha":"2026-12-30","habitacion":"9","primeraVisita":"Si","motivo":"Turismo","motivoOtro":""},'
         '"recepcionista":"Franco",'
         '"estrellas":{'
         '"recepcion":{"amabilidad":5,"predisposicion":4,"rapidez":5,"claridad":4,"presentacion":5,"resolucion":4},'
         '"limpieza":{"general":5,"habitacion":5,"bano":4,"sabanas":4,"comunes":5,"gastronomica":4},'
         '"gastronomia":{"calidad":5,"sabor":5,"atencion":4,"rapidez":4,"relacion":5},'
         '"instalaciones":{"comodidad":5,"mobiliario":4,"aire":5,"banos":4,"iluminacion":5,"mantenimiento":4},'
         '"servicios":{"restaurante":5,"bar":4,"atencion":5,"disponibilidad":5}},'
         '"general":{"experiencia":"Excelente","expectativas":"Si, completamente","recomendaria":"Si","volveria":"Si"},'
         '"opiniones":{"gusto":"Todo impecable","mejorar":"","inconveniente":"No","inconvenienteDetalle":"","sugerencia":""}}')

ok_global = True

def check(cond, msg):
    global ok_global
    print(("  ✔ " if cond else "  ✘ ") + msg)
    if not cond:
        ok_global = False

print("Arrancando PostgreSQL efímero (primera vez puede tardar)…")
try:
    try:
        srv = pgserver.get_server(cleanup_mode="delete")
    except TypeError:
        import tempfile
        from pathlib import Path
        pgdata = str(Path(tempfile.gettempdir()) / "pgdata_hosteria")
        srv = pgserver.get_server(pgdata, cleanup_mode="delete")
except Exception as e:
    print("No se pudo arrancar PostgreSQL local:", e)
    print("→ El validador estático (orden + sintaxis) ya pasó; el smoke queda pendiente.")
    sys.exit(3)

def psql(script, detener_al_primer_error=True):
    prefijo = "\\set ON_ERROR_STOP on\n" if detener_al_primer_error else ""
    return srv.psql(prefijo + script)

# ---------- stubs estilo Supabase ----------
psql("""
DO $x$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $x$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY);
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $f$ SELECT NULL::uuid $f$;

/* En Supabase, pgcrypto vive en el esquema 'extensions'. El Postgres embebido
   de pgserver no lo trae: se simula digest() con md5 (determinista) para poder
   probar el mecanismo de frase completa. sha256_hex usa SIEMPRE la misma
   función al guardar y al comparar, así la validación es fiel. */
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE OR REPLACE FUNCTION extensions.digest(text, text) RETURNS bytea
LANGUAGE sql IMMUTABLE AS $g$ SELECT decode(md5($1), 'hex') $g$;
""")
print("Stubs anon/authenticated + auth.users + auth.uid() listos")

# ---------- ejecutar los dos archivos ----------
print("\n[1] Ejecutando schema.sql…")
try:
    psql(leer("schema.sql"))
    print("  ✔ schema.sql ejecutado sin errores")
except subprocess.CalledProcessError as e:
    print("  ✘ schema.sql FALLO:", e)
    sys.exit(1)

print("[2] Ejecutando alta-hosteria.sql…")
try:
    psql(leer("alta-hosteria.sql"))
    print("  ✔ alta-hosteria.sql ejecutado sin errores")
except subprocess.CalledProcessError as e:
    print("  ✘ alta-hosteria.sql FALLO:", e)
    sys.exit(1)

# ---------- pruebas funcionales (una sesión, resultados a stdout) ----------
print("[3] Pruebas de comportamiento…")
script = f"""
\\set ON_ERROR_STOP off
create temp table t_res(paso text, resultado text);
grant select, insert on t_res to public;

insert into t_res(paso, resultado)
select 'alta_conteo',
       (select count(*) from public.clientes)||'/'||(select count(*) from public.encuestas)||'/'
       ||(select count(*) from public.secciones)||'/'||(select count(*) from public.preguntas)||'/'
       ||(select count(*) from public.opciones)||'/'||(select count(*) from private.frases_panel);

insert into t_res(paso, resultado)
select 'rpc_encuesta_publica', coalesce(id || '/' || token_publico, 'NULA')
from public.encuesta_publica('atahualpa','recepcion');

/* huésped anon: insert válido */
set role anon;
do $a$
begin
  insert into public.respuestas (encuesta_id, token_publico, datos, origen)
  values ('{ENCUESTA}', '{TOKEN}', '{DATOS}'::jsonb, 'web');
  insert into t_res values ('anon_insert_valido', 'OK');
exception when others then
  insert into t_res values ('anon_insert_valido', 'FALLO: ' || sqlerrm);
end $a$;

/* huésped anon: token inválido debe fallar */
do $b$
begin
  insert into public.respuestas (encuesta_id, token_publico, datos)
  values ('{ENCUESTA}', 'd0c00000-0000-4000-8000-00000000dead', '{{}}'::jsonb);
  insert into t_res values ('anon_token_malo', 'MAL: lo aceptó');
exception when others then
  insert into t_res values ('anon_token_malo', 'OK: rechazado');
end $b$;

/* huésped anon: no puede leer */
do $c$
declare n bigint;
begin
  select count(*) into n from public.respuestas;
  insert into t_res values ('anon_no_lee_respuestas',
    case when n = 0 then 'OK (0 filas)' else 'MAL: ve ' || n end);
exception when others then
  insert into t_res values ('anon_no_lee_respuestas', 'OK (error: ' || sqlerrm || ')');
end $c$;

do $d$
declare n bigint;
begin
  select count(*) into n from public.clientes;
  insert into t_res values ('anon_no_lee_clientes',
    case when n = 0 then 'OK (0 filas)' else 'MAL: ve ' || n end);
exception when others then
  insert into t_res values ('anon_no_lee_clientes', 'OK (error)');
end $d$;
reset role;

/* columnas derivadas por trigger */
insert into t_res(paso, resultado)
select 'derivadas', promedio || ' | ' || recepcionista || ' | hab ' || habitacion || ' | ' || experiencia
from public.respuestas limit 1;

/* items expandidos */
insert into t_res(paso, resultado)
select 'items',
       count(*) filter (where valor_estrella is not null) || ' estrellas, ' ||
       count(*) filter (where valor_texto is not null) || ' texto/opción'
from public.respuesta_items;

/* panel_datos: frase mala rechaza, frase buena entrega */
do $e$
declare d jsonb;
begin
  begin
    d := public.panel_datos('FRASE-MALA', 'atahualpa');
    insert into t_res values ('frase_mala', 'MAL: la aceptó');
  exception when others then
    if sqlerrm like '%Clave de panel%' then
      insert into t_res values ('frase_mala', 'OK: rechazada');
    else
      insert into t_res values ('frase_mala', 'FALLO raro: ' || sqlerrm);
    end if;
  end;
  d := public.panel_datos('123456', 'atahualpa');
  insert into t_res values ('frase_ok',
    jsonb_array_length(d) || ' respuesta(s); id=' || (d -> 0 -> 'datos' ->> 'id') ||
    '; db=' || coalesce(left(d -> 0 ->> 'db', 8), 'AUSENTE'));
exception when others then
  insert into t_res values ('frase_ok', 'FALLO: ' || sqlerrm);
end $e$;

/* panel_borrar elimina y cascadea items */
do $f$
declare v uuid; hecho boolean; n bigint; it bigint;
begin
  select (elem ->> 'db')::uuid into v
  from jsonb_array_elements(public.panel_datos('123456','atahualpa')) elem;
  hecho := public.panel_borrar('123456', v);
  select count(*) into n from public.respuestas;
  select count(*) into it from public.respuesta_items;
  insert into t_res values ('panel_borrar',
    case when hecho and n = 0 and it = 0 then 'OK (borrado + cascade items)'
         else 'MAL: hecho=' || hecho || ' restantes=' || n || ' items=' || it end);
exception when others then
  insert into t_res values ('panel_borrar', 'FALLO: ' || sqlerrm);
end $f$;

select paso || ' :: ' || resultado from t_res order by ctid;
"""
try:
    salida = psql(script, detener_al_primer_error=False)
except subprocess.CalledProcessError as e:
    print("  ✘ script de pruebas falló:", (e.output or b"").decode("utf-8", "replace")[:400])
    sys.exit(1)

resultados = {}
for linea in salida.splitlines():
    if " :: " in linea:
        paso, res = linea.split(" :: ", 1)
        resultados[paso.strip()] = res.strip()

esperados = {
    "alta_conteo": lambda v: v == "1/1/8/42/27/1",
    "rpc_encuesta_publica": lambda v: ENCUESTA in v and TOKEN in v,
    "anon_insert_valido": lambda v: v == "OK",
    "anon_token_malo": lambda v: v.startswith("OK"),
    "anon_no_lee_respuestas": lambda v: v.startswith("OK"),
    "anon_no_lee_clientes": lambda v: v.startswith("OK"),
    "derivadas": lambda v: "4.56" in v and "Franco" in v,
    "items": lambda v: v.startswith("27 "),
    "frase_mala": lambda v: v.startswith("OK"),
    "frase_ok": lambda v: v.startswith("1 respuesta"),
    "panel_borrar": lambda v: v.startswith("OK"),
}
for paso, test in esperados.items():
    valor = resultados.get(paso, "SIN RESULTADO")
    check(paso in resultados and test(valor), f"{paso}: {valor}")

print("\n" + ("✅ SMOKE TEST COMPLETO: schema + alta funcionan en PostgreSQL real"
              if ok_global else "❌ FALLOS en el smoke test (ver ✘ arriba)"))
sys.exit(0 if ok_global else 1)
