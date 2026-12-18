export function GET() {
  return new Response(`<!doctype html>
<html lang="es"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Productos y cotizaciones | API v1</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui.css">
</head><body>
<main id="swagger"><a href="/api/docs/openapi">Descargar OpenAPI</a></main>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({url:'/api/docs/openapi',dom_id:'#swagger',deepLinking:true,validatorUrl:null})</script>
</body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
