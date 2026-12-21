import { prepararPrecio } from "../api/precios";
import { normal } from "./comercial";
import { Config, Registro, vigente } from "./modelo";

export function auditar(
  registros: Registro[],
  config: Config,
  total: number,
  errores: string[],
  ahora = Date.now(),
) {
  const alertas: { id: string; severidad: string; campo: string; valor: unknown; accion: string }[] = [];
  const codigos = new Map<string, string[]>(),
    categorias = new Map<string, Set<string>>();
  const grupos = new Map<string, number[]>();
  const muestra = registros.map(({ id, datos }) => {
    const f = config.aprobados[id];
    const unidad = String(datos.unidadMedida ?? "")
      .toUpperCase()
      .replace("²", "2");
    const motor = prepararPrecio(
      { ...datos, unidadesDimensiones: f?.unidades ?? datos.unidadesDimensiones ?? {} },
      unidad,
    );
    const calculo = motor.calcular(1);
    const codigo = normal(String(datos.codigo ?? ""));
    const categoria = normal(String(datos.categoria ?? ""));
    const familia = normal(String(datos.nombre ?? ""))
      .split(" ")
      .slice(0, 2)
      .join(" ");
    if (codigo) codigos.set(codigo, [...(codigos.get(codigo) ?? []), id]);
    if (familia) categorias.set(familia, (categorias.get(familia) ?? new Set()).add(categoria));
    if (calculo) grupos.set(unidad, [...(grupos.get(unidad) ?? []), calculo.precioUnitario]);
    return { id, datos, motor, calculo, codigo, categoria, familia, unidad, f };
  });
  grupos.forEach((valores) => valores.sort((a, b) => a - b));
  for (const { id, datos, motor, calculo, codigo, categoria, familia, unidad, f } of muestra) {
    const marcar = (campo: string, valor: unknown, accion: string, severidad = "ADVERTENCIA") => {
      alertas.push({ id, campo, valor: valor ?? null, accion, severidad });
    };
    if ((codigos.get(codigo)?.length ?? 0) > 1)
      marcar("codigo", codigo, "Desambiguar por ID; conservar las referencias.");
    if ((categorias.get(familia)?.size ?? 0) > 1)
      marcar("categoria", categoria, "Revisar clasificación de la familia.");
    for (const campo of [
      "codigo",
      "nombre",
      "categoria",
      "subcategoria",
      "descripcion",
      "imagenes",
      "unidadMedida",
      "largo",
      "ancho",
      "espesor",
    ])
      if (!String(datos[campo] ?? "").trim()) marcar(campo, null, "Completar en origen o aprobar extensión.");
    for (const eje of ["largo", "ancho", "espesor"] as const)
      if (datos[eje] != null && !motor.medidas.mm[eje]) marcar(eje, datos[eje], "Verificar valor y unidad.");
    const valores = grupos.get(unidad) ?? [];
    const mediana = valores[Math.floor(valores.length / 2)];
    if (!calculo) marcar("formula", datos.precioVenta, "Revisar tarifa y geometría.", "CRITICA");
    else if (
      calculo.precioUnitario === 1 ||
      calculo.formula.tarifa === 1 ||
      Number(datos.precioVenta) === 1 ||
      (valores.length >= 5 &&
        (calculo.precioUnitario > mediana * 10 || calculo.precioUnitario < mediana / 10))
    )
      marcar("precioVenta", calculo.precioUnitario, "Validar precio atípico.", "CRITICA");
    if (calculo && datos.precioCalculado != null && Number(datos.precioCalculado) !== calculo.precioUnitario)
      marcar("precioCalculado", datos.precioCalculado, "Contrastar con fórmula vigente.");
    if (!vigente(f, ahora) || !vigente(f?.venta, ahora))
      marcar("vigencia", f?.venta?.hasta, "Aprobar o renovar tarifa.");
    if (!f?.venta || f.venta.iva.tipo === "DESCONOCIDO") marcar("iva", null, "Confirmar tratamiento fiscal.");
    const fecha = Date.parse(String(datos.stockActualizadoEl ?? ""));
    if (
      typeof datos.stock !== "number" ||
      !Number.isFinite(fecha) ||
      fecha > ahora ||
      !f?.venta?.stockMaxMinutos ||
      ahora - fecha >= f.venta.stockMaxMinutos * 60000
    )
      marcar("stockActualizadoEl", datos.stockActualizadoEl, "Verificar disponibilidad y antigüedad.");
  }
  const omitidos = Math.max(0, total - registros.length);
  return {
    total,
    revisados: registros.length,
    omitidos,
    parcial: !!errores.length || total !== registros.length,
    errores,
    alertas,
    borradores: registros.map(({ id, datos }) => ({
      id,
      sugerencia: {
        nombre: datos.nombre ?? null,
        descripcion: datos.descripcion ?? null,
        material: datos.tipoMaterial ?? null,
      },
      verificado: false,
    })),
  };
}

export function csv(informe: ReturnType<typeof auditar>) {
  const escapar = (valor: unknown) => {
    const s = typeof valor === "string" ? valor : JSON.stringify(valor);
    return `"${/^\s*[=+@-]/.test(s) ? "'" : ""}${s.replaceAll('"', '""')}"`;
  };
  const { total, revisados, omitidos, parcial, errores } = informe;
  const filas = informe.alertas.length
    ? informe.alertas
    : [{ id: "", severidad: "", campo: "", valor: null, accion: "" }];
  return [
    "total,revisados,omitidos,parcial,errores,id,severidad,campo,valor,accion",
    ...filas.map((a) =>
      [total, revisados, omitidos, parcial, errores, a.id, a.severidad, a.campo, a.valor, a.accion]
        .map(escapar)
        .join(","),
    ),
  ].join("\r\n");
}
