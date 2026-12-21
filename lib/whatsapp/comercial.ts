import { ApiError } from "../api/schemas";
import { prepararPrecio } from "../api/precios";
import { Ficha, Fuente, Linea, Registro, vigente } from "./modelo";

const texto = (v: unknown) => (typeof v === "number" || typeof v === "string" ? String(v).trim() : "");
export const normal = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
export function adaptar(r: Registro, aprobada: Ficha | undefined, ahora: number) {
  const p = r.datos;
  const f = vigente(aprobada, ahora) ? aprobada : undefined;
  const estado = normal(texto(p.estado));
  if (
    p.interno ||
    p.restringido ||
    p.privado ||
    p.activo === false ||
    (estado && estado !== "activo") ||
    (!estado && !f?.publicar) ||
    (aprobada && !f?.publicar) ||
    !texto(p.nombre)
  )
    return null;
  const unidad = texto(p.unidadMedida).toUpperCase().replace("²", "2");
  // Deshabilitar la inferencia histórica de pulgadas para PIE. Solo usar ejes declarados.
  const unidades = f?.unidades ?? p.unidadesDimensiones ?? {};
  const motor = prepararPrecio({ ...p, unidadesDimensiones: unidades }, unidad);
  const m = motor.medidas;
  const a = f?.atributos;
  const atributos = {
    ...a,
    categoria: a?.categoria ?? texto(p.categoria),
    subcategoria: a?.subcategoria ?? texto(p.subcategoria ?? p.subCategoria),
    material: a?.material ?? texto(p.tipoMaterial ?? p.tipoMadera),
  };
  const identidad = {
    id: r.id,
    codigo: texto(p.codigo),
    nombre: f?.nombre ?? texto(p.nombre),
    nombreOriginal: texto(p.nombre),
    nombreCorto: f?.corto ?? null,
    publicado: true,
  };
  const medidas = {
    ...m,
    texto:
      (["largo", "ancho", "espesor"] as const)
        .map((k) => (m[k] && m.unidades[k] ? `${k}: ${m[k]} ${m.unidades[k]}` : ""))
        .filter(Boolean)
        .join(", ") || null,
  };
  const venta = f?.venta;
  const foto = f?.galeria?.[0] ?? null;
  const contenido = {
    descripcion: f?.descripcion ?? null,
    caracteristicas: f?.caracteristicas ?? [],
    limitaciones: f?.limitaciones ?? [],
    usos: f?.usos ?? [],
    sinonimos: f?.sinonimos ?? [],
    imagenPrincipal: foto,
    galeria: f?.galeria ?? [],
    fichaTecnica: f?.fichaTecnica ?? null,
  };
  return { identidad, atributos, unidad, medidas, contenido, venta, f, r, motor, ahora };
}
export type Producto = NonNullable<ReturnType<typeof adaptar>>;
export function catalogo(fuente: Fuente, ahora: number) {
  const mapa = new Map<string, Producto>();
  for (const r of fuente.registros) {
    const ficha = Object.hasOwn(fuente.config.aprobados, r.id) ? fuente.config.aprobados[r.id] : undefined;
    const p = adaptar(r, ficha, ahora);
    if (p) mapa.set(r.id, p);
  }
  return mapa;
}
export type Catalogo = ReturnType<typeof catalogo>;
export function obtener(c: Catalogo, id: string) {
  const p = c.get(id);
  if (!p) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Referencia no disponible.");
  return p;
}

