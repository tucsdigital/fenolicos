import { z } from "zod";
import { ApiError, identificador } from "./schemas";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};
export function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}

const visitas = new Map<string, number>();
let minuto = 0;
function limitar(req: Request) {
  const ahora = Math.floor(Date.now() / 60000);
  if (minuto !== ahora) {
    visitas.clear();
    minuto = ahora;
  }
  // Solo confiar en cabeceras que reescribe el proxy de despliegue.
  const ip = process.env.VERCEL ? req.headers.get("x-real-ip") :
    process.env.API_TRUST_PROXY === "1" ? req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() : null;
  const clave = ip || "local";
  const n = (visitas.get(clave) ?? 0) + 1;
  if (n > (ip ? 120 : 600) || (!visitas.has(clave) && visitas.size >= 10000)) {
    throw new ApiError(429, "RATE_LIMIT", "Demasiadas consultas. Reintentá en un minuto.");
  }
  visitas.set(clave, n);
}

export async function leerJson(req: Request) {
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiError(415, "CONTENT_TYPE", "Se requiere application/json.");
  }
  const reader = req.body?.getReader();
  const decoder = new TextDecoder();
  let texto = "";
  let bytes = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 32768) {
      await reader.cancel();
      throw new ApiError(413, "BODY_TOO_LARGE", "Máximo 32 KiB.");
    }
    texto += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(texto + decoder.decode());
  } catch {
    throw new ApiError(400, "INVALID_JSON", "JSON inválido.");
  }
}

type Contexto = { params?: Record<string, string> };
type Entrada = { req: Request; params: Record<string, string>; query: Record<string, string> };
export function endpoint(handler: (entrada: Entrada) => unknown, aceptaQuery = false) {
  return async (req: Request, { params = {} }: Contexto = {}) => {
    try {
      limitar(req);
      const query = Object.create(null);
      new URL(req.url).searchParams.forEach((v, k) => {
        if (!aceptaQuery || k in query) throw new ApiError(400, "INVALID_QUERY", "Parámetro inesperado o repetido.");
        query[k] = v;
      });
      const data = await handler({ req, params: z.record(identificador).parse(params), query });
      return Response.json({ success: true, data, meta: { version: "1.0" } }, { headers: cors });
    } catch (e) {
      const error = e instanceof ApiError ? e : e instanceof z.ZodError
        ? new ApiError(400, "INVALID_INPUT", "Revisá los parámetros.", e.issues)
        : new ApiError(503, "SERVICE_UNAVAILABLE", "Servicio temporalmente no disponible.");
      if (error.status === 503) console.error("API catálogo:", e);
      const { code, message, details, status } = error;
      return Response.json({ success: false, error: { code, message, details } }, { status, headers: cors });
    }
  };
}
