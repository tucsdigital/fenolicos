# API pública de catálogo v1

Portal de integración: `/api/docs` · Especificación JSON para importar en Postman: `/api/docs/openapi`.
Se admiten consultas desde otros orígenes sin credenciales. No hay escrituras ni reservas de stock.

## Consultar y cotizar

```js
async function consultar(base, ruta, body) {
  const response = await fetch(new URL(`/api/v1/${ruta}`, base), body ? {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  } : {});
  const resultado = await response.json();
  if (!resultado.success) throw new Error(`${resultado.error.code}: ${resultado.error.message}`);
  return resultado.data;
}

const base = "http://localhost:3000";
const pagina = await consultar(base, "productos?pagina=1&limite=20&orden=nombre");
const placa = pagina.items.find(p => p.medidas.permitePersonalizacion);
if (placa) {
  const cotizacion = await consultar(base, "cotizaciones", {
    items: [{ id: placa.id, cantidad: 2, medidas: { largo: 500, unidad: "mm" } }],
  });
  console.log(cotizacion.items[0].formula, cotizacion.resumen.importeCotizado);
}
```

`GET /productos/{id}/precio?cantidad=2` usa las medidas de catálogo. En el POST se puede omitir `medidas` con el mismo efecto. Indicá `codigo` o `id` por línea. Los códigos son exactos; si se repiten, usá el ID. Para las rutas, codificá segmentos con `encodeURIComponent`. Cada solicitud admite 50 líneas, 10.000 piezas por línea y 32 KiB de JSON. Un error invalida toda la cotización.

La API devuelve una tarifa única en ARS. `precio` en la ficha equivale al precio de una pieza. `formula.resultado` se redondea a centavos antes de multiplicar por cantidad. El importe no agrega ni descuenta impuestos: `iva.estado` queda `PENDIENTE_VERIFICACION`. Un valor fiscal `null` no significa exención. Compará el redondeo con ventas antes de publicar: algunos flujos históricos redondean a centenas.

## Configurar un producto en Firestore

La API pública v1 incluye todos los documentos de `productos`, sin filtrar por `estado` ni `estadoTienda`. También incluye registros sin esos campos. El mismo criterio rige para fichas, categorías, unidades, precios y cotizaciones. La presencia en el catálogo no garantiza disponibilidad para la venta. Los costos y proveedores quedan fuera de la respuesta.

`GET /api/v1/productos` devuelve 20 fichas por página. Para recorrer el catálogo completo, usar `?limite=100&pagina=1` e incrementar `pagina` hasta `data.paginas`. `data.total` indica la cantidad de referencias que coinciden con los filtros.

Ejemplo de configuración para cortes:

```json
{
  "codigo": "FEN-18",
  "nombre": "Fenólico 18 mm",
  "categoria": "Maderas",
  "unidadMedida": "M2",
  "precioPorM2": 20000,
  "largo": 2440,
  "ancho": 1220,
  "espesor": 18,
  "unidadDimensiones": "mm",
  "permitePersonalizacion": true
}
```

Con estos datos, la pieza completa cuesta 59.536 ARS. Tres cortes de 2000 × 1000 mm suman 120.000 ARS. Los cortes tienen que estar habilitados explícitamente. El largo es obligatorio, el ancho omitido conserva el original y el espesor es fijo. En ML también es fijo el ancho. No se admite superar las dimensiones de la pieza. No se calculan desperdicios ni cargos por corte.

- `unidadDimensiones` admite `mm`, `cm`, `m` o `in`. Para escalas mixtas usá `unidadesDimensiones: { largo: "m", ancho: "in", espesor: "in" }`. Esta es también la convención histórica asumida para Maderas por PIE sin metadatos. Para el resto, una unidad desconocida impide convertir ese eje. El filtro `espesor` compara el número original.
- `M2`: largo × ancho en metros, por `precioPorM2`. Admite la tarifa histórica `precioPorPie` como segunda opción. `ML`: largo en metros por `precioPorMetroLineal`. `PIE`: 0,2734 × espesor y ancho en pulgadas × largo en metros × `precioPorPie`.
- En ausencia de tarifa específica se toma el primer precio positivo entre `precioVenta`, `valorVenta`, `precioCalculado` y los campos históricos de precio unitario. Para M2, ML y PIE se interpreta como tarifa de la unidad correspondiente. Las demás unidades usan precio directo. Guardar números sin separadores de miles y verificar los importes históricos antes de cotizar.
- Cuando faltan datos obligatorios, el precio de ficha es `null` y la cotización responde `422`. Nunca se toman tarifas del consumidor.

## Operación

La lectura completa de `productos` se comparte hasta 30 segundos por instancia. Los cambios de catálogo pueden tardar ese tiempo en reflejarse. El filtrado y la paginación se realizan en memoria. Revisar esta estrategia si crece el catálogo. Límite local por instancia: 120 solicitudes por minuto por IP en Vercel o con `API_TRUST_PROXY=1` detrás de un proxy que reescriba `X-Forwarded-For`. Sin IP confiable hay un límite compartido de 600 por minuto. Para cuotas globales utilizar el gateway de despliegue.

`GET /health` verifica el proceso HTTP. `GET /productos?limite=1` comprueba además la lectura del catálogo. `npm run test:api` ejecuta pruebas sin credenciales ni escrituras.