export function stock(p: Producto, cantidad: number) {
  const { r, ahora } = p;
  const v = vigente(p.venta, ahora) ? p.venta : undefined;
  const n = r.datos.stock;
  const fecha = Date.parse(texto(r.datos.stockActualizadoEl));
  const base = {
    actualizadoEl: Number.isFinite(fecha) ? new Date(fecha).toISOString() : null,
    puedeReservar: false,
    bajoPedido: v?.bajoPedido ?? null,
    plazo: v?.plazo ?? null,
  };
  const consultar = (motivo: string) => ({ ...base, estado: "CONSULTAR", motivo });
  if (v?.discontinuado) return { ...base, estado: "DESCONTINUADO", motivo: "DESCONTINUADO" };
  if (r.reservadas == null) return consultar("FUENTE_NO_DISPONIBLE");
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || !base.actualizadoEl || !v?.stockMaxMinutos)
    return consultar("STOCK_DESCONOCIDO");
  if (fecha > ahora || ahora - fecha >= v.stockMaxMinutos * 60000) return consultar("STOCK_VENCIDO");
  const libre = Math.max(0, n - r.reservadas);
  if (libre < cantidad)
    return {
      ...base,
      estado: v.bajoPedido ? "BAJO_PEDIDO" : libre ? "STOCK_BAJO" : "AGOTADO",
      motivo: libre ? "STOCK_INSUFICIENTE" : "AGOTADO",
    };
  return { ...base, estado: libre <= (v.umbralBajo ?? 0) ? "STOCK_BAJO" : "DISPONIBLE", motivo: null };
}

