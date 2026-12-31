/* =============================================================
   Capa de datos de la encuesta (store.js) · modo dual
   ------------------------------------------------------------
   - SI hay js/supabase-config.js con URL+clave y la librería
     supabase-js cargada  → las respuestas van a Supabase
     (tablas del proyecto; ver supabase/schema.sql).
   - SI NO (o sin señal) → sigue funcionando con localStorage,
     con una COLA de pendientes que se reenvía solita cuando
     vuelve la conexión. Ninguna respuesta se pierde.
   El borrador del huésped siempre es local (para reanudar).
   ============================================================= */
(function () {
  'use strict';

  var ENCUESTAS_KEY = 'hosteria_encuestas_v1';
  var BORRADOR_KEY = 'hosteria_borrador_v1';
  var PENDIENTES_KEY = 'hosteria_pendientes_v1';

  var sb = null;                                    // cliente supabase-js
  var meta = { id: null, token: null, cliente: null, encuesta: null };

  function cfg() { return window.SupabaseConfig || {}; }

  function cloudListo() { return !!(sb && meta.id && meta.token); }

  /* ---------- helpers localStorage (modo local + cola) ---------- */

  function leerTodo() {
    try { return JSON.parse(localStorage.getItem(ENCUESTAS_KEY)) || []; }
    catch (e) { return []; }
  }
  function escribirTodo(lista) {
    localStorage.setItem(ENCUESTAS_KEY, JSON.stringify(lista));
  }
  function colaGet() {
    try { return JSON.parse(localStorage.getItem(PENDIENTES_KEY)) || []; }
    catch (e) { return []; }
  }
  function colaSet(a) { localStorage.setItem(PENDIENTES_KEY, JSON.stringify(a)); }
  function encolar(respuesta) {
    var a = colaGet();
    for (var i = 0; i < a.length; i++) { if (a[i].id === respuesta.id) return; }
    a.push(respuesta);
    colaSet(a);
  }
  function descolar(id) {
    colaSet(colaGet().filter(function (r) { return r.id !== id; }));
  }

  /* ---------- inserción en la nube ---------- */

  function insertarNube(respuesta) {
    return sb.from('respuestas')
      .insert({
        encuesta_id: meta.id,
        token_publico: meta.token,
        datos: respuesta,
        origen: 'web'
      })
      .then(function (res) { return !res.error; });
  }

  var Store = {

    crearId: function () {
      return 'enc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    },

    /* Lee la configuración, crea el cliente y resuelve id+token de la
       encuesta activa vía RPC encuesta_publica(). Nunca lanza: si algo
       falla, la app sigue en modo local. Devuelve Promise<boolean>. */
    conectar: function () {
      var c = cfg();
      if (!window.supabase || !c.url || !c.key || !c.clienteSlug || !c.encuestaSlug) {
        return Promise.resolve(false);
      }
      try { sb = window.supabase.createClient(c.url, c.key); }
      catch (e) { sb = null; return Promise.resolve(false); }
      meta.cliente = c.clienteSlug;
      meta.encuesta = c.encuestaSlug;
      return sb.rpc('encuesta_publica', { p_cliente: meta.cliente, p_encuesta: meta.encuesta })
        .then(function (res) {
          var fila = res.data && res.data[0];
          if (res.error || !fila || !fila.id) { sb = null; return false; }
          meta.id = fila.id;
          meta.token = fila.token_publico;
          return true;
        })
        .catch(function () { return false; });
    },

    esCloud: function () { return cloudListo(); },

    /* Reenvía la cola de respuestas que quedaron sin enviar.
       Devuelve Promise<cantidad reenviada>. */
    procesarPendientes: function () {
      if (!cloudListo()) return Promise.resolve(0);
      var pendientes = colaGet();
      if (!pendientes.length) return Promise.resolve(0);
      var ok = 0;
      return pendientes.reduce(function (cadena, r) {
        return cadena.then(function () {
          return insertarNube(r).then(function (exito) {
            if (exito) { descolar(r.id); ok++; }
          });
        });
      }, Promise.resolve()).then(function () { return ok; });
    },

    cantPendientes: function () { return colaGet().length; },

    /* Envío principal: nube → si falla, cola. Local → guarda aquí.
       Nunca rechaza; resuelve 'cloud' | 'pendiente' | 'local'. */
    guardar: function (respuesta) {
      if (cloudListo()) {
        return insertarNube(respuesta).then(function (exito) {
          if (exito) return 'cloud';
          encolar(respuesta);
          return 'pendiente';
        }).catch(function () {
          encolar(respuesta);
          return 'pendiente';
        });
      }
      var l = leerTodo();
      l.unshift(respuesta);
      escribirTodo(l);
      return Promise.resolve('local');
    },

    /* Listado para el panel. En nube usa la RPC panel_datos (protegida
       por la frase del admin); cada objeto trae ._db con el id real de
       la fila (para poder borrar). Devuelve Promise<array>. */
    listar: function () {
      if (cloudListo()) {
        return sb.rpc('panel_datos', { p_frase: cfg().panelFrase || '', p_cliente: meta.cliente })
          .then(function (res) {
            if (res.error) return Promise.reject(res.error);
            return (res.data || []).map(function (fila) {
              var d = fila.datos || {};
              d._db = fila.db;
              return d;
            });
          });
      }
      return Promise.resolve(leerTodo());
    },

    /* Borrador: siempre local (el panel no lo usa) */
    guardarBorrador: function (datos) {
      try { localStorage.setItem(BORRADOR_KEY, JSON.stringify(datos)); } catch (e) { /* modo privado */ }
    },
    obtenerBorrador: function () {
      try { return JSON.parse(localStorage.getItem(BORRADOR_KEY)); } catch (e) { return null; }
    },
    limpiarBorrador: function () { localStorage.removeItem(BORRADOR_KEY); },

    /* Borrar una respuesta. En nube necesita fila ._db; en modo local, id. */
    borrar: function (id, dbId) {
      if (cloudListo()) {
        var fila = dbId || id;
        return sb.rpc('panel_borrar', { p_frase: cfg().panelFrase || '', p_id: fila })
          .then(function (res) {
            if (res.error) return Promise.reject(res.error);
            return res.data === true;
          });
      }
      escribirTodo(leerTodo().filter(function (r) { return r.id !== id; }));
      return Promise.resolve(true);
    },

    /* Fusiona respuestas importadas (solo sentido: nube → archivo JSON local). */
    importar: function (arr) {
      if (!Array.isArray(arr)) return 0;
      var lista = leerTodo();
      var ids = {};
      lista.forEach(function (r) { ids[r.id] = true; });
      var nuevos = 0;
      arr.forEach(function (r) {
        if (r && r.id && !ids[r.id] && r.estadia) { lista.push(r); ids[r.id] = true; nuevos++; }
      });
      lista.sort(function (a, b) { return (b.completado || '').localeCompare(a.completado || ''); });
      escribirTodo(lista);
      return nuevos;
    },

    limpiarTodo: function () { localStorage.removeItem(ENCUESTAS_KEY); },

    /* ---------- Exportación (funciona igual sobre datos de nube) ---------- */

    aCSV: function (lista) {
      var cols = window.EncuestaConfig.columnas();
      function esc(v) {
        var s = (v === null || v === undefined) ? '' : String(v);
        return '"' + s.replace(/"/g, '""') + '"';
      }
      var lineas = [cols.map(function (c) { return esc(c[0]); }).join(';')];
      lista.forEach(function (r) {
        lineas.push(cols.map(function (c) { return esc(c[1](r)); }).join(';'));
      });
      return '\uFEFF' + lineas.join('\r\n');
    },

    aJSON: function (lista) {
      /* ._db es interno de la nube: no lo exportamos */
      return JSON.stringify(lista.map(function (r) {
        var copia = JSON.parse(JSON.stringify(r));
        delete copia._db;
        return copia;
      }), null, 2);
    },

    descargar: function (nombre, contenido, tipo) {
      var blob = new Blob([contenido], { type: tipo });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    }
  };

  window.Store = Store;
})();
