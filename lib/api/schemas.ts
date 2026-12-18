import { z } from "zod";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export const identificador = z.string().trim().min(1).max(256).regex(/^[^/\x00-\x1f]+$/);
export const cantidad = z.number().int().positive().max(10000);
const dimension = z.number().finite().min(0.001).max(1000000);
export const medidas = z.object({
  unidad: z.enum(["mm", "cm", "m", "in"]),
  largo: dimension,
  ancho: dimension.optional(),
  espesor: dimension.optional(),
}).strict();
export type Medidas = z.infer<typeof medidas>;

export const cotizacion = z.object({
  items: z.array(z.object({
    id: identificador.optional(),
    codigo: identificador.optional(),
    cantidad: cantidad.default(1),
    medidas: medidas.optional(),
  }).strict().refine(i => !!i.id !== !!i.codigo, "Indicá id o código, exclusivamente.")).min(1).max(50),
}).strict();

const numero = z.string().regex(/^\d+(\.\d+)?$/).transform(Number).pipe(z.number().finite());
export const consultaPrecio = z.object({
  cantidad: numero.pipe(cantidad).optional(),
}).strict();
export const filtros = z.object({
  buscar: identificador.optional(),
  categoria: identificador.optional(),
  subcategoria: identificador.optional(),
  unidadMedida: identificador.optional(),
  codigo: identificador.optional(),
  espesor: numero.optional(),
  precioMin: numero.optional(),
  precioMax: numero.optional(),
  pagina: numero.pipe(z.number().int().min(1).max(100000)).optional(),
  limite: numero.pipe(z.number().int().min(1).max(100)).optional(),
  orden: z.enum(["nombre", "-nombre", "precio", "-precio"]).optional(),
}).strict().refine(f => (f.precioMin ?? 0) <= (f.precioMax ?? Infinity), "Rango de precios inválido.");
