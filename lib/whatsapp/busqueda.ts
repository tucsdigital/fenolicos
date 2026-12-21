import type { z } from "zod";
import { ApiError } from "../api/schemas";
import { Catalogo, evaluar, normal, obtener, Producto } from "./comercial";
import type { busqueda } from "./modelo";

function breve(p: Producto, cantidad: number) {
  const {
    estado,
    precioUnitario,
    moneda,
    motivos,
    siguienteAccion,
    puedeMostrarPrecio,
    puedeEstimar,
    puedeCotizar,
    requiereAsesor,
    disponibilidad,
  } = evaluar(p, { id: p.r.id, cantidad });
  return {
    id: p.r.id,
    codigo: p.identidad.codigo,
    nombre: p.identidad.nombre,
    unidad: p.unidad,
    atributos: p.atributos,
    medidas: p.medidas.mm,
    precioUnitario,
    moneda,
    estado,
    motivos,
    siguienteAccion,
    puedeMostrarPrecio,
    puedeEstimar,
    puedeCotizar,
    requiereAsesor,
    disponibilidad: disponibilidad.estado,
  };
}
function grupo(p: Producto) {
  const { largo, ancho, espesor } = p.medidas.mm;
  const lados = p.f?.placaRectangular && p.f.ladosIntercambiables ? [largo, ancho].sort() : [largo, ancho];
  return JSON.stringify([
    p.unidad,
    p.atributos.tipo ?? p.atributos.categoria,
    lados,
    espesor,
    p.venta?.iva,
    p.venta?.descuentoPb,
    p.venta?.condiciones,
  ]);
}
export function compararProductos(productos: Producto[], cantidad: number) {
  const opciones = productos.map((p) => ({
    ...breve(p, cantidad),
    calculo: evaluar(p, { id: p.r.id, cantidad }),
  }));
  const comparables =
    productos.every((p) => grupo(p) === grupo(productos[0])) &&
    opciones.every((o) => o.precioUnitario != null);
  const diferencias = opciones.slice(1).map((o) => ({
    id: o.id,
    respectoDe: opciones[0].id,
    diferenciaBase: comparables
      ? (Math.round(o.calculo.importeBase! * 100) - Math.round(opciones[0].calculo.importeBase! * 100)) / 100
      : null,
    atributos: Object.keys({ ...opciones[0].atributos, ...o.atributos }).filter(
      (k) => Reflect.get(o.atributos, k) !== Reflect.get(opciones[0].atributos, k),
    ),
  }));
  return { opciones, comparables, diferencias, equivalenciaTecnicaConfirmada: false };
}
export function relaciones(c: Catalogo, p: Producto, cantidad: number) {
  const opciones = (ids: string[] = []) =>
    ids
      .filter((id) => id !== p.r.id && c.has(id))
      .slice(0, 5)
      .map((id) => ({ ...breve(obtener(c, id), cantidad), motivo: "RELACION_APROBADA" }));
  return { alternativas: opciones(p.f?.alternativas), complementos: opciones(p.f?.complementos) };
}
export function detalle(c: Catalogo, p: Producto, cantidad: number) {
  return {
    ...p.identidad,
    atributos: p.atributos,
    medidas: p.medidas,
    contenido: p.contenido,
    verificadoEl: p.f?.verificadoEl ?? null,
    comercializacion: evaluar(p, { id: p.r.id, cantidad }),
    alternativas: p.f?.alternativas?.filter((id) => c.has(id)) ?? [],
    complementos: p.f?.complementos?.filter((id) => c.has(id)) ?? [],
  };
}

const limpiar = (s: string) =>
  normal(s)
    .replace(/\briv\s+(\d+)\b/g, "riv$1")
    .replace(/\b(?:feno|fenolicos?|fenolcio)\b/g, "fenolico")
    .replace(/\beuca(?:liptus|lipto)?\b/g, "euca")
    .replace(/\bfiln\b/g, "film")
    .replace(/[^a-z0-9+]+/g, " ")
    .trim();