// Importes en centavos; porcentajes en puntos básicos. Redondeo de mitad hacia arriba.
function proporcion(n: number, factor: number, divisor: number) {
  const d = BigInt(divisor);
  return Number((BigInt(n) * BigInt(factor) + d / BigInt(2)) / d);
}
function cobertura(p: Producto, l: Linea) {
  const area = p.medidas.superficieM2;
  if (!l.cubrirM2 || !area || !p.f?.placaRectangular) return null;
  const minimo = Math.ceil(Number((l.cubrirM2 / area).toPrecision(14)));
  const cantidad = Math.ceil(
    Number(((l.cubrirM2 * (1 + (l.desperdicioPct ?? 0) / 100)) / area).toPrecision(14)),
  );
  return {
    superficieM2: area,
    minimo,
    cantidad,
    desperdicioPct: l.desperdicioPct ?? 0,
    adicionales: cantidad - minimo,
    cubiertaM2: cantidad * area,
    aclaracion: "Mínimo teórico. La distribución y los cortes pueden requerir placas adicionales.",
  };
}
export function evaluar(p: Producto, l: Linea) {
  const coberturaM2 = cobertura(p, l);
  const cantidad = coberturaM2?.cantidad ?? l.cantidad ?? 0;
  const disponibilidad = stock(p, cantidad || 1);
  const v = vigente(p.venta, p.ahora) ? p.venta : undefined;
  const bloqueos: string[] = [],
    pendientes: string[] = [];
  const raw = p.r.datos;
  if (l.cubrirM2 && !coberturaM2) bloqueos.push("GEOMETRIA_NO_VERIFICADA");
  if (!p.unidad) bloqueos.push("UNIDAD_DESCONOCIDA");
  if (
    !v ||
    !v.publicarPrecio ||
    raw.precioPrivado ||
    raw.listaPrivada ||
    (raw.moneda && raw.moneda !== "ARS")
  )
    bloqueos.push(p.venta && !v ? "PRECIO_VENCIDO" : "PRECIO_NO_AUTORIZADO");
  const hastaOrigen = raw.precioVigenteHasta == null ? Infinity : Date.parse(texto(raw.precioVigenteHasta));
  if (!(hastaOrigen > p.ahora)) bloqueos.push("VIGENCIA_NO_CONFIRMADA");
  if (raw.precioVenta != null && !(Number(texto(raw.precioVenta).replace(",", ".")) > 0))
    bloqueos.push("PRECIO_INVALIDO");
  if (
    v &&
    (cantidad < v.minimo ||
      cantidad > v.maximo ||
      Math.round(cantidad * 1000) % Math.round(v.multiplo * 1000) !== 0 ||
      (!Number.isInteger(cantidad) && ["UNIDAD", "PIE", "M2", "ML"].includes(p.unidad)))
  )
    bloqueos.push("CANTIDAD_INCOMPATIBLE");
  let calculo: ReturnType<typeof p.motor.calcular> = null;
  try {
    calculo = p.motor.calcular(1, l.medidas);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    bloqueos.push(e.code);
  }
  if (!calculo) bloqueos.push("FORMULA_O_PRECIO_INVALIDO");
  if (
    calculo?.formula.tarifa === 1 ||
    calculo?.precioUnitario === 1 ||
    Number(texto(raw.precioVenta).replace(",", ".")) === 1
  )
    bloqueos.push("PRECIO_SOSPECHOSO");
  if (disponibilidad.estado === "DESCONTINUADO") bloqueos.push("DESCONTINUADO");
  else if (disponibilidad.estado === "BAJO_PEDIDO") {
    if (!v?.plazo) pendientes.push("PLAZO_PENDIENTE");
  } else if (disponibilidad.motivo) pendientes.push(disponibilidad.motivo);
  if (!v || v.iva.tipo === "DESCONOCIDO") pendientes.push("IVA_PENDIENTE");
  if (!v?.condiciones || v.descuentoPb == null) pendientes.push("CONDICIONES_PENDIENTES");
  if (pendientes.length && !v?.estimar) bloqueos.push("ESTIMACION_NO_AUTORIZADA");
  const unitario = Math.round((calculo?.precioUnitario ?? 0) * 100);
  const base =
    cantidad > 0 && cantidad <= 10000 ? proporcion(unitario, Math.round(cantidad * 1000), 1000) : 0;
  if (!Number.isSafeInteger(base) || base > Number.MAX_SAFE_INTEGER / 100 || base <= 0)
    bloqueos.push("IMPORTE_INVALIDO");
  const mostrar = !bloqueos.length;
  const final = mostrar && !pendientes.length;
  const estado = final ? "COTIZABLE" : mostrar ? "ESTIMACION" : "REQUIERE_REVISION";
  const dto = mostrar && v?.descuentoPb != null ? proporcion(base, v.descuentoPb, 10000) : null;
  const subtotal = base - (dto ?? 0);
  const iva = v?.iva ?? { tipo: "DESCONOCIDO" as const };
  const impuesto =
    !mostrar || dto == null || iva.tipo === "DESCONOCIDO"
      ? null
      : iva.tipo === "NO_APLICA"
        ? 0
        : proporcion(subtotal, iva.tasaPb, iva.tipo === "ADICIONAL" ? 10000 : 10000 + iva.tasaPb);
  const total = subtotal + (iva.tipo === "ADICIONAL" ? (impuesto ?? 0) : 0);
  return {
    id: l.id,
    nombre: p.identidad.nombre,
    cantidad: cantidad || null,
    unidad: p.unidad,
    moneda: "ARS",
    modalidad: "UNICO",
    lista: null,
    coberturaM2,
    disponibilidad,
    estado,
    puedeMostrarPrecio: mostrar,
    puedeEstimar: mostrar,
    puedeCotizar: final,
    requiereAsesor: !final,
    motivos: [...bloqueos, ...pendientes],
    siguienteAccion: final ? "CONFIRMAR" : mostrar ? "VERIFICAR_CONDICIONES" : "DERIVAR",
    validacionPrecio: mostrar ? "VERIFICADO" : "REVISION",
    vigencia:
      mostrar && v && p.f
        ? new Date(Math.min(hastaOrigen, Date.parse(v.hasta), Date.parse(p.f.hasta))).toISOString()
        : null,
    minimo: v?.minimo ?? null,
    multiplo: v?.multiplo ?? null,
    maximo: v?.maximo ?? null,
    condiciones: mostrar ? (v?.condiciones ?? null) : null,
    precioUnitario: mostrar ? unitario / 100 : null,
    formula: mostrar && calculo ? calculo.formula : null,
    medidasMm: calculo?.medidasMm ?? null,
    importeBase: mostrar ? base / 100 : null,
    descuentoPb: v?.descuentoPb ?? null,
    descuento: dto == null ? null : dto / 100,
    subtotal: mostrar && dto != null ? subtotal / 100 : null,
    iva,
    impuesto: impuesto == null ? null : impuesto / 100,
    totalFinal: final ? total / 100 : null,
  };
}
