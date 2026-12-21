import { z } from "zod";
import { identificador, medidas } from "../api/schemas";

export const id = identificador.refine(
  (v) => ![".", "..", "__proto__", "constructor", "prototype"].includes(v),
);
const texto = z.string().trim().min(1).max(500);
const textos = z.array(texto).max(30);
const ids = z.array(id).max(30);
const fecha = z.string().datetime({ offset: true });
const unidad = z.enum(["mm", "cm", "m", "in"]);
const recurso = z.string().url().startsWith("https://").max(1500);
const cantidad = z
  .number()
  .min(0.001)
  .max(10000)
  .finite()
  .refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-8);
const puntos = z.number().int().min(0).max(10000);
const verificacion = { fuente: texto, verificadoEl: fecha, hasta: fecha };
export const atributos = z
  .object({
    tipo: texto,
    especie: texto,
    material: texto,
    terminacion: texto,
    marca: texto,
    modelo: texto,
    calidad: texto,
    caras: texto,
    laminas: z.number().int().positive(),
    categoria: texto,
    subcategoria: texto,
  })
  .partial()
  .strict();
export const ficha = z
  .object({
    ...verificacion,
    publicar: z.boolean(),
    nombre: texto.optional(),
    corto: texto.optional(),
    atributos: atributos.default({}),
    descripcion: texto.optional(),
    usos: textos.optional(),
    caracteristicas: textos.optional(),
    limitaciones: textos.optional(),
    sinonimos: textos.optional(),
    galeria: z.array(recurso).max(10).optional(),
    fichaTecnica: recurso.optional(),
    alternativas: ids.optional(),
    complementos: ids.optional(),
    unidades: z
      .object({ largo: unidad.optional(), ancho: unidad.optional(), espesor: unidad.optional() })
      .strict()
      .optional(),
    placaRectangular: z.boolean().optional(),
    ladosIntercambiables: z.boolean().optional(),
    venta: z
      .object({
        ...verificacion,
        publicarPrecio: z.boolean(),
        estimar: z.boolean(),
        moneda: z.literal("ARS"),
        minimo: cantidad,
        multiplo: cantidad,
        maximo: cantidad,
        descuentoPb: puntos.optional(),
        iva: z.discriminatedUnion("tipo", [
          z.object({ tipo: z.literal("INCLUIDO"), tasaPb: puntos }).strict(),
          z.object({ tipo: z.literal("ADICIONAL"), tasaPb: puntos }).strict(),
          z.object({ tipo: z.literal("NO_APLICA") }).strict(),
          z.object({ tipo: z.literal("DESCONOCIDO") }).strict(),
        ]),
        bajoPedido: z.boolean().optional(),
        plazo: texto.optional(),
        discontinuado: z.boolean().optional(),
        stockMaxMinutos: z.number().int().positive().optional(),
        umbralBajo: z.number().nonnegative().optional(),
        condiciones: texto.optional(),
      })
      .strict()
      .refine((v) => v.maximo >= v.minimo && Date.parse(v.hasta) > Date.parse(v.verificadoEl))
      .optional(),
  })
  .strict()
  .refine((f) => Date.parse(f.hasta) > Date.parse(f.verificadoEl));

export const temas = [
  "horarios",
  "sucursales",
  "direcciones",
  "cobertura",
  "envios",
  "pagos",
  "facturacion",
  "mayoristas",
  "minimos",
  "descuentos",
  "cortes",
  "plazos",
  "cambios",
  "devoluciones",
  "preguntas",
] as const;
export const configuracion = z
  .object({
    empresa: id,
    aprobados: z.record(id, ficha).default({}),
    politicas: z.record(z.enum(temas), z.object({ ...verificacion, texto }).strict()).default({}),
  })
  .strict();
export type Config = z.infer<typeof configuracion>;
export type Ficha = z.infer<typeof ficha>;
export type Registro = { id: string; datos: Record<string, unknown>; reservadas: number | null };
export type Fuente = { registros: Registro[]; config: Config };
export const vigente = (v: { verificadoEl: string; hasta: string } | undefined, ahora: number) =>
  !!v && Date.parse(v.verificadoEl) <= ahora && ahora < Date.parse(v.hasta);
export const linea = z
  .object({
    id,
    cantidad: cantidad.optional(),
    medidas: medidas.optional(),
    cubrirM2: z.number().positive().max(1000000).optional(),
    desperdicioPct: z.number().min(0).max(100).optional(),
  })
  .strict()
  .refine((l) =>
    l.cubrirM2 ? !l.medidas && l.cantidad == null : l.cantidad != null && l.desperdicioPct == null,
  );
export type Linea = z.infer<typeof linea>;
const items = z
  .array(linea)
  .min(1)
  .max(50)
  .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length);
export const simulacion = z.object({ items }).strict();
export const guardar = simulacion.extend({
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  borrador: z.boolean().default(false),
});
export const comparar = z
  .object({
    ids: ids
      .min(2)
      .max(5)
      .refine((a) => new Set(a).size === a.length),
    cantidad: cantidad.default(1),
  })
  .strict();
export const lead = z
  .object({
    nombre: texto.optional(),
    contacto: texto.optional(),
    localidad: texto.optional(),
    obra: texto.optional(),
    productos: z
      .array(z.object({ id, cantidad: cantidad.optional() }).strict())
      .max(50)
      .optional(),
    fechaRequerida: fecha.optional(),
    cotizacionId: id.optional(),
    motivo: texto,
    resumen: texto.optional(),
    oportunidadId: id.optional(),
  })
  .strict();
export const consulta = z.object({ cantidad: z.coerce.number().pipe(cantidad).default(1) }).strict();
export const busqueda = consulta.extend({
  q: texto.optional(),
  codigo: identificador.optional(),
  elegido: id.optional(),
  previo: id.optional(),
  categoria: texto.optional(),
  material: texto.optional(),
  espesorMm: z.coerce.number().positive().optional(),
  pagina: z.coerce.number().int().min(1).max(100000).default(1),
  limite: z.coerce.number().int().min(1).max(20).default(4),
});
