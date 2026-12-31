/* Prueba E2E con jsdom: huésped completa la encuesta → admin la lee.
   Store es async ahora: cada paso que depende de promesas usa await tick(). */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const BASE = __dirname;
let fallos = 0;
function assert(cond, msg) {
  console.log((cond ? '  ✔ ' : '  ✘ ') + msg);
  if (!cond) fallos++;
}
const tick = () => new Promise(r => setTimeout(r, 30));
function leer(p) { return fs.readFileSync(path.join(BASE, p), 'utf-8'); }

async function main() {
  // ---------- 1) Encuesta (modo local: sin CDN ni config supabase) ----------
  console.log('\n== ENCUESTA (index.html, modo local) ==');
  const dom = new JSDOM(leer('index.html'), {
    url: 'http://localhost/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const { document } = window;

  window.eval(leer('js/config.js'));
  window.eval(leer('js/store.js'));
  window.eval(leer('js/app.js'));
  window.document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));
  await tick(); // conectar() resuelve false → modo local

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));

  assert($('#step-0') && !$('#step-0').hidden, 'Arranca en la portada (paso 0)');
  assert($('#stars-recepcion').children.length === 6, 'Recepción: 6 ítems con estrellas');
  assert($('#stars-limpieza').children.length === 6, 'Limpieza: 6 ítems');
  assert($('#stars-gastronomia').children.length === 5, 'Gastronomía: 5 ítems');
  assert($('#stars-instalaciones').children.length === 6, 'Instalaciones: 6 ítems');
  assert($('#stars-servicios').children.length === 4, 'Servicios: 4 ítems');
  assert($$('[data-group="recepcionista"] .chip').length === 5, 'Chips de recepcionistas: 5');
  assert(window.Store.esCloud() === false, 'Sin Supabase → modo local activo');

  $('#btn-comenzar').click();
  assert(!$('#step-1').hidden, 'Comenzar lleva al paso 1');
  $('#btn-next').click();
  assert(!$('#step-1').hidden, 'Bloquea paso 1 incompleto');

  $('#input-fecha').value = '2026-12-30';
  $('#input-fecha').dispatchEvent(new window.Event('input', { bubbles: true }));
  $('#input-habitacion').value = '14';
  $('#input-habitacion').dispatchEvent(new window.Event('input', { bubbles: true }));
  document.querySelector('[data-group="estadia.primeraVisita"] .chip[data-valor="No"]').click();
  document.querySelector('[data-group="estadia.motivo"] .chip[data-valor="Otro"]').click();
  assert(!$('#caja-motivo-otro').hidden, 'Motivo "Otro" muestra campo condicional');
  $('#input-motivo-otro').value = 'Capacitación';
  $('#input-motivo-otro').dispatchEvent(new window.Event('input', { bubbles: true }));
  $('#btn-next').click();
  assert(!$('#step-2').hidden, 'Pasa al paso 2 (recepción)');

  document.querySelector('[data-group="recepcionista"] .chip[data-valor="Aldana"]').click();
  $$('#stars-recepcion .star-item').forEach((item, i) => {
    item.querySelector(`.star[data-valor="${(i % 5) + 1}"]`).click();
  });
  const una = $('#stars-recepcion .star-item');
  assert(una.querySelectorAll('.star.on').length >= 1, 'Las estrellas pintan su selección');
  $('#btn-next').click();
  assert(!$('#step-3').hidden, 'Pasa al paso 3 (limpieza)');

  ['limpieza', 'gastronomia', 'instalaciones', 'servicios'].forEach(sec => {
    $$('#stars-' + sec + ' .star-item').forEach(item => item.querySelector('.star[data-valor="4"]').click());
    $('#btn-next').click();
  });
  assert(!$('#step-7').hidden, 'Pasa al paso 7 (evaluación general)');

  ['general.experiencia', 'general.expectativas', 'general.recomendaria', 'general.volveria'].forEach(g => {
    document.querySelector('[data-group="' + g + '"] .chip').click();
  });
  $('#btn-next').click();
  assert(!$('#step-8').hidden, 'Pasa al paso 8 (opiniones)');

  $('#txt-gusto').value = 'La atención de Aldana';
  $('#txt-gusto').dispatchEvent(new window.Event('input', { bubbles: true }));
  document.querySelector('[data-group="opiniones.inconveniente"] .chip[data-valor="Sí"]').click();
  assert(!$('#caja-inconveniente').hidden, 'Inconveniente "Sí" muestra el detalle');
  $('#btn-next').click();
  assert(!$('#step-8').hidden, 'Bloquea sin detalle del inconveniente');
  $('#txt-inconveniente').value = 'Faltaba agua caliente un día';
  $('#txt-inconveniente').dispatchEvent(new window.Event('input', { bubbles: true }));
  $('#btn-next').click();
  assert(!$('#step-9').hidden, 'Pasa al paso 9 (confirmación)');
  assert($('#resumen-lista').children.length === 10, 'Resumen con 10 filas');

  $('#btn-submit').click();
  await tick(); // guardar() async
  assert(!$('#screen-gracias').hidden, 'Pantalla de gracias tras enviar (async)');
  const guardadas = JSON.parse(window.localStorage.getItem('hosteria_encuestas_v1'));
  assert(Array.isArray(guardadas) && guardadas.length === 1, '1 respuesta en localStorage');
  const r = guardadas[0];
  assert(r.recepcionista === 'Aldana' && r.general.recomendaria === 'Sí', 'Contenido coherente');
  assert(r.estadia.habitacion === '14' && r.opiniones.inconvenienteDetalle.includes('agua'), 'Datos y detalle guardados');
  assert(window.localStorage.getItem('hosteria_borrador_v1') === null, 'Borrador limpiado tras enviar');

  const csv = window.Store.aCSV([r]);
  assert(csv.charCodeAt(0) === 0xFEFF && csv.includes('"ID"') && csv.split('\r\n').length === 2, 'CSV BOM + cabecera + fila');
  const jsonResp = window.Store.aJSON(guardadas);
  dom.window.close();

  // ---------- 2) Encuesta con SUPABASE simulado (prueba el código de nube) ----------
  console.log('\n== ENCUESTA con Supabase simulado (RPC/insert mock) ==');
  const dom3 = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
    url: 'http://localhost/',
    runScripts: 'dangerously',
  });
  const w3 = dom3.window;
  const inserts = [];
  w3.__offline = false;                    // alterna éxito/fracaso del insert
  w3.supabase = {
    createClient: function () {
      return {
        from: function (tabla) {
          return {
            insert: function (fila) {
              if (tabla === 'respuestas') {
                if (w3.__offline) return Promise.resolve({ error: { message: 'offline' } });
                inserts.push(fila);
              }
              return Promise.resolve({ data: null, error: null });
            }
          };
        },
        rpc: function (nombre) {
          if (nombre === 'encuesta_publica') {
            return Promise.resolve({ data: [{ id: 'e-uuid-1', token_publico: 't-uuid-1' }], error: null });
          }
          if (nombre === 'panel_datos') {
            return Promise.resolve({ data: [{ db: 'db1', datos: r }], error: null });
          }
          if (nombre === 'panel_borrar') return Promise.resolve({ data: true, error: null });
          return Promise.resolve({ data: null, error: { message: 'rpc desconocida' } });
        }
      };
    }
  };
  w3.eval(leer('js/config.js'));
  w3.eval("window.SupabaseConfig={url:'https://x.supabase.co',key:'sb_publishable_test',clienteSlug:'atahualpa',encuestaSlug:'recepcion',panelFrase:'123456'}");
  w3.eval(leer('js/store.js'));

  await w3.Store.conectar().then(x => x);
  assert(w3.Store.esCloud() === true, 'conectar() detecta nube y resuelve encuesta');

  const muestra = { id: 'enc_test_nube', estadia: r.estadia, completado: new Date().toISOString() };
  const destino = await w3.Store.guardar(muestra);
  assert(destino === 'cloud' && inserts.length === 1, 'guardar() envió a supabase (insert 1 fila)');
  assert(inserts[0].encuesta_id === 'e-uuid-1' && inserts[0].token_publico === 't-uuid-1', 'Insert lleva encuesta_id + token_publico');
  assert(inserts[0].datos.id === 'enc_test_nube', 'El objeto completo viaja en datos');

  const lista3 = await w3.Store.listar();
  assert(lista3.length === 1 && lista3[0]._db === 'db1', 'listar() en nube usa panel_datos y trae ._db');
  const okBorra = await w3.Store.borrar('enc_test_nube', 'db1');
  assert(okBorra === true, 'borrar() en nube usa panel_borrar con ._db');

  // Sin conexión simulada: guardar encola y no lanza
  w3.__offline = true;
  const destino2 = await w3.Store.guardar({ id: 'enc_offline' });
  assert(destino2 === 'pendiente', 'Sin señal → queda pendiente en la cola');
  assert(w3.Store.cantPendientes() === 1, 'La cola tiene 1 pendiente');
  // Al volver la señal, procesarPendientes reenvía y vacía la cola
  w3.__offline = false;
  const reenviadas = await w3.Store.procesarPendientes();
  assert(reenviadas === 1 && w3.Store.cantPendientes() === 0, 'procesarPendientes() reenvió y vació la cola');
  assert(inserts.some(function (f) { return f.datos && f.datos.id === 'enc_offline'; }), 'La pendiente llegó a la nube');

  // ---------- 3) Admin ----------
  console.log('\n== PANEL ADMIN (admin.html, modo local) ==');
  const dom2 = new JSDOM(leer('admin.html'), {
    url: 'http://localhost/admin.html',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
  });
  const w2 = dom2.window;
  w2.localStorage.setItem('hosteria_encuestas_v1', jsonResp);
  w2.eval(leer('js/config.js'));
  w2.eval(leer('js/store.js'));
  w2.eval(leer('js/admin.js'));
  w2.document.dispatchEvent(new w2.Event('DOMContentLoaded', { bubbles: true }));

  const d2 = w2.document;
  d2.querySelector('#login-user').value = 'admin';
  d2.querySelector('#login-pass').value = 'malo';
  d2.querySelector('#form-login').dispatchEvent(new w2.Event('submit', { bubbles: true, cancelable: true }));
  assert(!d2.querySelector('#login-error').hidden, 'Clave incorrecta muestra error');

  d2.querySelector('#login-pass').value = '123456';
  d2.querySelector('#form-login').dispatchEvent(new w2.Event('submit', { bubbles: true, cancelable: true }));
  assert(d2.querySelector('#pantalla-app').hidden === false, 'Login admin/123456 abre el panel');
  await tick(); // cargar() async

  assert(!d2.querySelector('#contenido-resumen').hidden, 'Resumen visible con datos');
  assert(d2.querySelectorAll('#kpis .kpi').length === 4, '4 tarjetas KPI');
  assert(d2.querySelectorAll('#bar-secciones .barra').length === 5, '5 barras de sección');
  assert(d2.querySelectorAll('#bar-recepcion .barra').length === 1, '1 barra de recepcionista');
  assert(d2.querySelector('#kpis').textContent.includes('1'), 'KPI total = 1 encuesta');

  d2.querySelector('[data-tab="encuestas"]').click();
  assert(d2.querySelectorAll('#lista-encuestas tbody tr').length === 1, '1 fila en el listado');
  d2.querySelector('#f-habitacion').value = '99';
  d2.querySelector('#f-habitacion').dispatchEvent(new w2.Event('input', { bubbles: true }));
  assert(d2.querySelector('#lista-encuestas').textContent.includes('Sin resultados'), 'Filtro por habitación excluye');
  d2.querySelector('#f-habitacion').value = '14';
  d2.querySelector('#f-habitacion').dispatchEvent(new w2.Event('input', { bubbles: true }));
  assert(d2.querySelectorAll('#lista-encuestas tbody tr').length === 1, 'Filtro correcto re-muestra');

  d2.querySelector('#lista-encuestas [data-ver]').click();
  assert(!d2.querySelector('#modal').hidden, 'Modal de detalle abierto');
  assert(d2.querySelector('#modal-contenido').textContent.includes('Faltaba agua caliente'), 'Detalle muestra el inconveniente');
  d2.querySelector('.modal-cerrar').click();
  assert(d2.querySelector('#modal').hidden, 'Modal se cierra');

  d2.querySelector('[data-tab="datos"]').click();
  assert(d2.querySelector('#info-storage').textContent.includes('1 encuestas'), 'Pestaña Datos informa 1 encuesta local');

  // En modo local la pestaña Datos muestra importar
  assert(d2.querySelector('#card-importar').hidden === false, 'Modo local: importar visible');

  console.log('\n' + (fallos === 0 ? '✅ TODAS LAS PRUEBAS PASARON' : '❌ ' + fallos + ' fallos'));
  process.exit(fallos ? 1 : 0);
}

main().catch(e => { console.error('Error de prueba:', e); process.exit(1); });
