export function GET() {
  return new Response(`<!doctype html>
<html lang="es"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>API de catálogo y precios · Fenólicos &amp; Maderas</title>
<link rel="stylesheet" href="/api-docs.css">
</head><body>
<header><div class="bar">
<a class="brand" href="/api/docs"><svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
<path d="M1 10 18 2l17 8-17 8zM1 15l17 8 17-8v5l-17 8-17-8zM1 24l17 8 17-8v3l-17 8-17-8z" fill="currentColor"/></svg>
Fenólicos &amp; Maderas</a>
<a class="download" download="fenolicos-v1.json" href="/api/docs/openapi">OpenAPI <span>3.0</span> ↓</a>
</div></header>
<div class="layout">
<aside>
<label for="filter">Referencia de la API</label>
<input type="search" id="filter" placeholder="Buscar recurso o ruta">
<nav id="links" aria-label="Recursos"></nav>
</aside>
<main>
<section class="intro">
<div class="eyebrow">Documentación técnica · <span id="version">v1</span></div>
<h1>API de catálogo y precios</h1>
<p>Fichas técnicas, precios por pieza y cortes a medida para todo el catálogo de Fenólicos &amp; Maderas.</p>
<div class="facts">Acceso público <b>·</b> REST / JSON <b>·</b> Pesos argentinos</div>
</section>
<div class="host"><span>Entorno de conexión</span><code id="base"></code></div>
<article id="resource" tabindex="-1">
<p id="loading" role="status">Cargando la referencia…</p>
<div id="content" hidden>
<div class="eyebrow" id="group"></div>
<h2 id="title"></h2>
<div class="route"><strong id="method"></strong><code id="path"></code></div>
<p id="description"></p>
<div class="columns">
<section>
<form id="request">
<h3 id="fields-title">Parámetros</h3>
<p id="sample-note" hidden>FEN-18 es un código de ejemplo. Para cotizar un corte, la referencia debe figurar en el <a href="#/get/productos">catálogo general</a> y admitir medidas personalizadas.</p>
<div id="fields"></div>
<button id="run" type="submit">Ejecutar solicitud →</button>
</form>
<details id="rules" hidden><summary>Cálculo del precio por pieza</summary>
<dl><dt>Precio directo</dt><dd>Tarifa por unidad.</dd>
<dt>Superficie</dt><dd>Largo (m) × ancho (m) × tarifa por m².</dd>
<dt>Metro lineal</dt><dd>Largo (m) × tarifa por metro.</dd>
<dt>Pie de madera</dt><dd>0,2734 × espesor (in) × ancho (in) × largo (m) × tarifa por pie.</dd></dl>
<p>El precio unitario se redondea a centavos antes de multiplicarlo por la cantidad. El tratamiento del IVA está pendiente de verificación. Los importes conservan la tarifa registrada.</p>
</details>
<details><summary>Respuestas de error</summary><p id="errors"></p></details>
</section>
<section class="samples">
<div class="panel"><div class="panelhead"><span>Solicitud · cURL</span><button type="button" data-copy="curl">Copiar</button></div>
<pre id="curl"></pre></div>
<div class="panel"><div class="panelhead"><span id="status" aria-live="polite"></span><button id="reset" hidden>Ver ejemplo</button><button data-copy="output">Copiar</button></div>
<pre id="output" tabindex="0"></pre></div>
<small>Los ejemplos son ilustrativos. Las solicitudes consultan el catálogo general. La inclusión de una referencia no garantiza disponibilidad para la venta.</small>
</section>
</div></div></article>
</main></div>
<script src="/api-docs.js"></script>
</body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'" } });
}
