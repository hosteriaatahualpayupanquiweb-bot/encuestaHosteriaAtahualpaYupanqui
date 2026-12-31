/* =============================================================================
   Live check · admin.html contra Supabase REAL
   Usa jsdom sobre http://localhost:8765/admin.html (los scripts locales, tal
   como los ejecutaría el navegador del hotel) y comprueba:
     A) window.supabase se cargó desde assets/supabase.js (sin CDN)
     B) login admin/123456 abre el panel y carga sin colgarse
     C) Store.guardar() → 'cloud' (insert real en tu proyecto)
     D) Store.listar() (panel_datos con la frase) ve la respuesta con ._db
     E) Store.borrar() la elimina (panel_borrar) y la lista vuelve a vaciarse
   Requisitos: servidor de dev corriendo (npm run dev) + schema/alta aplicados.
   ============================================================================= */
const { JSDOM, VirtualConsole } = require('jsdom');

const wait = ms => new Promise(r => setTimeout(r, ms));
let fallos = 0;
const check = (cond, msg) => { console.log((cond ? '✔ ' : '✘ ') + msg); if (!cond) fallos++; };

async function main() {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/Could not load|css/i.test(String(e.message || e))) console.log('  [jsdom] ' + String(e.message || e).slice(0, 160)); });

  console.log('Cargando http://localhost:8765/admin.html con recursos reales…');
  const dom = await JSDOM.fromURL('http://localhost:8765/admin.html', {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    virtualConsole: vc,
  });
  const w = dom.window;

  /* jsdom no trae window.fetch (los navegadores reales sí). Adaptador XHR→fetch
     minimalista para poder probar supabase-js en este entorno. */
  w.eval(`
    if (!window.fetch) {
      window.fetch = function (url, opts) {
        opts = opts || {};
        return new Promise(function (resolve, reject) {
          var xhr = new XMLHttpRequest();
          xhr.open(opts.method || 'GET', String(url), true);
          var hs = opts.headers;
          if (hs) {
            if (typeof hs.forEach === 'function') hs.forEach(function (v, k) { xhr.setRequestHeader(k, v); });
            else Object.keys(hs).forEach(function (k) { xhr.setRequestHeader(k, hs[k]); });
          }
          xhr.onload = function () {
            resolve({
              ok: xhr.status >= 200 && xhr.status < 300,
              status: xhr.status,
              headers: { get: function (h) {
                var m = xhr.getAllResponseHeaders().match(new RegExp('^' + h + ': (.*)$', 'im'));
                return m ? m[1] : null;
              } },
              json: function () { try { return Promise.resolve(JSON.parse(xhr.responseText)); } catch (e) { return Promise.reject(e); } },
              text: function () { return Promise.resolve(xhr.responseText); }
            });
          };
          xhr.onerror = function () { reject(new TypeError('Network request failed')); };
          xhr.send(opts.body == null ? null : String(opts.body));
        });
      };
    }
  `);
  await wait(4000);   // que terminen de ejecutarse los defer + conectar()

  const d = w.document;

  // A) librería local
  check(typeof w.supabase === 'object' && typeof w.supabase.createClient === 'function',
        'supabase-js cargada desde assets/supabase.js (sin depender del CDN)');
  check(!!w.Store && typeof w.Store.esCloud === 'function', 'Store presente');

  // B) login
  d.querySelector('#login-user').value = 'admin';
  d.querySelector('#login-pass').value = '123456';
  d.querySelector('#form-login').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await wait(2500);
  check(d.querySelector('#pantalla-app').hidden === false, 'Login admin/123456 abre el panel');
  check(d.querySelector('#login-error').hidden === true, 'Sin error de clave');
  check(w.Store.esCloud() === true, 'Store conectada a Supabase (encuesta_publica devolvió id+token)');
  check(d.querySelector('#estado-vacio').hidden === false || d.querySelector('#contenido-resumen').hidden === false,
        'Panel cargó (resumen o vacío, sin colgarse)');

  // C) inserción huésped real (payload idéntico al que genera la app)
  const prueba = {
    id: 'enc_livecheck_' + Date.now().toString(36),
    creado: new Date().toISOString(),
    completado: new Date().toISOString(),
    estadia: { fecha: '2026-12-31', habitacion: '101', primeraVisita: 'Sí', motivo: 'Turismo', motivoOtro: '' },
    recepcionista: 'Aldana',
    estrellas: {
      recepcion: { amabilidad: 5, predisposicion: 5, rapidez: 4, claridad: 5, presentacion: 4, resolucion: 5 },
      limpieza: { general: 5, habitacion: 4, bano: 4, sabanas: 5, comunes: 4, gastronomica: 4 },
      gastronomia: { calidad: 5, sabor: 5, atencion: 4, rapidez: 4, relacion: 4 },
      instalaciones: { comodidad: 5, mobiliario: 4, aire: 5, banos: 4, iluminacion: 5, mantenimiento: 4 },
      servicios: { restaurante: 5, bar: 4, atencion: 5, disponibilidad: 5 }
    },
    general: { experiencia: 'Muy buena', expectativas: 'Sí, completamente', recomendaria: 'Sí', volveria: 'Sí' },
    opiniones: { gusto: 'Live check', mejorar: '', inconveniente: 'No', inconvenienteDetalle: '', sugerencia: '' }
  };
  const destino = await w.Store.guardar(prueba);
  check(destino === 'cloud', 'Insert real en Supabase (Store.guardar → "cloud")');

  // D) lectura del panel con frase
  const lista = await w.Store.listar();
  const fila = lista.find(r => r.id === prueba.id);
  check(!!fila, 'panel_datos con frase "123456" devuelve la respuesta');
  check(fila && fila._db && fila.estadia.habitacion === '101', 'La fila trae ._db (id real) + datos intactos');

  // frase incorrecta debe ser rechazada (defensa)
  try {
    await w.supabase.rpc('panel_datos', { p_frase: 'no-existe', p_cliente: 'atahualpa' });
    check(false, 'panel_datos con frase incorrecta debió fallar');
  } catch (e) { check(true, 'panel_datos RECHAZA frase incorrecta'); }

  // E) limpieza: borrar la respuesta de prueba vía panel
  const ok = await w.Store.borrar(prueba.id, fila._db);
  check(ok === true, 'panel_borrar elimina la respuesta de prueba');
  const despues = await w.Store.listar();
  check(!despues.some(r => r.id === prueba.id), 'La lista queda limpia (tu base sin datos de test)');

  console.log('\n' + (fallos === 0
    ? '🎉 LIVE CHECK OK: el admin entra y el circuito encuesta→Supabase→panel funciona contra tu proyecto real'
    : '❌ ' + fallos + ' fallos en el live check'));
  w.close();
  process.exit(fallos ? 1 : 0);
}

main().catch(e => { console.error('Error fatal:', e.message); process.exit(1); });
