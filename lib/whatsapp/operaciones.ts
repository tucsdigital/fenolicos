import { createHash } from "node:crypto";
import { ApiError } from "../api/schemas";
import { catalogo, Catalogo, evaluar, obtener, stock } from "./comercial";
import { buscar, compararProductos, detalle, relaciones } from "./busqueda";
import {
  busqueda,
  comparar,
  consulta,
  Fuente,
  guardar,
  id,
  lead,
  Linea,
  simulacion,
  temas,
  vigente,
} from "./modelo";

type Documento = Record<string, unknown>;
export type Actor = { empresa: string; uid: string; ventas: boolean };
export interface Lectura {
  fuente(ids?: string[]): Promise<Fuente>;
  leer(ruta: string): Promise<Documento | undefined>;
}
export interface Transaccion extends Lectura {
  escribir(ruta: string, datos: Documento): void;
}
export interface Repositorio extends Lectura {
  atomico<T>(accion: (tx: Transaccion) => Promise<T>): Promise<T>;
  pendientes(): Promise<Documento[]>;
}
export const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const revision = (c: Catalogo, lineas: Linea[], actor: Actor) => {
  const items = lineas.map((l) => evaluar(obtener(c, l.id), l));
  const completo = items.every((l) => l.puedeCotizar);
  const estimable = items.every((l) => l.puedeEstimar);
  const estado = completo ? "COTIZABLE" : estimable ? "ESTIMACION" : "REQUIERE_REVISION";
  const sumar = (k: "totalFinal" | "importeBase") =>
    items.reduce((s, i) => s + Math.round(i[k]! * 100), 0) / 100;
  const resumen = {
    estado,
    moneda: "ARS",
    importeBase: estimable ? sumar("importeBase") : null,
    totalFinal: completo ? sumar("totalFinal") : null,
    vigencia: estimable ? items.map((i) => i.vigencia!).sort()[0] : null,
  };
  return { items, resumen, revision: hash([actor.empresa, actor.uid, lineas, items]) };
};
const inexistente = () => new ApiError(404, "NOT_FOUND", "Recurso no disponible.");
async function propia(db: Lectura, actor: Actor, referencia: string) {
  const cot = await db.leer(`waCotizaciones/${id.parse(referencia)}`);
  if (!cot || cot.empresa !== actor.empresa || cot.uid !== actor.uid) throw inexistente();
  return cot.resultado;
}

async function persistir(
  db: Repositorio,
  actor: Actor,
  operacion: string,
  clave: string | null,
  cuerpo: unknown,
) {
  const key = id.parse(clave);
  const scope = hash([actor.empresa, actor.uid, operacion, key]);
  const ruta = `waReintentos/${scope}`;
  const pedido = operacion === "cotizaciones" ? guardar.parse(cuerpo) : lead.parse(cuerpo);
  const firma = hash(pedido);
  return db.atomico(async (tx) => {
    const previo = await tx.leer(ruta);
    if (previo) {
      if (previo.firma !== firma)
        throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "La clave ya identifica otra solicitud.");
      return previo.resultado;
    }
    const { uid, empresa } = actor;
    const fecha = new Date().toISOString();
    let resultado: Documento;
    if ("items" in pedido) {
      const fuente = await tx.fuente(pedido.items.map((l) => l.id));
      const actual = revision(catalogo(fuente, Date.now()), pedido.items, actor);
      if (actual.revision !== pedido.revision)
        throw new ApiError(409, "RECONFIRMAR", "Las condiciones cambiaron.", actual);
      if (!pedido.borrador && actual.resumen.estado !== "COTIZABLE")
        throw new ApiError(422, "SOLO_BORRADOR", "Faltan condiciones comerciales para confirmar.");
      resultado = { id: scope, fecha, borrador: pedido.borrador, ...actual };
      tx.escribir(`waCotizaciones/${scope}`, { uid, empresa, resultado, solicitud: pedido.items });
    } else {
      if (pedido.cotizacionId) await propia(tx, actor, pedido.cotizacionId);
      if (pedido.productos?.length) {
        const c = catalogo(await tx.fuente(pedido.productos.map((l) => l.id)), Date.now());
        pedido.productos.forEach((l) => obtener(c, l.id));
      }
      const { oportunidadId, ...campos } = pedido;
      const codigo = oportunidadId ?? `wa_${scope}`;
      const ref = `leads/${codigo}`;
      const anterior = await tx.leer(ref);
      if (oportunidadId && (!anterior || anterior.empresa !== empresa || anterior.waUid !== uid))
        throw inexistente();
      if (!oportunidadId && anterior) throw new ApiError(409, "LEAD_EXISTS", "Referencia ocupada.");
      tx.escribir(ref, {
        estado: "nuevo",
        prioridad: "media",
        createdAt: fecha,
        ...anterior,
        ...campos,
        empresa,
        waUid: uid,
        origen: "whatsapp",
        actualizadoEl: fecha,
      });
      resultado = { id: codigo, registrado: true, vendedorNotificado: false };
    }
    tx.escribir(ruta, { firma, resultado });
    return resultado;
  });
}

