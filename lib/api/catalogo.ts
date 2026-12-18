import type { z } from "zod";
import { ApiError, type cotizacion, type filtros } from "./schemas";
import { comercializacion, iva, prepararPrecio } from "./precios";

const texto = (v: unknown) => typeof v === "string" || typeof v === "number" ? String(v).trim() : "";
const normalizar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const unicos = (valores: string[]) => Array.from(new Set(valores.filter(Boolean))).sort();

// Lista explícita de campos públicos. Nunca serializar el documento de Firestore.
export function producto(id: string, p: Record<string, unknown>) {
  if (p.estadoTienda !== "Activo") return null;
  const unidadMedida = texto(p.unidadMedida).toUpperCase().replace("²", "2");
  const { medidas, calcular } = prepararPrecio(p, unidadMedida);
  const precio = calcular(1);
  const datos = {
    id, codigo: texto(p.codigo), nombre: texto(p.nombre), descripcion: texto(p.descripcion),
    categoria: texto(p.categoria), subcategoria: texto(p.subcategoria ?? p.subCategoria),
    material: texto(p.tipoMaterial ?? p.tipoMadera), medidas,
    comercializacion: { ...comercializacion, unidadMedida }, iva,
    precio: precio?.precioUnitario ?? null, formula: precio?.formula ?? null,
    imagenes: Array.isArray(p.imagenes) ? p.imagenes.filter(v => typeof v === "string" && /^https?:\/\//i.test(v)) : [],
  };
  return { datos, calcular };
}

type Producto = NonNullable<ReturnType<typeof producto>>;
export function catalogo(productos: Producto[]) {
  const lista = productos.map(p => p.datos);
  function obtener(ref: { id?: string; codigo?: string }) {
    const matches = productos.filter(({ datos }) => ref.id ? datos.id === ref.id : datos.codigo === ref.codigo);
    if (!matches.length) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Producto no encontrado.");
    if (matches.length > 1) throw new ApiError(409, "AMBIGUOUS_CODE", "Código duplicado. Usá el id.");
    return matches[0];
  }

  function listar(f: z.infer<typeof filtros>) {
    const { pagina = 1, limite = 20, orden = "nombre" } = f;
    const resultados = lista.filter(p =>
      (!f.codigo || p.codigo === f.codigo) &&
      (!f.categoria || normalizar(p.categoria) === normalizar(f.categoria)) &&
      (!f.subcategoria || normalizar(p.subcategoria) === normalizar(f.subcategoria)) &&
      (!f.unidadMedida || p.comercializacion.unidadMedida === f.unidadMedida.toUpperCase().replace("²", "2")) &&
      (!f.buscar || normalizar(`${p.codigo} ${p.nombre}`).includes(normalizar(f.buscar))) &&
      (f.espesor == null || p.medidas.espesor === f.espesor) &&
      (f.precioMin == null || (p.precio != null && p.precio >= f.precioMin)) &&
      (f.precioMax == null || (p.precio != null && p.precio <= f.precioMax))
    );
    resultados.sort((a, b) => {
      const diferencia = orden.endsWith("precio") ? (a.precio ?? 0) - (b.precio ?? 0) : a.nombre.localeCompare(b.nombre, "es");
      return (orden.startsWith("-") ? -diferencia : diferencia) || a.id.localeCompare(b.id);
    });
    return {
      items: resultados.slice((pagina - 1) * limite, pagina * limite),
      pagina, limite, total: resultados.length, paginas: Math.ceil(resultados.length / limite),
    };
  }

  function cotizar(items: z.infer<typeof cotizacion>["items"]) {
    let centavos = 0;
    let cantidadPiezas = 0;
    const lineas = items.map(item => {
      const { datos, calcular } = obtener(item);
      const precio = calcular(item.cantidad, item.medidas);
      if (!precio) throw new ApiError(422, "PRICE_UNAVAILABLE", "Falta una tarifa o medidas válidas.", { id: datos.id });
      centavos += Math.round(precio.precioUnitario * 100) * item.cantidad;
      if (!Number.isSafeInteger(centavos)) throw new ApiError(422, "TOTAL_OVERFLOW", "Importe fuera de rango.");
      cantidadPiezas += item.cantidad;
      return { id: datos.id, codigo: datos.codigo, nombre: datos.nombre, ...precio };
    });
    return { items: lineas, resumen: { cantidadPiezas, importeCotizado: centavos / 100, ...comercializacion, iva } };
  }

  function categorias() {
    return unicos(lista.map(p => p.categoria)).map(nombre => ({
      id: nombre, nombre, subcategorias: unicos(lista.filter(p => p.categoria === nombre).map(p => p.subcategoria)),
    }));
  }
  return { obtener, listar, cotizar, categorias, unidades: () => unicos(lista.map(p => p.comercializacion.unidadMedida)) };
}
