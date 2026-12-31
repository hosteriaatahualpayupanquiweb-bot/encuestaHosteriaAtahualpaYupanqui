# 🏨 Encuesta de Recepción · Hostería Municipal Atahualpa Yupanqui

Web profesional de la **Encuesta de Recepción** (basada en `ENCUESTA RECEPCION.pdf`),
diseñada **mobile-first** (primero celular, luego web) como un asistente de **9 pasos**.

## Páginas

| Archivo | Descripción |
|---|---|
| `index.html` | Encuesta para huéspedes (wizard con pasos, estrellas táctiles, guardado de borrador) |
| `admin.html` | Panel de administración: login, estadísticas, listado con filtros, detalle, exportar/importar |

**Acceso al panel:** usuario `admin` · clave `123456`. En modo Supabase la
lectura de datos exige además la **frase validada por hash en la base**
(cambiarla: ver `supabase/README.md`).

## Estructura

```
├── index.html          Encuesta huéspedes
├── admin.html          Panel admin
├── css/styles.css      Estilos de la encuesta
├── css/admin.css       Estilos del panel
├── js/config.js        Preguntas y opciones (extraídas del PDF) — comparten ambos
├── js/store.js         ⭐ Capa única de datos (hoy localStorage, mañana Supabase)
├── js/app.js           Wizard de la encuesta
├── js/admin.js         Lógica del panel (estadísticas, filtros, CSV)
├── js/supabase-config.js  ⭐ URL, publishable key y frase del panel (Supabase)
├── server.js           Servidor de desarrollo para `npm run dev` (Node puro)
├── assets/             Foto de fachada + logo + supabase.js (librería local,
│                       sin depender de internet ni CDN)
└── supabase/
    ├── schema.sql      Solo estructura (tablas, triggers, RLS, RPCs)
    ├── alta-hosteria.sql  Alta real de tu encuesta (correr una vez)
    └── README.md       Activación paso a paso
```

## Cómo usar

### Opción 1 (recomendada): `npm run dev`

```bash
npm install     # solo la primera vez (jsdom para los tests; el server no usa dependencias)
npm run dev     # o npm start
```

Levanta un servidor de desarrollo (Node puro, en `server.js`) y muestra:

```
📝 Encuesta:  http://localhost:8765/
🛠  Panel:     http://localhost:8765/admin.html   (admin / 123456)
📱 Celular:   http://192.168.x.x:8765/            (misma red Wi-Fi)
```

Antigravity (y cualquier IDE) detecta el script `dev` y ofrece correrlo con un clic.
Si el puerto 8765 está ocupado, prueba el siguiente automáticamente. Con
`NO_OPEN=1` evita que se abra el navegador solo.

### Opción 2: abrir los archivos directo

Todo es HTML + CSS + JS puro: `index.html` funciona incluso con doble clic, o en
cualquier hosting estático (IIS, nginx, GitHub Pages, Netlify…).

- Huéspedes: abrir la encuesta en el celular (idealmente mostrar un **código QR**
  apuntando a la URL) o la tablet de recepción.
- Sin Supabase ejecutado (o sin señal), las respuestas quedan en el navegador
  (localStorage) y el panel funciona igual; con conexión, se centralizan solas.
- Administración: en el equipo del hotel, abrir `admin.html`, revisar estadísticas y
  exportar **CSV** (Excel, separador `;`) o **JSON**.
- En modo local, encuestas hechas en otros celulares pueden sumarse al panel con
  **“Importar JSON”** (pestaña Datos).

## ☁️ Conexión a Supabase (ya cableada, falta un paso tuyo)

La web ya apunta a tu proyecto (`js/supabase-config.js`). Para que las respuestas
lleguen a la base, ejecutá **una sola vez** en Supabase → SQL Editor:

1. `supabase/schema.sql` → Run *(solo estructura: tablas, triggers, RLS, RPCs)*
2. `supabase/alta-hosteria.sql` → Run *(tu cliente + las 42 preguntas + frase del panel)*

Detalle, verificación y mantenimiento (rotar token, cambiar clave, dar de alta
otros clientes): **`supabase/README.md`**.

```
clientes ──┬── encuestas (token_publico, versión)
           │      └── secciones ── preguntas ── opciones
           ├── respuestas   ← datos JSONB de la app + columnas derivadas
           │                   (promedio, recepcionista, fecha_estadia… por trigger)
           ├── respuesta_items ← 1 fila por pregunta respondida (analítica SQL)
           └── miembros     ← (futuro) usuarios de Supabase Auth por cliente
```

## 🐙 Publicar en GitHub Pages

1. Creá el repo y subí la carpeta (`git init -b main`, `git add .`, `git commit`,
   `git remote add origin …`, `git push -u origin main`).
2. En GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a
   branch** → rama `main` / carpeta `/ (root)` → Save.
3. En ~1 minuto la web está en `https://<tu-usuario>.github.io/<repo>/`
   (la encuesta en `/` y el admin en `/admin.html`).
4. Generá un **código QR** apuntando a esa URL para el mostrador de recepción.

> 🔒 La `publishable key` en el repo es pública por diseño (RLS protege las tablas:
> con ella no se puede leer nada). **Nunca** subas la `secret`/`service_role` key.
> Antes de publicar, cambiá la clave del panel `123456` por la tuya
> (SQL + `js/supabase-config.js`, instrucciones en `supabase/README.md`).

## Notas de diseño

- Paleta y tipografías inspiradas en la fachada y el logo (crema, piedra, terracota,
  ocre y azul; Playfair Display + Inter con fallbacks de sistema).
- Estrellas táctiles grandes (objetivo ≥ 44 px), validación por paso, animaciones
  suaves y `prefers-reduced-motion` respetado.
- La frase de bienvenida del PDF venía como encabezado sin texto: se redactó una
  propia en `index.html` (puede editarse ahí mismo).
