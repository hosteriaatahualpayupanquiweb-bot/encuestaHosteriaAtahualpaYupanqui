# 🗄️ Supabase · Plataforma de Encuestas Multi-Cliente

La web ya está **preparada y apuntando a tu proyecto** (`js/supabase-config.js`,
proyecto `baomalayoqesxpyrwuqt`). Para que empiece a recibir datos reales solo
falta UN paso manual: ejecutar dos archivos SQL en el editor de Supabase.

## 🚀 Activación (2 minutos, una sola vez)

1. Entrá a [supabase.com/dashboard](https://supabase.com/dashboard) → tu proyecto
   **baomalayoqesxpyrwuqt** → **SQL Editor → New query**.
2. Pegá TODO el contenido de [`schema.sql`](schema.sql) → **Run**.
   *(Crea tablas, triggers, RLS y funciones. No toca datos.)*
3. Con una nueva query, pegá TODO el contenido de [`alta-hosteria.sql`](alta-hosteria.sql) → **Run**.
   *(Da de alta tu cliente + la encuesta de Recepción con las 42 preguntas del PDF
   + la frase del panel.)*
4. La última consulta del archivo de alta es una verificación: debe mostrar
   `1 cliente · 1 encuesta · 8 secciones · 42 preguntas · 27 opciones · 1 frase · rpc_encuesta_ok = true`.

Con eso, **sin tocar nada más de la web**:

```
Huésped (celular, QR)  ──insert──►  Supabase (respuestas + items)
Admin (admin/123456)   ──panel_datos()──►  KPIs, listado, detalle, CSV
```

Mientras el SQL no esté ejecutado, la web sigue funcionando igual que antes en
localStorage (no se rompe nada).

## 🔐 Quién puede hacer qué (RLS)

| Actor | Acceso |
|---|---|
| Huésped con la página (rol `anon`) | `INSERT` en `respuestas` **solo** con el token de su encuesta activa (obtenido vía `encuesta_publica`). No puede leer NADA. |
| Cualquiera con la publishable key | No puede leer tablas: `select` → 0 filas. Para leer hace falta la RPC `panel_datos` con la **frase del panel** (comparada por hash SHA-256 en `private.frases_panel`). |
| Vos, desde el dashboard / CLI (`service_role`) | Todo. |
| Usuarios `authenticated` con fila en `miembros` | Políticas ya creadas para el futuro upgrade a Supabase Auth. |

## 🧑‍💼 El panel admin

* Login: `admin / 123456` (interfaz local) y lectura vía `panel_datos(frase)` —
  la frase vive en `js/supabase-config.js` (`panelFrase`).
* **Cambiar la clave del panel** (hacerlo antes de publicar): editar en DOS lugares:
  ```sql
  update private.frases_panel
  set hash = private.sha256_hex('TU-NUEVA-CLAVE')
  where cliente_id = 'c1143700-0000-4000-8000-000000000001';
  ```
  …y `panelFrase: 'TU-NUEVA-CLAVE'` en `js/supabase-config.js`.
* Upgrade opcional para producción seria: Supabase Auth real + tabla `miembros`
  (las políticas ya existen; solo se cambia el login de `js/admin.js`).

## 🔄 Mantenimiento

* **Rotar el token de la encuesta** (si se filtra):
  ```sql
  update encuestas set token_publico = gen_random_uuid() where slug = 'recepcion';
  ```
  La web lo toma solo (RPC `encuesta_publica`): no hay que editar ningún JS.
* **Desactivar la encuesta** (pausar envíos): `update encuestas set activa = false ...`
* **Editar preguntas**: `update preguntas set enunciado = '...' where clave = '...'`
  — los envíos viejos quedan congelados como llegaron.
* Subir de versión sin romper histórico: `update encuestas set version = 2, slug='recepcion-v2'`
  y crear su catálogo nuevo.

## 🏨 Altas de clientes nuevos (mismo sistema para otros negocios)

Copiar `alta-hosteria.sql` → `alta-<cliente>.sql`: uuids nuevos, otro `slug`,
sus secciones/preguntas/opciones y su frase. La web genérica lee el catálogo de
la base; para usarla con otro cliente basta cambiar `clienteSlug`/`encuestaSlug`
en `js/supabase-config.js` (o parametrizarla, fase siguiente).

## 🧪 Prueba rápida por REST (sin la web)

```bash
# debe DEVOLVER id+token (no 404):
curl -X POST "https://baomalayoqesxpyrwuqt.supabase.co/rest/v1/rpc/encuesta_publica" \
  -H "apikey: <publishable>" -H "Authorization: Bearer <publishable>" \
  -H "Content-Type: application/json" \
  -d '{"p_cliente":"atahualpa","p_encuesta":"recepcion"}'

# un huésped anónimo NO puede leer:
curl "https://baomalayoqesxpyrwuqt.supabase.co/rest/v1/respuestas?select=*" \
  -H "apikey: <publishable>" -H "Authorization: Bearer <publishable>"
# → [] (RLS); con panel_datos sin frase → error 42501
```
