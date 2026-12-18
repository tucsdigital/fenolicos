import type { catalogo } from "./catalogo";
import { endpoint, leerJson } from "./http";
import { ApiError, consultaPrecio, cotizacion, filtros } from "./schemas";
import { unidades } from "./precios";

export function controladores(leer: () => Promise<ReturnType<typeof catalogo>>) {
  async function categoria(id: string) {
    const resultado = (await leer()).categorias().find(c => c.id === id);
    if (!resultado) throw new ApiError(404, "CATEGORY_NOT_FOUND", "Categoría no encontrada.");
    return resultado;
  }
  return {
    productos: endpoint(async ({ query }) => {
      const opciones = filtros.parse(query);
      return (await leer()).listar(opciones);
    }, true),
    producto: endpoint(async ({ params }) => (await leer()).obtener({ id: params.id }).datos),
    codigo: endpoint(async ({ params }) => (await leer()).obtener({ codigo: params.codigo }).datos),
    medidas: endpoint(async ({ params }) => (await leer()).obtener({ id: params.id }).datos.medidas),
    precio: endpoint(async ({ params, query }) => {
      const { cantidad = 1 } = consultaPrecio.parse(query);
      return (await leer()).cotizar([{ id: params.id, cantidad }]).items[0];
    }, true),
    cotizaciones: endpoint(async ({ req }) => {
      const { items } = cotizacion.parse(await leerJson(req));
      return (await leer()).cotizar(items);
    }),
    categorias: endpoint(async () => (await leer()).categorias()),
    categoria: endpoint(({ params }) => categoria(params.id)),
    subcategorias: endpoint(async ({ params }) => (await categoria(params.id)).subcategorias),
    unidades: endpoint(async () => ({ dimensiones: Object.keys(unidades), venta: (await leer()).unidades() })),
  };
}
