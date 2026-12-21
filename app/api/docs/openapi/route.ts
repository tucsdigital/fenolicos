import { catalogo, producto } from "../../../../lib/api/catalogo";
import { comercializacion, iva, unidades } from "../../../../lib/api/precios";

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
const corte = { codigo: "FEN-18", cantidad: 3, medidas: { largo: 2000, ancho: 1000, unidad: "mm" as const } };
const solicitud = {
  required: true,
  content: { "application/json": {
    schema: {
      type: "object", required: ["items"], additionalProperties: false,
      properties: { items: { type: "array", items: item, minItems: 1, maxItems: 50 } },
    },
    example: { items: [corte] },
  } },
};
// Ejemplos reproducibles, independientes del catálogo real.
const placa = producto("placa-18", {
  nombre: "Fenólico de 18 mm", codigo: "FEN-18",
  categoria: "Maderas", subcategoria: "Placas", tipoMaterial: "Pino",
  descripcion: "Placa de 2440 × 1220 mm", largo: 2440, ancho: 1220, espesor: 18,
  unidadDimensiones: "mm", unidadMedida: "M2", precioPorM2: 20000, permitePersonalizacion: true,
});
const muestra = catalogo([placa]);
const categoria = muestra.categorias()[0];
const ejemplos: Record<string, unknown> = {
  "/productos": muestra.listar({}),
  "/productos/{id}": placa.datos,
  "/productos/codigo/{codigo}": placa.datos,
  "/productos/{id}/medidas": placa.datos.medidas,
  "/productos/{id}/precio": muestra.cotizar([{ id: placa.datos.id, cantidad: 1 }]).items[0],
  "/cotizaciones": muestra.cotizar([corte]),
  "/categorias": [categoria],
  "/categorias/{id}": categoria,
  "/categorias/{id}/subcategorias": categoria.subcategorias,
  "/unidades-medida": { dimensiones: Object.keys(unidades), venta: muestra.unidades() },
  "/configuracion": { ...comercializacion, iva, maxItems: 50, maxCantidad: 10000, maxPagina: 100 },
  "/health": { estado: "OK" },
};

const respuestas = (ruta: string) => ({
  "200": {
    description: "Resultado en data. Importes en ARS. Los campos fiscales pendientes se devuelven como null.",
    content: { "application/json": { example: { success: true, data: ejemplos[ruta], meta: { version: "1.0" } }, schema: { type: "object", properties: {
      success: { type: "boolean" }, data: {}, meta: { type: "object", properties: { version: texto } },
    } } } },
  },
  default: {
    description: "400 entrada inválida · 404 inexistente · 409 código duplicado · 413 tamaño · 415 formato · 422 sin cotización · 429 límite · 503 servicio",
    content: { "application/json": { example: { success: false, error: { code: "PRODUCT_NOT_FOUND", message: "Producto no encontrado." } } } },
  },
});
const campos: Record<string, string> = {
  buscar: "Coincidencia parcial en el nombre o el código.", codigo: "Código comercial exacto.",
  categoria: "Nombre de la categoría.", subcategoria: "Nombre de la subcategoría.",
  unidadMedida: "Unidad de venta, por ejemplo M2 o PIE.", espesor: "Valor en la unidad original de la ficha.",
  precioMin: "Precio mínimo por pieza, en ARS.", precioMax: "Precio máximo por pieza, en ARS.",
  pagina: "Número de página.", limite: "Productos por página.", orden: "El prefijo − indica orden descendente.",
  cantidad: "Número de piezas enteras.",
};
function get(ruta: string, tag: string, summary: string, description: string, query: Record<string, unknown> = {}) {
  const parameters = Object.entries(query).map(([name, schema]) => ({ name, in: "query", required: false, schema, description: campos[name] }));
  const path = ruta.match(/\{(\w+)\}/)?.[1];
  if (path) parameters.unshift({ name: path, in: "path", required: true, schema: texto,
    description: ruta.startsWith("/categorias") ? "Nombre exacto de la categoría." : campos[path] ?? "Identificador del producto." });
  return { [ruta]: { get: { tags: [tag], summary, description, parameters, responses: respuestas(ruta) } } };
}

