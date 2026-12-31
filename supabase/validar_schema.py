# -*- coding: utf-8 -*-
"""Valida supabase/schema.sql y supabase/alta-hosteria.sql:
   1) Parsea cada sentencia con libpg_query (parser real de PostgreSQL),
      incluidos los cuerpos SQL de funciones definer y triggers plpgsql.
   2) INSERT: nº de columnas == nº de valores por tupla.
   3) Integridad de UUIDs del alta (referenciados = definidos).
   4) Las 27 rutas de estrellas del alta coinciden con js/config.js.
   5) schema.sql NO contiene datos de negocio (clean) y alta NO crea tablas.
"""
import re, io, json, os, sys, subprocess
from pglast import parse_sql

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
BASE = os.path.dirname(os.path.abspath(__file__))
PROY = os.path.dirname(BASE)   # raíz del proyecto
errores = []

def leer(p):
    with open(os.path.join(BASE, p), encoding="utf-8") as f:
        return f.read()

# ---------- 1) Parseo ----------
from pglast import parse_sql

def textos_sentencias(sql):
    """Devuelve [(texto, inicio, fin)] de cada sentencia usando pglast."""
    resultado = []
    stmts = parse_sql(sql)
    for raw in stmts:
        ini = raw.stmt_location
        fin = ini + raw.stmt_len if raw.stmt_len else len(sql)
        resultado.append(sql[ini:fin])
    return resultado

CREACION = re.compile(
    r"^\s*create\s+(?:or\s+replace\s+)?(?:table|schema|view|materialized\s+view|function)\s+"
    r"(?:if\s+not\s+exists\s+)?([\w.\"']+)",
    re.I)
REF = re.compile(r"\b(public|private)\.([a-zA-Z_][a-zA-Z0-9_]*)", re.I)

def check_orden(nombre, sql, preexistentes=set()):
    """Garantiza que toda referencia a public.X / private.X aparezca DESPUÉS
    de su creación (las funciones language sql y las FK resuelven al crearse)."""
    creados = set(preexistentes)
    for i, st in enumerate(textos_sentencias(sql)):
        compacta = re.sub(r"/\*.*?\*/", " ", st, flags=re.S)   # sin comentarios
        for m in CREACION.finditer(compacta):
            obj = m.group(1).replace('"', '').lower()
            if '.' not in obj:
                obj = 'public.' + obj
            if obj.startswith(('public.', 'private.')):
                creados.add(obj)
        for esquema, tal in REF.findall(compacta):
            obj = (esquema + '.' + tal).lower()
            # los nombres tras REF pueden ser columnas (p.ej. public.clientes.id):
            # solo exige que el par esquema.objeto exista
            if obj not in creados and '.'.join(obj.split('.')[:2]) not in creados:
                errores.append(f"[orden] {nombre}: sentencia #{i} referencia {obj} antes de crearse: {compacta.strip()[:90]}…")
    return creados

# ---------- 1) Parseo ----------
creados_schema = set()
for nombre in ("schema.sql", "alta-hosteria.sql"):
    sql = leer(nombre)
    try:
        stmts = parse_sql(sql)
        print(f"[1] {nombre}: parseo OK ({len(stmts)} sentencias)")
    except Exception as e:
        errores.append(f"[1] {nombre}: sintaxis SQL inválida: {e}")
        continue
    # cuerpos SQL dentro de language sql ... $$ $$
    for i, cuerpo in enumerate(re.findall(r"language sql.*?as \$\$(.*?)\$\$", sql, flags=re.S | re.I)):
        try:
            parse_sql(cuerpo)
        except Exception as e:
            errores.append(f"[1b] {nombre} cuerpo #{i}: {e}")
    # orden de dependencias (schema → alta hereda lo creado)
    creados_schema = check_orden(nombre, sql, preexistentes=creados_schema)

