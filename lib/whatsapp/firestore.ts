import { readFile } from "node:fs/promises";
import { getFirestore, type Transaction } from "firebase-admin/firestore";
import { getAdminAuth } from "../firebase-admin";
import { ApiError } from "../api/schemas";
import { configuracion, Fuente, id } from "./modelo";
import type { Actor, Repositorio, Lectura } from "./operaciones";

export async function autenticar(req: Request): Promise<Actor> {
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  const empresa = process.env.WHATSAPP_EMPRESA;
  if (!empresa) throw new ApiError(503, "CONFIG_REQUIRED", "Empresa sin configurar.");
  const decoded =
    token &&
    (await getAdminAuth()
      .verifyIdToken(token, true)
      .catch(() => null));
  if (!decoded) throw new ApiError(401, "UNAUTHORIZED", "Credencial inválida.");
  if (decoded.empresa !== empresa || decoded.whatsapp !== true)
    throw new ApiError(403, "FORBIDDEN", "Acceso denegado.");
  return { empresa: id.parse(empresa), uid: decoded.uid, ventas: decoded.ventas === true };
}

let cache: { empresa: string; hasta: number; valor: Promise<Fuente> } | undefined;
export function repositorio(empresa: string): Repositorio {
  const db = getFirestore(getAdminAuth().app);
  function lectura(tx?: Transaction): Lectura {
    async function cargar(ids?: string[]): Promise<Fuente> {
      const archivo = process.env.WHATSAPP_CONFIG;
      const validada = configuracion.safeParse(
        archivo ? JSON.parse(await readFile(archivo, "utf8")) : { empresa },
      );
      if (!validada.success)
        throw new ApiError(503, "INVALID_CONFIG", "Configuración comercial no disponible.");
      const config = validada.data;
      if (config.empresa !== empresa) throw new Error("Configuración de otra empresa");
      if (ids?.length === 0) return { config, registros: [] };
      const productos = db.collection("productos");
      const refs = ids?.map((k) => productos.doc(k));
      const docs = refs
        ? await (tx ? tx.getAll(...refs) : db.getAll(...refs))
        : (await (tx ? tx.get(productos) : productos.get())).docs;
      const totales = new Map<string, number>();
      let fallo = false;
      try {
        const activas = db.collection("reservasStock").where("estado", "==", "activa");
        const reservas = await (tx ? tx.get(activas) : activas.get());
        for (const doc of reservas.docs) {
          const { productoId, cantidad, expiresAt } = doc.data();
          const vence = Date.parse(expiresAt);
          if (!Number.isFinite(vence) || !Number.isFinite(cantidad) || cantidad <= 0) {
            fallo = true;
            break;
          }
          if (vence > Date.now()) totales.set(productoId, (totales.get(productoId) ?? 0) + cantidad);
        }
      } catch {
        fallo = true;
      }
      return {
        config,
        registros: docs.flatMap((doc) => {
          const datos = doc.data();
          if (
            !datos ||
            (datos.empresa != null && datos.empresa !== empresa) ||
            (datos.empresaId != null && datos.empresaId !== empresa)
          )
            return [];
          for (const campo of ["stockActualizadoEl", "precioVigenteHasta"]) {
            if (typeof datos[campo]?.toDate === "function")
              datos[campo] = datos[campo].toDate().toISOString();
          }
          return [{ id: doc.id, datos, reservadas: fallo ? null : (totales.get(doc.id) ?? 0) }];
        }),
      };
    }
    return {
      async leer(path) {
        return (await (tx ? tx.get(db.doc(path)) : db.doc(path).get())).data();
      },
      async fuente(ids) {
        if (tx || ids) return cargar(ids);
        if (!cache || cache.empresa !== empresa || cache.hasta <= Date.now()) {
          cache = {
            empresa,
            hasta: Date.now() + 15000,
            valor: cargar().catch((e) => {
              cache = undefined;
              throw e;
            }),
          };
        }
        return cache.valor;
      },
    };
  }
  return {
    ...lectura(),
    atomico: (accion) =>
      db.runTransaction((tx) =>
        accion({
          ...lectura(tx),
          escribir: (path, datos) => {
            tx.set(db.doc(path), datos);
          },
        }),
      ),
    async pendientes() {
      const snap = await db
        .collection("leads")
        .where("empresa", "==", empresa)
        .where("origen", "==", "whatsapp")
        .where("estado", "==", "nuevo")
        .limit(50)
        .get();
      return snap.docs.map((doc) => ({
        id: doc.id,
        motivo: doc.get("motivo"),
        actualizadoEl: doc.get("actualizadoEl"),
      }));
    },
  };
}
