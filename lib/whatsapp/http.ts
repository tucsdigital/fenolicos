import { ZodError } from "zod";
import { ApiError } from "../api/schemas";
import { leerJson } from "../api/http";
import { id } from "./modelo";
import { Actor, ejecutar, Repositorio } from "./operaciones";

const uso = new Map<string, number>();
let minuto = 0;
type Servicios = {
  autenticar: (req: Request) => Promise<Actor>;
  repositorio: (empresa: string) => Repositorio;
};
export async function responder(req: Request, ruta: string[], servicios?: Servicios) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    if (process.env.WHATSAPP_API_ENABLED !== "1")
      throw new ApiError(404, "NOT_FOUND", "Recurso no disponible.");
    const entorno = servicios ?? (await import("./firestore"));
    const actor = await entorno.autenticar(req);
    const ventana = Math.floor(Date.now() / 60000);
    if (minuto !== ventana) {
      uso.clear();
      minuto = ventana;
    }
    const consultas = (uso.get(actor.uid) ?? 0) + 1;
    if (consultas > 120) throw new ApiError(429, "RATE_LIMIT", "Reintentá en un minuto.");
    uso.set(actor.uid, consultas);
    const query = Object.create(null);
    new URL(req.url).searchParams.forEach((valor, nombre) => {
      if (nombre in query) throw new ApiError(400, "INVALID_QUERY", "Parámetro repetido.");
      query[nombre] = valor;
    });
    const data = await ejecutar(
      entorno.repositorio(actor.empresa),
      actor,
      req.method,
      ruta.map((v) => id.parse(v)),
      query,
      req.method === "POST" ? await leerJson(req) : undefined,
      req.headers.get("Idempotency-Key"),
    );
    return Response.json({ success: true, data, meta: { version: "2.0" } }, { headers });
  } catch (e) {
    const error =
      e instanceof ApiError
        ? e
        : e instanceof ZodError
          ? new ApiError(
              400,
              "INVALID_INPUT",
              "Revisá los campos.",
              e.issues.map((i) => i.path),
            )
          : new ApiError(503, "UNAVAILABLE", "Servicio temporalmente no disponible.");
    const { code, message, details, status } = error;
    return Response.json({ success: false, error: { code, message, details } }, { status, headers });
  }
}
