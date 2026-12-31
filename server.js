#!/usr/bin/env node
/* =============================================================================
   Servidor de desarrollo · Hostería Municipal Atahualpa Yupanqui
   -----------------------------------------------------------------------------
   Servidor de archivos estáticos con Node puro (sin dependencias).
     npm run dev   →  http://localhost:8765   (encuesta)
     Panel admin   →  http://localhost:8765/admin.html
   Detalles:
     - Escucha en 0.0.0.0: se puede probar desde un celular de la misma red.
     - Puerto: variable PORT o 8765; si está ocupado, prueba el siguiente.
     - Anti path-traversal: solo sirve archivos dentro de esta carpeta.
     - Sin caché: recargás y ves los cambios al toque.
   ============================================================================= */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const RAIZ = __dirname;
const HOST = '0.0.0.0'; // 127.0.0.1 si se quiere acceso solo local
let puerto = parseInt(process.env.PORT, 10) || 8765;
const MAX_REINTENTOS = 8;

/* Tipos MIME según extensión */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.pdf': 'application/pdf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.csv': 'text/csv; charset=utf-8'
};

/* IP visible en la red local (para abrir desde el celular) */
function ipDeRed() {
  for (const interfazes of Object.values(os.networkInterfaces())) {
    for (const ni of interfazes || []) {
      if (ni.family === 'IPv4' && !ni.internal) return ni.address;
    }
  }
  return null;
}

function abrirNavegador(url) {
  if (process.env.NO_OPEN) return; // NO_OPEN=1 node server.js → no abre nada
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
  } else {
    spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
  }
}

function responder(res, codigo, cuerpo, tipo) {
  res.writeHead(codigo, {
    'Content-Type': tipo || 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(cuerpo),
    'Cache-Control': 'no-store'
  });
  res.end(cuerpo);
}

const servidor = http.createServer(function (req, res) {
  const hora = new Date().toLocaleTimeString('es-AR');
  let ruta;
  try {
    ruta = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch (e) {
    return responder(res, 400, '<h1>400 · URL inválida</h1>');
  }
  if (ruta === '/') ruta = '/index.html';

  /* No exponer carpetas internas, puntos ocultos ni archivos de la herramienta */
  if (/^\/(node_modules|\.git\/|\.)/.test(ruta)) {
    return responder(res, 404, '<h1>404 · No existe</h1>');
  }
  const PRIVADOS = ['/package.json', '/package-lock.json', '/server.js', '/test-e2e.js', '/.env'];
  if (PRIVADOS.indexOf(ruta.toLowerCase()) !== -1) {
    return responder(res, 404, '<h1>404 · No existe</h1>');
  }

  /* Resolver DENTRO de la carpeta del proyecto (anti path-traversal) */
  const destino = path.resolve(RAIZ, '.' + path.posix.normalize(ruta));
  if (destino !== RAIZ && !destino.startsWith(RAIZ + path.sep)) {
    return responder(res, 403, '<h1>403 · Prohibido</h1>');
  }

  fs.stat(destino, function (err, st) {
    let archivo = destino;
    if (!err && st.isDirectory()) archivo = path.join(destino, 'index.html');

    fs.stat(archivo, function (err2, st2) {
      if (err2 || !st2.isFile()) {
        console.log(hora, req.method, ruta, '→ 404');
        return responder(res, 404,
          '<h1>404 · No existe</h1><p><a href="/">Volver a la encuesta</a> · ' +
          '<a href="/admin.html">Panel admin</a></p>');
      }
      const ext = path.extname(archivo).toLowerCase();
      console.log(hora, req.method, ruta, '→ 200');
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': st2.size,
        'Cache-Control': 'no-store'
      });
      fs.createReadStream(archivo).pipe(res);
    });
  });
});

servidor.on('error', function (e) {
  if (e.code === 'EADDRINUSE' && MAX_REINTENTOS > 0) {
    console.warn('Puerto ' + puerto + ' ocupado → probando el siguiente…');
    puerto += 1;
    servidor.listen(puerto, HOST);
  } else {
    console.error('No se pudo levantar el servidor:', e.message);
    process.exit(1);
  }
});

servidor.on('listening', function () {
  const local = 'http://localhost:' + puerto;
  const ip = ipDeRed();
  console.log('');
  console.log('🏨  Hostería Municipal Atahualpa Yupanqui — servidor de desarrollo');
  console.log('');
  console.log('   📝 Encuesta:  ' + local + '/');
  console.log('   🛠  Panel:     ' + local + '/admin.html   (admin / 123456)');
  if (ip) {
    console.log('   📱 Celular:   http://' + ip + ':' + puerto + '/   (misma red Wi-Fi)');
    console.log('      (Windows puede pedir permiso de firewall la primera vez)');
  }
  console.log('');
  console.log('   Ctrl+C para detener');
  console.log('');
  abrirNavegador(local + '/');
});

servidor.listen(puerto, HOST);
