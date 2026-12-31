/* =============================================================
   Encuesta de Recepción · Hostería Municipal Atahualpa Yupanqui
   Wizard paso a paso, mobile-first, con guardado automático.
   ============================================================= */
(function () {
  'use strict';

  var E = window.EncuestaConfig;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  /* ------------------ Estado de la respuesta ------------------ */

  function hoyISO() {
    var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function nuevoEstado() {
    var est = {
      paso: 0,
      estadia: { fecha: hoyISO(), habitacion: '', primeraVisita: '', motivo: '', motivoOtro: '' },
      recepcionista: '',
      estrellas: {},
      general: { experiencia: '', expectativas: '', recomendaria: '', volveria: '' },
      opiniones: { gusto: '', mejorar: '', inconveniente: '', inconvenienteDetalle: '', sugerencia: '' }
    };
    E.secciones.forEach(function (s) { est.estrellas[s] = {}; });
    return est;
  }

  var estado = nuevoEstado();

  function mergeDeep(target, src) {
    for (var k in src) {
      if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
      if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k])) {
        target[k] = mergeDeep(target[k] || {}, src[k]);
      } else if (src[k] !== undefined && src[k] !== null) {
        target[k] = src[k];
      }
    }
    return target;
  }

  function getNested(obj, path) {
    return path.split('.').reduce(function (o, k) { return o ? o[k] : undefined; }, obj);
  }
  function setNested(obj, path, val) {
    var ks = path.split('.'), last = ks.pop();
    var t = ks.reduce(function (o, k) { return o[k] = o[k] || {}; }, obj);
    t[last] = val;
  }

  /* ------------------ Construcción dinámica ------------------ */

  /* Chips de recepcionistas desde la config (idempotente) */
  function construirChipsRecepcionistas() {
    var cont = $('[data-group="recepcionista"]');
    if (!cont) return;
    cont.innerHTML = '';
    E.recepcionistas.forEach(function (nom) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.dataset.valor = nom;
      b.textContent = nom;
      cont.appendChild(b);
    });
  }

  /* Construye las estrellas de cada sección (idempotente: limpia antes) */
  function construirEstrellas() {
    $$('[data-estrellas]').forEach(function (cont) {
      cont.innerHTML = '';
      var seccion = cont.dataset.estrellas;
      E.items[seccion].forEach(function (par, idx) {
        var item = document.createElement('div');
        item.className = 'star-item';
        item.dataset.key = par[0];
        var botones = '';
        for (var v = 1; v <= 5; v++) {
          botones += '<button type="button" class="star" data-valor="' + v + '" role="radio" aria-checked="false" ' +
                     'aria-label="' + v + ' estrellas (' + E.significado[v] + ')">★</button>';
        }
        item.innerHTML =
          '<div class="star-pregunta"><span class="star-num">' + (idx + 1) + '</span>' +
          '<p>' + par[1] + '</p></div>' +
          '<div class="stars-row" role="radiogroup" aria-label="' + par[1] + '">' + botones + '</div>' +
          '<p class="star-leyenda" aria-live="polite"></p>';
        cont.appendChild(item);
      });
      cont.addEventListener('click', function (ev) {
        var btn = ev.target.closest('.star');
        if (!btn) return;
        var item = btn.closest('.star-item');
        estado.estrellas[seccion][item.dataset.key] = parseInt(btn.dataset.valor, 10);
        pintarItemEstrellas(seccion, item.dataset.key);
        marcarOK(item);
        autoguardar();
      });
    });
  }

  function pintarItemEstrellas(seccion, key) {
    var item = $('#stars-' + seccion + ' .star-item[data-key="' + key + '"]');
    if (!item) return;
    var v = estado.estrellas[seccion][key] || 0;
    $$('.star', item).forEach(function (b) {
      var val = parseInt(b.dataset.valor, 10);
      b.classList.toggle('on', val <= v);
      b.setAttribute('aria-checked', val === v ? 'true' : 'false');
    });
    $('.star-leyenda', item).textContent = v ? E.significado[v] : '';
  }

  function marcarOK(el) { if (el) el.classList.remove('invalid'); }

  /* ------------------ Reflexar estado en la UI ------------------ */

  function pintarEstadoEnUI() {
    $$('[data-campo]').forEach(function (el) {
      var v = getNested(estado, el.dataset.campo);
      if (v !== undefined && v !== null) el.value = v;
    });
    $$('.chips').forEach(function (grupo) {
      var v = getNested(estado, grupo.dataset.group);
      $$('.chip', grupo).forEach(function (c) {
        var sel = c.dataset.valor === v;
        c.classList.toggle('sel', sel);
        c.setAttribute('aria-pressed', sel ? 'true' : 'false');
      });
    });
    E.secciones.forEach(function (s) {
      $$('#stars-' + s + ' .star-item').forEach(function (it) { pintarItemEstrellas(s, it.dataset.key); });
    });
    condicionaresVisibles();
  }

  /* Campos condicionales: motivo "Otro" e inconveniente "Sí" */
  function condicionaresVisibles() {
    $('#caja-motivo-otro').hidden = estado.estadia.motivo !== 'Otro';
    $('#caja-inconveniente').hidden = estado.opiniones.inconveniente !== 'Sí';
  }

  /* ------------------ Navegación entre pasos ------------------ */

  var TOTAL = E.pasosTotales;

  function mostrarPaso(paso) {
    estado.paso = paso;
    $$('.step').forEach(function (st) { st.hidden = true; });
    var actual = $('#step-' + paso);
    if (actual) actual.hidden = false;

    var portada = paso === 0;
    $('#progress').hidden = portada;
    $('#stepnav').hidden = portada;
    if (!portada) {
      $('#progress-fill').style.width = Math.round((paso / TOTAL) * 100) + '%';
      $('#progress-label').textContent = paso === TOTAL ? 'Listo para enviar' : 'Paso ' + paso + ' de ' + TOTAL;
      $('#btn-prev').hidden = paso <= 1;
      $('#btn-next').hidden = paso >= TOTAL;
      $('#btn-submit').hidden = paso < TOTAL;
      if (paso === TOTAL) renderResumen();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    autoguardar();
  }

  function mostrarGracias() {
    $$('.step').forEach(function (st) { st.hidden = true; });
    $('#screen-gracias').hidden = false;
    $('#progress').hidden = true;
    $('#stepnav').hidden = true;
    window.scrollTo({ top: 0 });
  }

  /* ------------------ Validación por paso ------------------ */

  function marcarCampo(sel, mal) {
    var el = $(sel);
    if (el) el.classList.toggle('invalid', mal);
    return mal ? el : null;
  }

  function revisarPrimero(el) {
    if (el) {
      if (el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('sacudir');
      setTimeout(function () { el.classList.remove('sacudir'); }, 500);
    }
  }

  function validarPaso1() {
    var mal = null;
    mal = mal || marcarCampo('#campo-fecha', !estado.estadia.fecha);
    mal = mal || marcarCampo('#campo-habitacion', !estado.estadia.habitacion.trim());
    mal = mal || marcarCampo('#campo-primera', !estado.estadia.primeraVisita);
    mal = mal || marcarCampo('#campo-motivo', !estado.estadia.motivo);
    if (estado.estadia.motivo === 'Otro') {
      mal = mal || marcarCampo('#caja-motivo-otro', !estado.estadia.motivoOtro.trim());
    }
    revisarPrimero(mal);
    return !mal;
  }

  function validarEstrellasPaso(paso) {
    var seccion = { 2: 'recepcion', 3: 'limpieza', 4: 'gastronomia', 5: 'instalaciones', 6: 'servicios' }[paso];
    var ok = true, primero = null;
    if (paso === 2) {
      var malR = marcarCampo('#campo-recepcionista', !estado.recepcionista);
      if (malR) { ok = false; primero = malR; }
    }
    $$('#stars-' + seccion + ' .star-item').forEach(function (item) {
      var falta = !estado.estrellas[seccion][item.dataset.key];
      item.classList.toggle('invalid', falta);
      if (falta) { ok = false; if (!primero) primero = item; }
    });
    revisarPrimero(primero);
    return ok;
  }

  function validarPaso7() {
    var mal = null;
    mal = mal || marcarCampo('#campo-experiencia', !estado.general.experiencia);
    mal = mal || marcarCampo('#campo-expectativas', !estado.general.expectativas);
    mal = mal || marcarCampo('#campo-recomendaria', !estado.general.recomendaria);
    mal = mal || marcarCampo('#campo-volveria', !estado.general.volveria);
    revisarPrimero(mal);
    return !mal;
  }

  function validarPaso8() {
    if (estado.opiniones.inconveniente === 'Sí' && !estado.opiniones.inconvenienteDetalle.trim()) {
      var el = $('#caja-inconveniente');
      el.classList.add('invalid');
      revisarPrimero(el);
      return false;
    }
    return true;
  }

  function validar(paso) {
    switch (paso) {
      case 1: return validarPaso1();
      case 2: case 3: case 4: case 5: case 6: return validarEstrellasPaso(paso);
      case 7: return validarPaso7();
      case 8: return validarPaso8();
      default: return true;
    }
  }

  /* ------------------ Resumen del paso 9 ------------------ */

  function promedioRespuesta() {
    var vals = [];
    E.secciones.forEach(function (s) {
      E.items[s].forEach(function (par) {
        var v = estado.estrellas[s][par[0]];
        if (v) vals.push(v);
      });
    });
    if (!vals.length) return '—';
    return (vals.reduce(function (a, b) { return a + b; }, 0) / vals.length).toFixed(1);
  }

  function fmtFecha(iso) {
    if (!iso) return '—';
    var p = iso.split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }

  function renderResumen() {
    var motivo = estado.estadia.motivo === 'Otro' && estado.estadia.motivoOtro
      ? 'Otro: ' + estado.estadia.motivoOtro : estado.estadia.motivo;
    var filas = [
      ['Fecha de estadía', fmtFecha(estado.estadia.fecha)],
      ['Habitación', estado.estadia.habitacion],
      ['¿Primera vez?', estado.estadia.primeraVisita],
      ['Motivo de visita', motivo],
      ['Lo/la atendió', estado.recepcionista],
      ['Promedio de su visita', promedioRespuesta() + ' ★'],
      ['Experiencia general', estado.general.experiencia],
      ['¿Cumplió expectativas?', estado.general.expectativas],
      ['¿Recomendaría?', estado.general.recomendaria],
      ['¿Volvería?', estado.general.volveria]
    ];
    $('#resumen-lista').innerHTML = filas.map(function (f) {
      return '<div class="resumen-row"><dt>' + f[0] + '</dt><dd>' + escapeHtml(f[1] || '—') + '</dd></div>';
    }).join('');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ------------------ Envío ------------------ */

  var enviando = false;

  function enviar() {
    if (enviando) return;
    for (var p = 1; p <= 8; p++) {
      if (!validar(p)) {
        toast('Faltan respuestas en el paso ' + p + '. Volvé para completarlas.');
        mostrarPaso(p);
        return;
      }
    }
    enviando = true;
    var btn = $('#btn-submit');
    btn.disabled = true;
    btn.textContent = 'Enviando…';

    var respuesta = JSON.parse(JSON.stringify(estado));
    delete respuesta.paso;
    respuesta.id = Store.crearId();
    respuesta.creado = new Date().toISOString();
    respuesta.completado = new Date().toISOString();

    /* Store nunca falla: si no hay nube/disponible, guarda local o encola */
    Store.guardar(respuesta).then(function (destino) {
      Store.limpiarBorrador();
      mostrarGracias();
      if (destino === 'pendiente') {
        toast('Sin conexión: tu respuesta se enviará sola apenas vuelva la señal.');
      }
    });
  }

  /* ------------------ Borrador automático ------------------ */

  var tSave = null;
  function autoguardar() {
    clearTimeout(tSave);
    tSave = setTimeout(function () { Store.guardarBorrador(estado); }, 300);
  }

  /* ------------------ Toast ------------------ */

  var tToast = null;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    el.classList.add('visible');
    clearTimeout(tToast);
    tToast = setTimeout(function () {
      el.classList.remove('visible');
      setTimeout(function () { el.hidden = true; }, 300);
    }, 2600);
  }

  /* ------------------ Eventos ------------------ */

  function vincularCampos() {
    /* Inputs y textareas genéricos */
    $$('[data-campo]').forEach(function (el) {
      el.addEventListener('input', function () {
        setNested(estado, el.dataset.campo, el.value);
        marcarOK(el.closest('.campo'));
        condicionaresVisibles();
        autoguardar();
      });
    });

    /* Chips (selección única por grupo) */
    $$('.chips').forEach(function (grupo) {
      grupo.addEventListener('click', function (ev) {
        var chip = ev.target.closest('.chip');
        if (!chip) return;
        $$('.chip', grupo).forEach(function (c) {
          var sel = c === chip;
          c.classList.toggle('sel', sel);
          c.setAttribute('aria-pressed', sel ? 'true' : 'false');
        });
        setNested(estado, grupo.dataset.group, chip.dataset.valor);
        marcarOK(grupo.closest('.campo'));
        condicionaresVisibles();
        autoguardar();
      });
    });
  }

  function vincularNavegacion() {
    $('#btn-comenzar').addEventListener('click', function () {
      mostrarPaso(Math.max(1, estado.paso || 1));
    });
    $('#btn-prev').addEventListener('click', function () {
      if (estado.paso > 1) mostrarPaso(estado.paso - 1);
    });
    $('#btn-next').addEventListener('click', function () {
      if (validar(estado.paso)) mostrarPaso(estado.paso + 1);
      else toast('Completá las respuestas marcadas para continuar.');
    });
    $('#btn-submit').addEventListener('click', enviar);
    $('#btn-nueva').addEventListener('click', function () {
      Store.limpiarBorrador();
      location.reload();
    });
    $('#btn-reiniciar').addEventListener('click', function (ev) {
      ev.preventDefault();
      Store.limpiarBorrador();
      estado = nuevoEstado();
      pintarEstadoEnUI();
      $('#btn-reiniciar').hidden = true;
      $('#btn-comenzar').textContent = 'Comenzar la encuesta';
      mostrarPaso(1);
    });
  }

  /* ------------------ Arranque ------------------ */

  var inicializado = false;

  function init() {
    if (inicializado) return;   /* DOMContentLoaded puede dispararse más de una vez */
    inicializado = true;
    construirChipsRecepcionistas();
    construirEstrellas();
    vincularCampos();
    vincularNavegacion();

    /* Supabase (si hay configuración): resuelve pendientes de sesiones
       anteriores y obtiene id+token de la encuesta. Si falla, seguimos
       en modo local sin molestar al huésped. */
    Store.conectar().then(function (cloud) {
      if (cloud) Store.procesarPendientes();
    });

    var borrador = Store.obtenerBorrador();
    if (borrador && borrador.paso > 0) {
      estado = mergeDeep(nuevoEstado(), borrador);
      pintarEstadoEnUI();
      $('#btn-comenzar').textContent = 'Continuar la encuesta';
      $('#btn-reiniciar').hidden = false;
      mostrarPaso(estado.paso);
    } else {
      $('#input-fecha').value = estado.estadia.fecha;
      mostrarPaso(0);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