export function GET() {
  return Response.json({
    openapi: "3.0.3",
    info: {
      title: "Fenólicos & Maderas · API de catálogo y precios", version: "1.0.0",
      description: "Catálogo general de Fenólicos & Maderas. La consulta de fichas técnicas, precios y cotizaciones abarca todas las referencias registradas, independientemente de su publicación en tienda.",
    },
    servers: [{ url: "/api/v1" }],
    paths: {
      ...get("/productos", "Catálogo", "Listado de productos", "Incluye todos los productos registrados, incluso los inactivos y los que no figuran en la tienda. Los filtros se aplican antes de la paginación. Cada página contiene 20 fichas por defecto y admite hasta 100.", {
        buscar: texto, codigo: texto, categoria: texto, subcategoria: texto, unidadMedida: texto,
        espesor: numero, precioMin: numero, precioMax: numero,
        pagina: { type: "integer", minimum: 1, maximum: 100000, default: 1 },
        limite: { type: "integer", minimum: 1, maximum: 100, default: 20 },
        orden: { type: "string", enum: ["nombre", "-nombre", "precio", "-precio"] },
      }),
      ...get("/productos/{id}", "Catálogo", "Ficha técnica", "Reúne la descripción, el material, las dimensiones y el precio de catálogo. Un precio nulo indica que faltan datos para calcular el importe."),
      ...get("/productos/codigo/{codigo}", "Catálogo", "Consulta por código", "Localiza una referencia comercial por coincidencia exacta. Si el código corresponde a varias fichas, la API devuelve 409. En ese caso, la consulta requiere el ID del producto."),
      ...get("/categorias", "Catálogo", "Categorías", "Agrupa las referencias del catálogo general por categoría e incluye sus subcategorías. El nombre de cada categoría funciona como identificador."),
      ...get("/categorias/{id}", "Catálogo", "Detalle de categoría", "Devuelve el nombre y las subcategorías de una familia de productos."),
      ...get("/categorias/{id}/subcategorias", "Catálogo", "Subcategorías", "Enumera las subcategorías de los productos registrados en la categoría seleccionada."),
      ...get("/productos/{id}/medidas", "Dimensiones", "Medidas y cortes", "La ficha conserva la unidad de cada eje y sus equivalencias disponibles en milímetros. El campo permitePersonalizacion indica si se admiten cortes."),
      ...get("/unidades-medida", "Dimensiones", "Unidades de medida", "Distingue las unidades de venta del catálogo de las unidades admitidas para los cortes: milímetros (mm), centímetros (cm), metros (m) y pulgadas (in)."),
      ...get("/productos/{id}/precio", "Precios", "Precio por cantidad", "Calcula el importe de piezas enteras con las medidas de catálogo. El resultado detalla la tarifa, el factor de conversión y el precio unitario.", { cantidad }),
      "/cotizaciones": { post: {
        tags: ["Precios"], summary: "Cotización a medida",
        description: "Una cotización admite hasta 50 líneas de 10.000 piezas cada una. Cada línea requiere un ID o un código. Sin medidas, se cotiza la pieza completa. Para cortes se requieren largo y unidad; el ancho omitido conserva su valor original. El espesor es fijo. La cotización no reserva stock.",
        requestBody: solicitud, responses: respuestas("/cotizaciones"),
      } },
      ...get("/configuracion", "Servicio", "Condiciones comerciales", "La tarifa es única para todas las plataformas. Los importes se expresan en pesos argentinos. El tratamiento del IVA está pendiente de verificación; un valor nulo no indica exención."),
      ...get("/health", "Servicio", "Estado del servicio", "Verifica la disponibilidad del servidor HTTP. La consulta no accede al catálogo."),
    },
  }, { headers: { "Access-Control-Allow-Origin": "*" } });
}
