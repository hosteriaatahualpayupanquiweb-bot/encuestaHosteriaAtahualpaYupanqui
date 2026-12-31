/* =============================================================
   Configuración compartida de la encuesta (extraída del PDF
   "ENCUESTA RECEPCION" de la Hostería Municipal Atahualpa
   Yupanqui). La usan la encuesta (app.js) y el panel (admin.js).
   ============================================================= */
(function () {
  'use strict';

  window.EncuestaConfig = {
    /* Total de pasos del wizard (1..9) */
    pasosTotales: 9,

    /* Etiqueta de cada cantidad de estrellas (1 = Malo, 5 = Excelente) */
    significado: ['', 'Malo', 'Regular', 'Bueno', 'Muy bueno', 'Excelente'],

    /* Secciones evaluadas con estrellas, en el orden del PDF */
    secciones: ['recepcion', 'limpieza', 'gastronomia', 'instalaciones', 'servicios'],

    nombres: {
      recepcion: 'Recepción',
      limpieza: 'Limpieza e higiene',
      gastronomia: 'Gastronomía',
      instalaciones: 'Instalaciones y comodidad',
      servicios: 'Servicios complementarios'
    },

    /* Preguntas por sección: [clave, enunciado] */
    items: {
      recepcion: [
        ['amabilidad', 'Amabilidad y cordialidad del recepcionista'],
        ['predisposicion', 'Predisposición para ayudar'],
        ['rapidez', 'Rapidez en la atención'],
        ['claridad', 'Claridad de la información brindada'],
        ['presentacion', 'Presentación y profesionalismo'],
        ['resolucion', 'Resolución de consultas o inconvenientes']
      ],
      limpieza: [
        ['general', 'Limpieza general del hotel'],
        ['habitacion', 'Limpieza de su habitación'],
        ['bano', 'Limpieza del baño'],
        ['sabanas', 'Estado de las sábanas y toallas'],
        ['comunes', 'Limpieza de los espacios comunes'],
        ['gastronomica', 'Higiene de los sectores gastronómicos']
      ],
      gastronomia: [
        ['calidad', 'Calidad de la gastronomía'],
        ['sabor', 'Sabor y presentación de los platos'],
        ['atencion', 'Atención del personal gastronómico'],
        ['rapidez', 'Rapidez del servicio'],
        ['relacion', 'Relación entre calidad y precio']
      ],
      instalaciones: [
        ['comodidad', 'Comodidad de la habitación'],
        ['mobiliario', 'Estado del mobiliario'],
        ['aire', 'Funcionamiento del aire acondicionado'],
        ['banos', 'Estado de los baños'],
        ['iluminacion', 'Iluminación y ambiente'],
        ['mantenimiento', 'Mantenimiento general de las instalaciones']
      ],
      servicios: [
        ['restaurante', 'Su experiencia en el restaurante'],
        ['bar', 'Servicio de bar'],
        ['atencion', 'Atención recibida durante toda su estadía'],
        ['disponibilidad', 'Disponibilidad y correcto funcionamiento de los servicios']
      ]
    },

    recepcionistas: ['Aldana', 'Franco', 'Matías', 'Fabricio', 'No recuerda / Otro'],
    motivos: ['Turismo', 'Trabajo', 'Eventos', 'Otro'],
    experiencias: ['Excelente', 'Muy buena', 'Buena', 'Regular', 'Mala'],
    expectativasOpts: ['Sí, completamente', 'Parcialmente', 'No'],
    siNoTalvez: ['Sí', 'No', 'Tal vez'],

    /* Columnas para la exportación a CSV (separador ";", apto Excel es-AR) */
    columnas: function () {
      var E = window.EncuestaConfig;
      var cols = [
        ['ID', function (r) { return r.id; }],
        ['Fecha de envío', function (r) { return fmt(r.completado); }],
        ['Fecha de estadía', function (r) { return r.estadia && r.estadia.fecha || ''; }],
        ['Habitación', function (r) { return r.estadia && r.estadia.habitacion || ''; }],
        ['¿Primera vez?', function (r) { return r.estadia && r.estadia.primeraVisita || ''; }],
        ['Motivo de visita', function (r) {
          if (!r.estadia) return '';
          return r.estadia.motivo === 'Otro' && r.estadia.motivoOtro ? r.estadia.motivo + ': ' + r.estadia.motivoOtro : r.estadia.motivo || '';
        }],
        ['Recepcionista', function (r) { return r.recepcionista || ''; }]
      ];
      E.secciones.forEach(function (s) {
        E.items[s].forEach(function (par) {
          cols.push([E.nombres[s] + ': ' + par[1], function (r) {
            return r.estrellas && r.estrellas[s] && r.estrellas[s][par[0]] || '';
          }]);
        });
      });
      cols.push(
        ['Experiencia general', function (r) { return r.general && r.general.experiencia || ''; }],
        ['¿Cumplió expectativas?', function (r) { return r.general && r.general.expectativas || ''; }],
        ['¿Recomendaría?', function (r) { return r.general && r.general.recomendaria || ''; }],
        ['¿Volvería?', function (r) { return r.general && r.general.volveria || ''; }],
        ['Lo que más le gustó', function (r) { return r.opiniones && r.opiniones.gusto || ''; }],
        ['Aspectos a mejorar', function (r) { return r.opiniones && r.opiniones.mejorar || ''; }],
        ['¿Tuvo inconvenientes?', function (r) { return r.opiniones && r.opiniones.inconveniente || ''; }],
        ['Detalle del inconveniente', function (r) { return r.opiniones && r.opiniones.inconvenienteDetalle || ''; }],
        ['Sugerencia adicional', function (r) { return r.opiniones && r.opiniones.sugerencia || ''; }]
      );
      return cols;

      function fmt(iso) {
        if (!iso) return '';
        var d = new Date(iso);
        var p = function (n) { return String(n).padStart(2, '0'); };
        return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
      }
    }
  };
})();