const tokens = (s: string) => limpiar(s).split(" ").filter(Boolean);
const numero = (s: string) => Number(s.replace(",", "."));
function milimetros(valor: string, unidad?: string) {
  const n = numero(valor);
  if (unidad === "m" || (!unidad && /[.,]/.test(valor))) return n * 1000;
  if (unidad === "cm") return n * 10;
  return unidad === "mm" || n >= 100 ? n : NaN;
}
export function buscar(c: Catalogo, f: z.infer<typeof busqueda>) {
  let q = normal(f.q ?? "")
    .replace(/^[¿¡]|[?!.]+$/g, "")
    .trim();
  const codigoExacto =
    f.codigo ?? (q && Array.from(c.values()).some((p) => normal(p.identidad.codigo) === q) ? q : undefined);
  const continuidad = q.match(/^(?:pasame\s+)?(?:precio\s+)?(?:x|por)\s*(\d+)$/);
  const sufijo =
    !codigoExacto && !continuidad && !/\d\s+x\s+\d+$/.test(q) && q.match(/\s+(?:x|por)\s+(\d+)$/);
  const cantidad = continuidad ? Number(continuidad[1]) : sufijo ? Number(sufijo[1]) : f.cantidad;
  if (!cantidad || cantidad > 10000) throw new ApiError(400, "INVALID_QUANTITY", "Cantidad inválida.");
  const elegido = f.elegido ?? (continuidad ? f.previo : undefined);
  if (continuidad && !elegido && !codigoExacto)
    return {
      items: [],
      cantidad,
      pregunta: "¿De qué producto necesitás el precio?",
      siguienteAccion: "SELECCIONAR",
    };
  if (sufijo) q = q.replace(sufijo[0], "");
  if (continuidad || codigoExacto) q = "";
  const barato = q.match(/^(?:algo )?mas barato que (.+)$/);
  if (barato) q = barato[1];
  const lados = q.match(/(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?\b/);
  if (lados) q = q.replace(lados[0], "");
  const espesor = q.match(
    /(?:\bde\s+|^|\s)(\d+(?:[.,]\d+)?)\s*mm\b|\bde\s+(\d+(?:[.,]\d+)?)$|(?:^|\s)(\d+)$/,
  );
  const mm = espesor && !/\briv\s+\d+$/.test(q) ? numero(espesor[1] ?? espesor[2] ?? espesor[3]) : undefined;
  if (espesor && mm != null) q = q.replace(espesor[0], "");
  const palabras = tokens(q).filter(
    (t) => !["tenes", "de", "el", "la", "un", "una", "precio", "quiero", "busco"].includes(t),
  );
  const resultados: { p: Producto; puntos: number }[] = [];
  for (const p of Array.from(c.values())) {
    if (elegido && p.r.id !== elegido) continue;
    if (codigoExacto && normal(p.identidad.codigo) !== normal(codigoExacto)) continue;
    if (f.categoria && normal(p.atributos.categoria) !== normal(f.categoria)) continue;
    if (f.material && normal(p.atributos.material) !== normal(f.material)) continue;
    const m = p.medidas.mm;
    // Una mención explícita en el nombre sirve para búsqueda, nunca para calcular geometría.
    const mencionado = p.identidad.nombre.match(/\b(\d+(?:[.,]\d+)?)\s*mm\b/i);
    const espesorBuscable = m.espesor ?? (mencionado ? numero(mencionado[1]) : null);
    if ((mm != null && mm !== espesorBuscable) || (f.espesorMm != null && f.espesorMm !== m.espesor))
      continue;
    if (lados) {
      const l = milimetros(lados[1], lados[2] ?? lados[4]),
        a = milimetros(lados[3], lados[4] ?? lados[2]);
      if (
        !(m.largo === l && m.ancho === a) &&
        !(p.f?.placaRectangular && p.f.ladosIntercambiables && m.ancho === l && m.largo === a)
      )
        continue;
    }
    const nombre = tokens([p.identidad.nombre, p.identidad.nombreOriginal, p.identidad.codigo].join(" "));
    const otros = tokens([...Object.values(p.atributos), ...p.contenido.sinonimos].join(" "));
    if (palabras.includes("negro") && nombre.includes("film") && nombre.includes("negro"))
      otros.push("fenolico");
    const puntos = palabras.map((t) =>
      nombre.includes(t)
        ? 4
        : otros.includes(t)
          ? 3
          : /^[a-z]{4,}$/.test(t) && nombre.some((n) => n.startsWith(t))
            ? 1
            : 0,
    );
    if (!puntos.includes(0)) resultados.push({ p, puntos: puntos.reduce((a, b) => a + b, 0) });
  }
  resultados.sort((a, b) => b.puntos - a.puntos || a.p.r.id.localeCompare(b.p.r.id));
  let opciones = resultados.map((r) => r.p);
  let referencia: string | null = null;
  if (barato && opciones.length === 1) {
    const origen = opciones[0];
    referencia = origen.r.id;
    const base = evaluar(origen, { id: referencia, cantidad });
    opciones = Array.from(c.values())
      .filter((p) => {
        const v = evaluar(p, { id: p.r.id, cantidad });
        const familia = origen.atributos.tipo ?? origen.atributos.categoria;
        return (
          !!familia &&
          grupo(origen) === grupo(p) &&
          base.importeBase != null &&
          v.importeBase != null &&
          v.importeBase < base.importeBase
        );
      })
      .sort((a, b) => a.r.id.localeCompare(b.r.id));
  }
  const inicio = (f.pagina - 1) * f.limite;
  const items = opciones.slice(inicio, inicio + f.limite).map((p) => breve(p, cantidad));
  const ambiguo = opciones.length > 1 && !elegido;
  return {
    items,
    cantidad,
    referencia,
    total: opciones.length,
    pagina: f.pagina,
    ...(ambiguo ? { estado: "REQUIERE_REVISION", puedeCotizar: false, motivos: ["REFERENCIA_AMBIGUA"] } : {}),
    siguientePagina: inicio + items.length < opciones.length ? f.pagina + 1 : null,
    siguienteAccion: ambiguo ? "SELECCIONAR" : items.length ? "CONFIRMAR_REFERENCIA" : "ACLARAR",
    pregunta: ambiguo
      ? "¿Cuál de estas referencias querés cotizar?"
      : items.length
        ? null
        : "¿Podés precisar el código o las medidas?",
  };
}
