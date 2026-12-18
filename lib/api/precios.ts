import { ApiError, type Medidas } from "./schemas";

export const comercializacion = { modalidadPrecio: "UNICO", listaPrecios: null, moneda: "ARS" };
export const iva = {
  estado: "PENDIENTE_VERIFICACION", aplica: null, incluido: null, alicuota: null, importe: null,
};
export const unidades = { mm: 1, cm: 10, m: 1000, in: 25.4 };
type Eje = "largo" | "ancho" | "espesor";
type Unidad = keyof typeof unidades;
type Valores = Record<Eje, number | null>;
type Documento = Record<string, unknown>;

// Las dimensiones nunca pasan por la corrección histórica de miles de los precios.
function positivo(valor: unknown): number | null {
  if (typeof valor === "string" && /^\d+(?:[.,]\d+)?$/.test(valor.trim())) {
    valor = Number(valor.trim().replace(",", "."));
  }
  return typeof valor === "number" && Number.isFinite(valor) && valor > 0 ? valor : null;
}

function unidad(valor: unknown): Unidad | null {
  return typeof valor === "string" && Object.hasOwn(unidades, valor) ? valor as Unidad : null;
}

function dimensiones(p: Documento, venta: string) {
  const original = {
    largo: positivo(p.largo), ancho: positivo(p.ancho), espesor: positivo(p.espesor ?? p.alto),
  };
  const config = p.unidadesDimensiones as Partial<Record<Eje, string>> | undefined;
  // Convención del corte de madera existente: 0.2734 × pulgadas × pulgadas × metros.
  const madera = venta === "PIE" && p.categoria === "Maderas" && !config && p.unidadDimensiones == null;
  const porEje = (eje: Eje) => madera ? (eje === "largo" ? "m" : "in") : unidad(config?.[eje] ?? p.unidadDimensiones);
  const enMm = (eje: Eje) => {
    const u = porEje(eje);
    const n = original[eje];
    return u && n ? n * unidades[u] : null;
  };
  const mm = { largo: enMm("largo"), ancho: enMm("ancho"), espesor: enMm("espesor") };
  return {
    ...original,
    unidades: { largo: porEje("largo"), ancho: porEje("ancho"), espesor: porEje("espesor") },
    mm,
    ...geometria(mm),
  };
}

function geometria({ largo, ancho, espesor }: Valores) {
  const superficieM2 = largo && ancho ? largo * ancho / 1e6 : null;
  return { superficieM2, volumenM3: superficieM2 && espesor ? superficieM2 * espesor / 1000 : null };
}

const estrategias = {
  DIRECTO: { expresion: "precio", factor: (_: Valores) => 1 },
  SUPERFICIE: {
    expresion: "largo_m * ancho_m * precio_m2",
    factor: (m: Valores) => geometria(m).superficieM2,
  },
  LINEAL: { expresion: "largo_m * precio_ml", factor: (m: Valores) => m.largo && m.largo / 1000 },
  PIE: {
    expresion: "0.2734 * espesor_in * ancho_in * largo_m * precio_pie",
    factor: ({ largo, ancho, espesor }: Valores) =>
      largo && ancho && espesor ? 0.2734 * (espesor / 25.4) * (ancho / 25.4) * (largo / 1000) : null,
  },
};

function tarifa(p: Documento, venta: string) {
  const directo = [p.precioVenta, p.valorVenta, p.precioCalculado, p.precioUnidad,
    p.precioUnidadVenta, p.precioUnidadHerraje, p.precioUnidadQuimico, p.precioUnidadHerramienta]
    .map(positivo).find(Boolean) ?? null;
  const pie = positivo(p.precioPorPie);
  // La unidad de venta define qué representa la tarifa de catálogo.
  if (venta === "M2") {
    return { tipo: "SUPERFICIE", base: positivo(p.precioPorM2) ?? pie ?? directo } as const;
  }
  if (venta === "ML") {
    return { tipo: "LINEAL", base: positivo(p.precioPorMetroLineal) ?? directo } as const;
  }
  if (venta === "PIE") return { tipo: "PIE", base: pie ?? directo } as const;
  return { tipo: "DIRECTO", base: directo ?? (venta === "UNIDAD" ? pie : null) } as const;
}

export function prepararPrecio(p: Documento, venta: string) {
  const { tipo, base } = tarifa(p, venta);
  const medidas = dimensiones(p, venta);
  const estrategia = estrategias[tipo];
  const permitePersonalizacion = p.permitePersonalizacion === true && tipo !== "DIRECTO" &&
    !!base && !!estrategia.factor(medidas.mm);

  function calcular(cantidad: number, corte?: Medidas) {
    if (corte && !permitePersonalizacion) {
      throw new ApiError(422, "CUSTOM_UNAVAILABLE", "El producto no admite cortes personalizados.");
    }
    const mm = { ...medidas.mm };
    if (corte) {
      for (const eje of ["largo", "ancho", "espesor"] as const) {
        const valor = corte[eje];
        if (valor == null) continue;
        const solicitado = valor * unidades[corte.unidad];
        const maximo = medidas.mm[eje];
        if (!maximo || solicitado > maximo + 1e-8 ||
          ((eje === "espesor" || (tipo === "LINEAL" && eje === "ancho")) && Math.abs(solicitado - maximo) > 1e-8)) {
          throw new ApiError(422, "INVALID_DIMENSIONS", "Medida fuera de rango o fija.", { eje, maximoMm: maximo });
        }
        mm[eje] = solicitado;
      }
    }
    const factor = estrategia.factor(mm);
    const centavos = base && factor ? Math.round(Number((base * factor * 100).toPrecision(15))) : 0;
    if (centavos <= 0 || !Number.isSafeInteger(centavos * cantidad)) return null;
    return {
      cantidad, medidasPersonalizadas: !!corte, medidasMm: mm, ...geometria(mm),
      formula: { tipo, expresion: estrategia.expresion, tarifa: base, factor, resultado: centavos / 100 },
      precioUnitario: centavos / 100, importe: centavos * cantidad / 100,
      redondeo: "CENTAVOS_POR_PIEZA", iva, ...comercializacion,
    };
  }
  return { medidas: { ...medidas, permitePersonalizacion }, calcular };
}
