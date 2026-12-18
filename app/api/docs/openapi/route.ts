const numero = { type: "number", minimum: 0 };
const texto = { type: "string" };
const cantidad = { type: "integer", minimum: 1, maximum: 10000, default: 1 };
const dimension = { type: "number", minimum: 0.001, maximum: 1000000 };
const item = {
  type: "object", additionalProperties: false,
  oneOf: [{ required: ["id"] }, { required: ["codigo"] }],
  properties: {
    id: texto, codigo: texto, cantidad,
    medidas: {
      type: "object", additionalProperties: false, required: ["unidad", "largo"],
      properties: {
        unidad: { type: "string", enum: ["mm", "cm", "m", "in"] },
        largo: dimension, ancho: dimension, espesor: dimension,
      },
    },
  },
};
const solicitud = {
  required: true,
  content: { "application/json": {
    schema: {
      type: "object", required: ["items"], additionalProperties: false,
      properties: { items: { type: "array", items: item, minItems: 1, maxItems: 50 } },
    },
    example: { items: [{ codigo: "FEN-18", cantidad: 3, medidas: { largo: 2000, ancho: 1000, unidad: "mm" } }] },
  } },
};
const respuestas = {
  "200": {
    description: "Resultado en data. Importes en ARS. Los campos fiscales pendientes se devuelven como null.",
    content: { "application/json": { schema: { type: "object", properties: {
      success: { type: "boolean" }, data: {}, meta: { type: "object", properties: { version: texto } },
    } } } },
  },
  default: {
    description: "400 entrada inválida · 404 inexistente · 409 código duplicado · 413 tamaño · 415 formato · 422 sin cotización · 429 límite · 503 servicio",
    content: { "application/json": { example: { success: false, error: { code: "PRODUCT_NOT_FOUND", message: "Producto no encontrado." } } } },
  },
};
function get(tag: string, summary: string, path?: string, query: Record<string, unknown> = {}) {
  const parameters = Object.entries(query).map(([name, schema]) => ({ name, in: "query", required: false, schema }));
  if (path) parameters.push({ name: path, in: "path", required: true, schema: texto });
  return { get: { tags: [tag], summary, parameters, responses: respuestas } };
}

export function GET() {
  return Response.json({
    openapi: "3.0.3",
    info: {
      title: "Productos y cotizaciones", version: "1.0.0",
      description: `API pública. Solo productos activos en tienda. Precio único en ARS. IVA pendiente de verificación.

1. Consultá **Productos** para obtener códigos e identificadores publicados. Las categorías se identifican por nombre.
2. Leé \`medidas.permitePersonalizacion\` antes de solicitar un corte. Las dimensiones originales incluyen unidades por eje y equivalencias en mm cuando están disponibles.
3. En **Precios**, usá el importe calculado por el servidor. La cotización devuelve \`data.items\` y \`data.resumen.importeCotizado\`. Un precio de catálogo nulo indica que faltan datos para cotizar.

**Fórmulas por pieza:** DIRECTO = tarifa; SUPERFICIE = largo (m) × ancho (m) × tarifa; LINEAL = largo (m) × tarifa; PIE = 0,2734 × espesor (in) × ancho (in) × largo (m) × tarifa. Redondeo a centavos antes de multiplicar por cantidad.`,
    },
    servers: [{ url: "/api/v1" }],
    paths: {
      "/productos": get("Productos", "Catálogo paginado. Espesor en la escala original del producto.", undefined, {
        buscar: texto, codigo: texto, categoria: texto, subcategoria: texto, unidadMedida: texto,
        espesor: numero, precioMin: numero, precioMax: numero,
        pagina: { type: "integer", minimum: 1, maximum: 100000, default: 1 },
        limite: { type: "integer", minimum: 1, maximum: 100, default: 20 },
        orden: { type: "string", enum: ["nombre", "-nombre", "precio", "-precio"] },
      }),
      "/productos/{id}": get("Productos", "Ficha pública por ID", "id"),
      "/productos/codigo/{codigo}": get("Productos", "Buscar por código exacto", "codigo"),
      "/productos/{id}/medidas": get("Productos", "Dimensiones originales, equivalencias y permiso de corte", "id"),
      "/productos/{id}/precio": get("Precios", "Precio por pieza, fórmula e importe", "id", { cantidad }),
      "/cotizaciones": { post: {
        tags: ["Precios"], summary: "Cotizar hasta 50 líneas sin reservar stock",
        description: "Por línea enviá id o codigo. Omití medidas para catálogo. Para cortes, indicá largo y unidad; el ancho omitido conserva el original. Espesor fijo. El servidor calcula la tarifa y redondea a centavos por pieza.",
        requestBody: solicitud, responses: respuestas,
      } },
      "/categorias": get("Clasificación", "Categorías publicadas"),
      "/categorias/{id}": get("Clasificación", "Categoría por nombre", "id"),
      "/categorias/{id}/subcategorias": get("Clasificación", "Subcategorías por nombre de categoría", "id"),
      "/unidades-medida": get("Clasificación", "Unidades de venta y de dimensiones"),
      "/configuracion": get("Servicio", "Modalidad de precios, IVA y límites"),
      "/health": get("Servicio", "Estado HTTP del servicio, sin consultar Firestore"),
    },
  }, { headers: { "Access-Control-Allow-Origin": "*" } });
}