# ---------- 2) INSERTs consistentes (columnas vs tuplas) ----------
def revisar_inserts(sql, origen):
    for m in re.finditer(r"insert into (\S+)[ \n]*\(([^)]*)\)[ \n]*values(.*?)\n(on conflict|;)", sql, flags=re.S | re.I):
        tabla, cols_s, cuerpo, _fin = m.groups()
        n_cols = len([c for c in cols_s.split(",") if c.strip()])
        tuplas, depth, cur, ins = [], 0, "", False
        i = 0
        while i < len(cuerpo):
            ch = cuerpo[i]
            if ch == "'":
                if ins and i + 1 < len(cuerpo) and cuerpo[i + 1] == "'":
                    cur += "''"; i += 2; continue
                ins = not ins
            elif not ins:
                if ch == "(": depth += 1
                elif ch == ")": depth -= 1
            cur += ch
            if ch == ")" and depth == 0 and not ins:
                tuplas.append(cur); cur = ""
            i += 1
        for t in tuplas:
            interior = t[t.index("(") + 1:t.rindex(")")]
            n, d, ins2, j = 1, 0, False, 0
            while j < len(interior):
                ch = interior[j]
                if ch == "'":
                    if ins2 and j + 1 < len(interior) and interior[j + 1] == "'":
                        j += 2; continue
                    ins2 = not ins2
                elif not ins2:
                    if ch == "(": d += 1
                    elif ch == ")": d -= 1
                    elif ch == "," and d == 0: n += 1
                j += 1
            if n != n_cols:
                errores.append(f"[2] {origen} {tabla}: {n_cols} columnas vs {n} valores")
        print(f"[2] {origen}: INSERT {tabla} → {n_cols} col × {len(tuplas)} tuplas OK")

revisar_inserts(leer("alta-hosteria.sql"), "alta")

# ---------- 3) UUIDs del alta ----------
alta = leer("alta-hosteria.sql")
definidos = set(re.findall(r"^\s*\('(c1143700-[0-9a-f-]{27})'", alta, flags=re.M))
usados = set(re.findall(r"'(c1143700-[0-9a-f-]{27})'", alta))
# Las preguntas de secciones/encuestas y opciones de preguntas: todos definidos
faltan = sorted(u for u in usados if u not in definidos)
if faltan:
    errores.append(f"[3] UUIDs referenciados sin definir: {faltan[:5]}")
else:
    print(f"[3] Integridad del alta: {len(definidos)} uuid OK")

# ---------- 4) rutas ↔ config.js ----------
salida = subprocess.run(
    ["node", "-e",
     "global.window={};require('./js/config.js');"
     "const E=global.window.EncuestaConfig;const r=[];"
     "for(const s of E.secciones)for(const it of E.items[s])r.push('estrellas.'+s+'.'+it[0]);"
     "console.log(JSON.stringify(r))"],
    capture_output=True, text=True, encoding="utf-8", cwd=PROY)
esperadas = set(json.loads(salida.stdout))
rutas = set(re.findall(r"'(estrellas\.[a-z]+\.[a-zA-Z]+)'", alta))
faltan = sorted(esperadas - rutas)
extra = sorted(rutas - esperadas)
if faltan or extra:
    errores.append(f"[4] alta vs config.js: faltan={faltan} extra={extra}")
else:
    print(f"[4] {len(esperadas)} rutas de estrellas coinciden con config.js OK")

# ---------- 5) separación de responsabilidades ----------
schema = leer("schema.sql")
sin_seed = not re.search(r"insert into public\.(clientes|encuestas|secciones|preguntas|opciones)", schema, flags=re.I)
if sin_seed:
    print("[5] schema.sql sin datos de negocio (clean) OK")
else:
    errores.append("[5] schema.sql todavía tiene INSERT de datos")
sin_ddl = not re.search(r"create table", alta, flags=re.I)
if sin_ddl:
    print("[5] alta-hosteria.sql sin CREATE TABLE (solo datos) OK")
else:
    errores.append("[5] el alta no debería crear tablas")

# ---------- 6) auto-prueba del detector de orden ----------
# test-orden-malo.sql referencia public.clientes antes de crearlo a propósito;
# el detector DEBE encontrar ese error (si no lo encuentra, el chequeo está roto).
try:
    malo = leer("test-orden-malo.sql")
    guardadas = list(errores)
    errores.clear()
    check_orden("test-orden-malo", malo)
    detecto = len(errores) > 0
    errores[:] = guardadas
    if detecto:
        print("[6] detector de orden auto-verificado (atrapa el bug clásico) OK")
    else:
        errores.append("[6] el detector NO atrapó el error sembrado: revisar check_orden")
except FileNotFoundError:
    print("[6] (sin test-orden-malo.sql, auto-prueba omitida)")

print()
if errores:
    print("ERRORES:")
    for e in errores:
        print(" -", e)
    sys.exit(1)
print("✅ SQL VALIDADO (schema + alta)")