export async function ejecutar(
  db: Repositorio,
  actor: Actor,
  metodo: string,
  partes: string[],
  query: Record<string, string>,
  cuerpo?: unknown,
  clave: string | null = null,
) {
  const ruta = partes.join("/");
  if (metodo === "POST") {
    if (Object.keys(query).length) throw new ApiError(400, "INVALID_QUERY", "Parámetros inesperados.");
    if (ruta === "cotizaciones" || ruta === "leads") return persistir(db, actor, ruta, clave, cuerpo);
    if (ruta === "cotizaciones/calcular") {
      const { items } = simulacion.parse(cuerpo);
      return revision(catalogo(await db.fuente(items.map((l) => l.id)), Date.now()), items, actor);
    }
    if (ruta === "productos/comparar") {
      const { ids, cantidad } = comparar.parse(cuerpo);
      const c = catalogo(await db.fuente(ids), Date.now());
      return compararProductos(
        ids.map((i) => obtener(c, i)),
        cantidad,
      );
    }
    throw inexistente();
  }
  if (ruta === "productos/buscar") {
    const filtros = busqueda.parse(query);
    return buscar(catalogo(await db.fuente(), Date.now()), filtros);
  }
  if (partes[0] === "productos" && partes.length >= 2 && partes.length <= 3 && partes[1] !== "comparar") {
    const { cantidad } = consulta.parse(query);
    const c = catalogo(await db.fuente(partes[2] === "stock" ? [partes[1]] : undefined), Date.now());
    const p = obtener(c, partes[1]);
    if (!partes[2]) return detalle(c, p, cantidad);
    if (partes[2] === "stock") return stock(p, cantidad);
    if (partes[2] === "alternativas") return relaciones(c, p, cantidad);
  }
  if (Object.keys(query).length) throw new ApiError(400, "INVALID_QUERY", "Parámetros inesperados.");
  if (partes[0] === "cotizaciones" && partes.length === 2 && partes[1] !== "calcular")
    return propia(db, actor, partes[1]);
  if (ruta === "leads") {
    if (!actor.ventas) throw new ApiError(403, "FORBIDDEN", "Se requiere permiso de ventas.");
    return db.pendientes();
  }
  if (ruta === "politicas-comerciales") {
    const { politicas } = (await db.fuente([])).config;
    return Object.fromEntries(
      temas.map((t) => [t, vigente(politicas[t], Date.now()) ? politicas[t]?.texto : "CONSULTAR"]),
    );
  }
  if (ruta === "categorias") {
    const productos = Array.from(catalogo(await db.fuente(), Date.now()).values());
    const distintos = (a: string[]) => Array.from(new Set(a.filter(Boolean))).sort();
    return {
      categorias: distintos(productos.map((p) => p.atributos.categoria)).map((nombre) => ({
        nombre,
        subcategorias: distintos(
          productos.filter((p) => p.atributos.categoria === nombre).map((p) => p.atributos.subcategoria),
        ),
      })),
      filtros: ["q", "codigo", "categoria", "material", "espesorMm", "cantidad"],
    };
  }
  throw inexistente();
}
