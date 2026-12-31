/* =============================================================
   Panel de administración · Encuestas de Recepción
   Hostería Municipal Atahualpa Yupanqui
   Login interno + estadísticas + listado + exportación.
   Datos: Supabase (vía Store) con fallback a localStorage.
   ============================================================= */
(function () {
  'use strict';

  var E = window.EncuestaConfig;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  /* Credenciales del panel (cara interna). En modo nube, la lectura de
     datos exige además la frase validada por hash en la base. */
  var USUARIO_OK = 'admin';
  var CLAVE_OK = '123456';

  var CACHE = [];   /* respuestas cargadas (nube o local) */
  var cargando = false;

  /* ------------------ Utilidades ------------------ */

  function escapeHtml(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtFechaCorta(iso) { /* 'YYYY-MM-DD' -> 'DD/MM/YYYY' */
    if (!iso) return '—';
    var p = iso.split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso;
  }

  function fmtFechaEnvio(iso) {
    if (!iso) return '—';
    var d = new Date(iso), p = function (n) { return String(n).padStart(2, '0'); };
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' · ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function promediar(vals) {
    if (!vals.length) return 0;
    return vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
  }

  function promedioRespuesta(r) {
    var v = [];
    E.secciones.forEach(function (s) {
      E.items[s].forEach(function (par) {
        var val = r.estrellas && r.estrellas[s] && r.estrellas[s][par[0]];
        if (val) v.push(val);
      });
    });
    return promediar(v);
  }

  function promedioSeccionGlobal(lista, seccion) {
    var v = [];
    lista.forEach(function (r) {
      E.items[seccion].forEach(function (par) {
        var val = r.estrellas && r.estrellas[seccion] && r.estrellas[seccion][par[0]];
        if (val) v.push(val);
      });
    });
    return promediar(v);
  }

  function contar(lista, fn) {
    var m = {};
    lista.forEach(function (r) {
      var k = fn(r);
      if (k) m[k] = (m[k] || 0) + 1;
    });
    return m;
  }

  function buscarFila(id) {
    for (var i = 0; i < CACHE.length; i++) { if (CACHE[i].id === id) return CACHE[i]; }
    return null;
  }

  /* ------------------ Login ------------------ */

  function iniciarSesion(usuario, clave) {
    return usuario.trim().toLowerCase() === USUARIO_OK && clave === CLAVE_OK;
  }

  function mostrarApp() {
    $('#pantalla-login').hidden = true;
    $('#pantalla-app').hidden = false;
    cargar();
  }

  function cerrarSesion() {
    sessionStorage.removeItem('hosteria_admin_ok');
    location.reload();
  }

  /* ------------------ Carga de datos ------------------ */

  function cargar() {
    if (cargando) return;
    cargando = true;
    $('#cargando-datos').hidden = false;

    /* conectar() resuelve true si hay config + supabase-js y la encuesta
       existe/está activa; si no, todo sigue en modo local */
    Store.conectar()
      .then(function (cloud) { return cloud ? Store.procesarPendientes() : 0; })
      .then(function () { return Store.listar(); })
      .then(function (lista) {
      CACHE = lista;
      cargando = false;
      $('#cargando-datos').hidden = true;
      render();
    }).catch(function () {
      CACHE = [];
      cargando = false;
      $('#cargando-datos').hidden = true;
      render();
      toast('⚠ No se pudieron leer los datos de Supabase. Verificá la conexión y que hayas ejecutado schema.sql + alta-hosteria.sql.');
    });
  }

  /* ------------------ Filtros ------------------ */

  function leerFiltros() {
    return {
      desde: $('#f-desde').value,
      hasta: $('#f-hasta').value,
      habitacion: $('#f-habitacion').value.trim().toLowerCase(),
      recepcionista: $('#f-recepcionista').value
    };
  }

  function aplicarFiltros(lista) {
    var f = leerFiltros();
    return lista.filter(function (r) {
      var fecha = (r.estadia && r.estadia.fecha) || '';
      if (f.desde && fecha && fecha < f.desde) return false;
      if (f.hasta && fecha && fecha > f.hasta) return false;
      if (f.habitacion && String((r.estadia && r.estadia.habitacion) || '').toLowerCase().indexOf(f.habitacion) === -1) return false;
      if (f.recepcionista && r.recepcionista !== f.recepcionista) return false;
      return true;
    });
  }

  /* ------------------ Render: KPIs y barras ------------------ */

  function barra(label, valor, max, sufijo, color) {
    var pct = max ? Math.round((valor / max) * 100) : 0;
    return '<div class="barra">' +
      '<div class="barra-cabeza"><span class="barra-label">' + escapeHtml(label) + '</span>' +
      '<span class="barra-valor">' + valor.toFixed(1).replace(/\.0$/, '') + sufijo + '</span></div>' +
      '<div class="barra-track"><div class="barra-fill" style="width:' + pct + '%;background:' + (color || 'var(--ocre)') + '"></div></div>' +
      '</div>';
  }

  function barraPct(label, n, total) {
    var pct = total ? Math.round((n / total) * 100) : 0;
    return '<div class="barra">' +
      '<div class="barra-cabeza"><span class="barra-label">' + escapeHtml(label) + '</span>' +
      '<span class="barra-valor">' + n + ' <small>(' + pct + '%)</small></span></div>' +
      '<div class="barra-track"><div class="barra-fill" style="width:' + pct + '%"></div></div>' +
      '</div>';
  }

  function renderResumen() {
    var lista = CACHE;
    var hay = lista.length > 0;
    $('#estado-vacio').hidden = hay || cargando;
    $('#contenido-resumen').hidden = !hay;
    if (!hay) return;

    /* Adaptar el mensaje del vacío según modo (por si vuelven a vaciarse) */
    $('#estado-vacio p').innerHTML = Store.esCloud()
      ? 'Todavía no hay respuestas enviadas a Supabase. Se cargan aquí apenas un huésped complete la encuesta.'
      : 'Las respuestas se guardan en el navegador donde se completa la encuesta. Usá la misma tablet / PC de recepción, o importá archivos JSON desde la pestaña <strong>Datos</strong>.';

    /* KPIs */
    var prom = promediar(lista.map(promedioRespuesta));
    var rec = contar(lista, function (r) { return r.general && r.general.recomendaria; });
    var vol = contar(lista, function (r) { return r.general && r.general.volveria; });
    var pctRec = Math.round(((rec['Sí'] || 0) / lista.length) * 100);
    var pctVol = Math.round(((vol['Sí'] || 0) / lista.length) * 100);

    var kpis = [
      { num: lista.length, lab: 'Encuestas', color: 'azul' },
      { num: prom.toFixed(1) + ' ★', lab: 'Promedio general', color: 'ocre' },
      { num: pctRec + '%', lab: 'Recomendarían', color: 'verde' },
      { num: pctVol + '%', lab: 'Volverían', color: 'terra' }
    ];
    $('#kpis').innerHTML = kpis.map(function (k) {
      return '<div class="kpi kpi-' + k.color + '"><strong>' + k.num + '</strong><span>' + k.lab + '</span></div>';
    }).join('');

    /* Promedio por sección */
    $('#bar-secciones').innerHTML = E.secciones.map(function (s) {
      return barra(E.nombres[s], promedioSeccionGlobal(lista, s), 5, ' ★', 'linear-gradient(90deg,var(--terracota),var(--ocre))');
    }).join('');

    /* Recepcionistas */
    var grupos = {};
    lista.forEach(function (r) {
      if (!r.recepcionista) return;
      grupos[r.recepcionista] = grupos[r.recepcionista] || [];
      E.items.recepcion.forEach(function (par) {
        var v = r.estrellas.recepcion && r.estrellas.recepcion[par[0]];
        if (v) grupos[r.recepcionista].push(v);
      });
    });
    var nombres = Object.keys(grupos).sort();
    $('#bar-recepcion').innerHTML = nombres.length
      ? nombres.map(function (n) {
          return barra(n + ' (' + grupos[n].length / E.items.recepcion.length + ' enc.)', promediar(grupos[n]), 5, ' ★', 'var(--azul)');
        }).join('')
      : '<p class="texto-suave">Sin datos.</p>';

    /* Experiencia general */
    var exp = contar(lista, function (r) { return r.general && r.general.experiencia; });
    $('#bar-experiencia').innerHTML = E.experiencias.map(function (x) {
      return barraPct(x, exp[x] || 0, lista.length);
    }).join('');

    /* Motivos */
    var mot = contar(lista, function (r) { return r.estadia && r.estadia.motivo; });
    $('#bar-motivo').innerHTML = E.motivos.map(function (m) {
      return barraPct(m, mot[m] || 0, lista.length);
    }).join('');

    /* Opiniones destacadas */
    var gusto = lista.map(function (r) { return r.opiniones && r.opiniones.gusto; }).filter(Boolean).slice(0, 3);
    var mejorar = lista.map(function (r) { return r.opiniones && r.opiniones.mejorar; }).filter(Boolean).slice(0, 3);
    $('#opiniones-resaltadas').innerHTML =
      '<div class="op-col"><h4>👍 Lo que más gustó</h4>' +
      (gusto.length ? gusto.map(function (t) { return '<p class="cita">' + escapeHtml(t) + '</p>'; }).join('') : '<p class="texto-suave">Sin comentarios.</p>') +
      '</div><div class="op-col"><h4>🔧 A mejorar</h4>' +
      (mejorar.length ? mejorar.map(function (t) { return '<p class="cita">' + escapeHtml(t) + '</p>'; }).join('') : '<p class="texto-suave">Sin comentarios.</p>') +
      '</div>';

    /* Últimas 5 */
    $('#ultimas').innerHTML = '<div class="mini-lista">' + lista.slice(0, 5).map(function (r) {
      return '<button type="button" class="mini" data-ver="' + r.id + '">' +
        '<span>' + fmtFechaCorta(r.estadia.fecha) + ' · Hab. ' + escapeHtml(r.estadia.habitacion) + '</span>' +
        '<strong>' + promedioRespuesta(r).toFixed(1) + ' ★</strong></button>';
    }).join('') + '</div>';

    $$('#ultimas [data-ver]').forEach(function (b) {
      b.addEventListener('click', function () { abrirDetalle(b.dataset.ver); });
    });
  }

  /* ------------------ Render: listado ------------------ */

  function renderLista() {
    var lista = aplicarFiltros(CACHE);

    var sel = $('#f-recepcionista');
    if (sel.options.length === 1) {
      E.recepcionistas.forEach(function (n) {
        var o = document.createElement('option');
        o.value = n; o.textContent = n;
        sel.appendChild(o);
      });
    }

    if (!lista.length) {
      $('#lista-encuestas').innerHTML =
        '<div class="card vacio"><div class="vacio-icono">🔍</div><h2>Sin resultados</h2>' +
        '<p>' + (CACHE.length ? 'No hay encuestas que coincidan con los filtros aplicados.' : 'Todavía no hay encuestas cargadas.') + '</p></div>';
      return;
    }

    var filas = lista.map(function (r) {
      var p = promedioRespuesta(r);
      var color = p >= 4.5 ? 'verde' : p >= 3.5 ? 'ocre' : p >= 2.5 ? 'terra' : 'rojo';
      return '<tr>' +
        '<td>' + fmtFechaCorta(r.estadia.fecha) + '<br><small>' + fmtFechaEnvio(r.completado) + '</small></td>' +
        '<td>' + escapeHtml(r.estadia.habitacion) + '</td>' +
        '<td>' + escapeHtml(r.recepcionista || '—') + '</td>' +
        '<td>' + escapeHtml((r.general && r.general.experiencia) || '—') + '</td>' +
        '<td><span class="chip-nota chip-' + color + '">' + p.toFixed(1) + ' ★</span></td>' +
        '<td class="acciones">' +
          '<button type="button" class="btn btn-mini" data-ver="' + r.id + '">Ver</button> ' +
          '<button type="button" class="btn btn-mini btn-peligro" data-borrar="' + r.id + '">✕</button>' +
        '</td></tr>';
    }).join('');

    $('#lista-encuestas').innerHTML =
      '<div class="card tabla-wrap"><table class="tabla"><thead><tr>' +
      '<th>Estadía</th><th>Hab.</th><th>Recepción</th><th>Experiencia</th><th>Prom.</th><th></th>' +
      '</tr></thead><tbody>' + filas + '</tbody></table></div>';

    $$('#lista-encuestas [data-ver]').forEach(function (b) {
      b.addEventListener('click', function () { abrirDetalle(b.dataset.ver); });
    });
    $$('#lista-encuestas [data-borrar]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!confirm('¿Eliminar esta encuesta? No se puede deshacer.')) return;
        var fila = buscarFila(b.dataset.borrar);
        b.disabled = true;
        Store.borrar(b.dataset.borrar, fila && fila._db).then(function (ok) {
          if (ok) { toast('Encuesta eliminada.'); cargar(); }
          else { toast('La respuesta ya no existe.'); cargar(); }
        }).catch(function () {
          b.disabled = false;
          toast('No se pudo eliminar (¿caída de conexión?).');
        });
      });
    });
  }

  /* ------------------ Detalle (modal) ------------------ */

  function estrellasGlf(v) {
    return '<span class="glif">' + '★'.repeat(v || 0) + '<span class="apagada">' + '★'.repeat(5 - (v || 0)) + '</span></span>' +
      ' <small>' + (v ? E.significado[v] : 'Sin calificar') + '</small>';
  }

  function filaTexto(tit, val) {
    return '<div class="d-texto"><span>' + tit + '</span><p>' + (val ? escapeHtml(val) : '<i class="texto-suave">Sin respuesta</i>') + '</p></div>';
  }

  function abrirDetalle(id) {
    var r = buscarFila(id);
    if (!r) return;
    var secs = E.secciones.map(function (s) {
      return '<div class="d-seccion"><h4>' + escapeHtml(E.nombres[s]) + '</h4>' +
        E.items[s].map(function (par) {
          var v = r.estrellas && r.estrellas[s] && r.estrellas[s][par[0]];
          return '<div class="d-item"><span>' + escapeHtml(par[1]) + '</span>' + estrellasGlf(v) + '</div>';
        }).join('') + '</div>';
    }).join('');

    var g = r.general || {}, o = r.opiniones || {};
    $('#modal-contenido').innerHTML =
      '<div class="d-info">' +
        '<span><b>Estadía:</b> ' + fmtFechaCorta(r.estadia.fecha) + '</span>' +
        '<span><b>Habitación:</b> ' + escapeHtml(r.estadia.habitacion) + '</span>' +
        '<span><b>Primera vez:</b> ' + escapeHtml(r.estadia.primeraVisita || '—') + '</span>' +
        '<span><b>Motivo:</b> ' + escapeHtml(r.estadia.motivo === 'Otro' && r.estadia.motivoOtro ? 'Otro: ' + r.estadia.motivoOtro : (r.estadia.motivo || '—')) + '</span>' +
        '<span><b>Recepcionista:</b> ' + escapeHtml(r.recepcionista || '—') + '</span>' +
        '<span><b>Enviada:</b> ' + fmtFechaEnvio(r.completado) + '</span>' +
      '</div>' + secs +
      '<div class="d-seccion"><h4>Evaluación general</h4>' +
        '<div class="d-item"><span>Experiencia general</span><b>' + escapeHtml(g.experiencia || '—') + '</b></div>' +
        '<div class="d-item"><span>Cumplió expectativas</span><b>' + escapeHtml(g.expectativas || '—') + '</b></div>' +
        '<div class="d-item"><span>¿Recomendaría?</span><b>' + escapeHtml(g.recomendaria || '—') + '</b></div>' +
        '<div class="d-item"><span>¿Volvería?</span><b>' + escapeHtml(g.volveria || '—') + '</b></div>' +
      '</div>' +
      '<div class="d-seccion"><h4>Opiniones y sugerencias</h4>' +
        filaTexto('Lo que más gustó', o.gusto) +
        filaTexto('A mejorar', o.mejorar) +
        filaTexto('Inconveniente', (o.inconveniente || '—') + (o.inconveniente === 'Sí' && o.inconvenienteDetalle ? ': ' + o.inconvenienteDetalle : '')) +
        filaTexto('Sugerencia', o.sugerencia) +
      '</div>';
    $('#modal').hidden = false;
    document.body.classList.add('sin-scroll');
  }

  function cerrarModal() {
    $('#modal').hidden = true;
    document.body.classList.remove('sin-scroll');
  }

  /* ------------------ Datos / exportación ------------------ */

  function renderDatos() {
    var cloud = Store.esCloud();
    var pendientes = Store.cantPendientes ? Store.cantPendientes() : 0;

    if (cloud) {
      $('#info-storage').textContent =
        'Modo Supabase: ' + CACHE.length + ' respuestas centralizadas (cliente "' +
        (window.SupabaseConfig.clienteSlug || '') + '")' +
        (pendientes ? ' + ' + pendientes + ' pendiente(s) por reenviar.' : '.');
      $('#nota-supabase').innerHTML =
        '✅ Conectado a <strong>Supabase</strong>. Las respuestas de cualquier celular llegan solas; ' +
        'no hace falta importar archivos. El <code>token</code> y la frase del panel se cambian en la base ' +
        '(ver <code>supabase/alta-hosteria.sql</code>).';
    } else {
      var bytes = (localStorage.getItem('hosteria_encuestas_v1') || '').length;
      $('#info-storage').textContent =
        CACHE.length + ' encuestas guardadas en este navegador (' +
        Math.max(1, Math.round(bytes / 1024)) + ' KB aprox.)' +
        (pendientes ? ' + ' + pendientes + ' pendiente(s) por reenviar.' : '.');
      $('#nota-supabase').innerHTML =
        '🔌 Modo local (sin Supabase). Cuando conectemos la base (<code>schema.sql</code> + ' +
        '<code>alta-hosteria.sql</code> + <code>js/supabase-config.js</code>), las encuestas de todos ' +
        'los celulares aparecerán aquí en tiempo real, sin importar archivos.';
    }
    /* Importar y purga total solo tienen sentido en modo local */
    $('#card-importar').hidden = cloud;
    $('#btn-borrar-todo').hidden = cloud;
  }

  function exportarCSV() {
    if (!CACHE.length) return toast('No hay encuestas para exportar.');
    Store.descargar('encuestas-hosteria-' + Date.now() + '.csv', Store.aCSV(CACHE), 'text/csv;charset=utf-8');
  }

  function exportarJSON() {
    if (!CACHE.length) return toast('No hay encuestas para exportar.');
    Store.descargar('encuestas-hosteria-' + Date.now() + '.json', Store.aJSON(CACHE), 'application/json');
  }

  function importar(file) {
    var lector = new FileReader();
    lector.onload = function () {
      try {
        var datos = JSON.parse(lector.result);
        var n = Store.importar(datos);
        toast(n ? n + ' encuesta(s) importada(s) correctamente.' : 'No se importaron respuestas nuevas (¿formato incorrecto o duplicadas?).');
        cargar();
      } catch (e) {
        toast('El archivo no es un JSON válido de encuestas.');
      }
    };
    lector.readAsText(file, 'utf-8');
  }

  /* ------------------ Navegación y arranque ------------------ */

  function render() {
    renderResumen();
    renderLista();
    renderDatos();
  }

  var tToast = null;
  var iniciado = false;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    el.classList.add('visible');
    clearTimeout(tToast);
    tToast = setTimeout(function () {
      el.classList.remove('visible');
      setTimeout(function () { el.hidden = true; }, 300);
    }, 3200);
  }

  function init() {
    if (iniciado) return;
    iniciado = true;
    /* Login */
    $('#form-login').addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (iniciarSesion($('#login-user').value, $('#login-pass').value)) {
        sessionStorage.setItem('hosteria_admin_ok', '1');
        mostrarApp();
      } else {
        $('#login-error').hidden = false;
        $('#login-pass').select();
      }
    });
    $('#btn-logout').addEventListener('click', cerrarSesion);

    /* Pestañas */
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        $$('.tab').forEach(function (x) {
          x.classList.toggle('sel', x === t);
          x.setAttribute('aria-selected', x === t ? 'true' : 'false');
        });
        $$('.panel').forEach(function (p) { p.hidden = p.id !== 'tab-' + t.dataset.tab; });
      });
    });

    /* Filtros */
    ['#f-desde', '#f-hasta', '#f-habitacion', '#f-recepcionista'].forEach(function (sel) {
      $(sel).addEventListener('input', renderLista);
    });
    $('#f-limpiar').addEventListener('click', function () {
      ['#f-desde', '#f-hasta', '#f-habitacion', '#f-recepcionista'].forEach(function (s) { $(s).value = ''; });
      renderLista();
    });

    /* Botón de recarga manual */
    var recargar = $('#btn-recargar');
    if (recargar) recargar.addEventListener('click', function () { cargar(); toast('Datos actualizados.'); });

    /* Datos */
    $('#btn-csv').addEventListener('click', exportarCSV);
    $('#btn-json').addEventListener('click', exportarJSON);
    $('#input-importar').addEventListener('change', function () {
      if (this.files && this.files[0]) importar(this.files[0]);
      this.value = '';
    });
    $('#btn-borrar-todo').addEventListener('click', function () {
      var n = CACHE.length;
      if (!n) return toast('No hay encuestas guardadas en este dispositivo.');
      if (confirm('¿Borrar las ' + n + ' encuestas de este dispositivo? Descargá antes un JSON como respaldo.') &&
          confirm('Última confirmación: se eliminarán definitivamente. ¿Continuar?')) {
        Store.limpiarTodo();
        toast('Se borraron todas las encuestas.');
        cargar();
      }
    });

    /* Modal */
    $$('#modal [data-cerrar]').forEach(function (b) { b.addEventListener('click', cerrarModal); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') cerrarModal(); });

    /* Sesión previa */
    if (sessionStorage.getItem('hosteria_admin_ok') === '1') mostrarApp();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
