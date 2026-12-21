const texto = { type: "string", minLength: 1 };
const cantidad = { type: "number", minimum: 0.001, maximum: 10000, multipleOf: 0.001 };
const dimension = { type: "number", minimum: 0.001, maximum: 1000000 };
const objeto = (properties: Record<string, unknown>, required: string[]) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const linea = objeto(
  {
    id: texto,
    cantidad,
    cubrirM2: dimension,
    desperdicioPct: { type: "number", minimum: 0, maximum: 100 },
    medidas: objeto(
      {
        largo: dimension,
        ancho: dimension,
        espesor: dimension,
        unidad: { type: "string", enum: ["mm", "cm", "m", "in"] },
      },
      ["unidad", "largo"],
    ),
  },
  ["id"],
);
const items = {
  type: "array",
  minItems: 1,
  maxItems: 50,
  items: { ...linea, oneOf: [{ required: ["cantidad"] }, { required: ["cubrirM2"] }] },
};
const paginado = {
  pagina: { type: "integer", minimum: 1, maximum: 100000 },
  limite: { type: "integer", minimum: 1, maximum: 20 },
};
const respuestas = {
  "200": {
    description: "Operación procesada. Comprobar estado, motivos y permisos comerciales en data.",
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: { success: { type: "boolean" }, data: {}, meta: { type: "object" } },
        },
      },
    },
  },
  "400": { description: "Entrada o clave de idempotencia inválida" },
  "401": { description: "Falta un token Firebase válido" },
  "403": { description: "Permisos insuficientes" },
  "404": { description: "Función desactivada o recurso no disponible" },
  "409": { description: "RECONFIRMAR: revisar error.details. IDEMPOTENCY_CONFLICT: clave reutilizada." },
  "413": { description: "Cuerpo superior a 32 KiB" },
  "415": { description: "Se requiere application/json" },
  "422": { description: "Solo se admite guardar un borrador" },
  "429": { description: "Límite de solicitudes alcanzado" },
  "503": { description: "Servicio o configuración no disponibles" },
};
function get(summary: string, filtros: Record<string, unknown> = {}, conId = false) {
  const parameters = Object.entries(filtros).map(([name, schema]) => ({
    name,
    in: "query",
    required: false,
    schema,
  }));
  if (conId) parameters.push({ name: "id", in: "path", required: true, schema: texto });
  return { get: { summary, parameters, responses: respuestas } };
}
function post(summary: string, schema: unknown, ejemplo: unknown, escritura = false) {
  return {
    post: {
      summary,
      parameters: escritura ? [{ name: "Idempotency-Key", in: "header", required: true, schema: texto }] : [],
      requestBody: { required: true, content: { "application/json": { schema, example: ejemplo } } },
      responses: respuestas,
    },
  };
}
const ejemplo = { items: [{ id: "placa-a", cantidad: 30 }] };
export function GET() {
  return Response.json({
    openapi: "3.0.3",
    info: {
      title: "Maderas Caballero · Integración comercial de WhatsApp",
      version: "2.0.0",
      description:
        "Canal privado. Cada conversación usa una identidad verificada. Los importes de referencia no constituyen un total final.",
    },
    servers: [{ url: "/api/v2/whatsapp" }],
    security: [{ firebase: [] }],
    components: {
      securitySchemes: { firebase: { type: "http", scheme: "bearer", bearerFormat: "Firebase ID token" } },
    },
    paths: {
      "/productos/buscar": get("Buscar referencias y resolver ambigüedades", {
        q: texto,
        codigo: texto,
        elegido: texto,
        previo: texto,
        categoria: texto,
        material: texto,
        espesorMm: dimension,
        cantidad,
        ...paginado,
      }),
      "/productos/{id}": get("Ficha comercial", { cantidad }, true),
      "/productos/{id}/stock": get("Disponibilidad para la cantidad solicitada", { cantidad }, true),
      "/productos/{id}/alternativas": get("Relaciones aprobadas", { cantidad }, true),
      "/categorias": get("Taxonomía y filtros"),
      "/productos/comparar": post(
        "Comparación respecto de la primera referencia",
        objeto(
          { ids: { type: "array", items: texto, minItems: 2, maxItems: 5, uniqueItems: true }, cantidad },
          ["ids"],
        ),
        { ids: ["placa-a", "placa-b"], cantidad: 30 },
      ),
      "/cotizaciones/calcular": post("Simulación sin reserva", objeto({ items }, ["items"]), ejemplo),
      "/cotizaciones": post(
        "Revalidar y guardar",
        objeto(
          { items, revision: { type: "string", pattern: "^[a-f0-9]{64}$" }, borrador: { type: "boolean" } },
          ["items", "revision"],
        ),
        { ...ejemplo, revision: "0".repeat(64), borrador: true },
        true,
      ),
      "/cotizaciones/{id}": get("Recuperar una cotización propia", {}, true),
      "/politicas-comerciales": get("Condiciones vigentes"),
      "/leads": {
        ...get("Pendientes de seguimiento · permiso de ventas"),
        ...post(
          "Registrar o ampliar una oportunidad",
          objeto(
            {
              nombre: texto,
              contacto: texto,
              localidad: texto,
              obra: texto,
              productos: { type: "array", items: objeto({ id: texto, cantidad }, ["id"]), maxItems: 50 },
              fechaRequerida: { type: "string", format: "date-time" },
              cotizacionId: texto,
              motivo: texto,
              resumen: texto,
              oportunidadId: texto,
            },
            ["motivo"],
          ),
          { motivo: "Confirmar disponibilidad" },
          true,
        ),
      },
    },
  });
}
