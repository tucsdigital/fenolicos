import React from "react";
import { normUnidad, totalM2AltoLargo } from "@/lib/producto-utils";
import { computeLineSubtotal } from "@/lib/pricing";

/**
 * Tabla de productos seleccionados compartida entre Presupuestos y Ventas (Edición).
 * Base tomada de presupuestos/[id]/page.jsx
 */
export default function EditorProductosTabla({
  productos = [],
  loading = false,
  handlers = {},
  config = {
    mostrarPrecioEfectivo: false,
    mostrarDescuento: true,
    mostrarSubtotal: true,
    tipo: "presupuesto", // "presupuesto" | "venta"
  },
  headerActions = null,
}) {
  const {
    onNombreChange,
    onAltoChange, // Para M2 / Machimbre
    onLargoChange, // Para M2 / Machimbre
    onPrecioPorPieChange, // General o M2
    onPrecioPorPieChangeMadera, // Específico para volumen (si existe)
    onAltoChangeMadera, // Para volumen
    onLargoChangeMadera, // Para volumen
    onAnchoChangeMadera, // Para volumen
    onCantidadChange,
    onIncrementarCantidad,
    onDecrementarCantidad,
    onDescuentoChange,
    onDescuentoTipoChange,
    onPrecioChange,
    onEliminar,
  } = handlers;

  const { mostrarPrecioEfectivo, mostrarDescuento, mostrarSubtotal } = config;

  return (
    <section className="bg-card/60 rounded-xl p-0 border border-default-200 shadow-lg overflow-hidden ring-1 ring-default-200/60 mt-4">
      <div className="flex items-center justify-between px-4 py-3 border-b bg-gradient-to-r from-default-50 to-default-100">
        <h3 className="text-base md:text-lg font-semibold text-default-900">
          Productos Seleccionados
        </h3>
        <div className="flex items-center gap-4">
          {headerActions}
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-default-200/60 text-default-700 border border-default-300">
            {productos.length} producto{productos.length !== 1 ? "s" : ""}
          </span>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-[15px]">
          <thead className="sticky top-0 z-10 bg-default-50/80 backdrop-blur supports-[backdrop-filter]:bg-default-50/60">
            <tr className="border-b border-default-200">
              <th className="h-12 px-4 text-left align-middle text-xs font-semibold uppercase tracking-wide text-default-600">
                Categoría
              </th>
              <th className="h-12 px-4 text-left align-middle text-xs font-semibold uppercase tracking-wide text-default-600">
                Producto
              </th>
              <th className="h-12 px-4 text-center align-middle text-xs font-semibold uppercase tracking-wide text-default-600">
                Cant.
              </th>
              <th className="h-12 px-4 text-right align-middle text-xs font-semibold uppercase tracking-wide text-default-600">
                Precio unit.
              </th>
              {mostrarDescuento && (
                <th className="h-12 px-4 text-center align-middle text-xs font-semibold uppercase tracking-wide text-default-600">
                  Desc.
                </th>
              )}
              {mostrarPrecioEfectivo && (
                <th className="h-12 px-4 text-right align-middle text-xs font-semibold uppercase tracking-wide text-default-600">
                  Precio en efectivo
                </th>
              )}
              {mostrarSubtotal && (
                <th className="h-12 px-4 text-right align-middle text-xs font-semibold uppercase tracking-wide text-default-600">
                  Subtotal
                </th>
              )}
              <th className="h-12 px-4 text-center align-middle text-xs font-semibold uppercase tracking-wide text-default-600">
                Acción
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-default-200">
            {productos.map((p) => (
              <tr
                key={p.id}
                className="border-b border-default-300 transition-colors"
              >
                <td className="p-4 align-middle text-sm text-default-600">
                  {p.categoria && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-default-100 text-default-700 border border-default-200 text-[11px] font-medium">
                      {p.categoria}
                    </span>
                  )}
                </td>
                <td className="p-4 align-top text-sm text-default-600">
                  <div className="font-semibold text-default-900">
                    {p.esEditable ? (
                      <input
                        type="text"
                        value={p.nombre}
                        onChange={(e) =>
                          onNombreChange && onNombreChange(p.id, e.target.value)
                        }
                        className="w-full px-2 py-1 border border-gray-300 uppercase rounded text-base font-bold bg-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-200"
                        disabled={loading}
                        placeholder="Nombre del producto"
                      />
                    ) : (
                      <div>
                        {p.nombre}
                        {p.categoria === "Maderas" && p.tipoMadera && (
                          <span className="font-semibold text-default-900">
                            {" "}
                            - {p.tipoMadera.toUpperCase()}
                          </span>
                        )}
                        {!!p.descripcion && (
                          <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400 font-medium normal-case">
                            {p.descripcion}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Dimensiones para cualquier producto M2 (no maderas) */}
                  {p.categoria !== "Maderas" && normUnidad(p.unidad) === "M2" && (
                    <div className="mt-2 inline-block w-fit rounded-md border border-orange-200/60 bg-orange-50/60 p-1.5 align-top">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-700 text-sm font-semibold">
                          Dimensiones
                        </span>
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 text-sm font-semibold">
                          Total {totalM2AltoLargo(p).toFixed(2)} m²
                        </span>
                      </div>
                      <div className="flex items-end gap-2">
                        <div className="flex flex-col gap-0.5">
                          <label className="text-[11px] font-semibold text-orange-700">
                            Alto
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={p.alto === "" ? "" : p.alto || ""}
                            onChange={(e) =>
                              onAltoChange && onAltoChange(p.id, e.target.value)
                            }
                            className="h-8 w-[68px] rounded-sm border border-orange-300 bg-white text-sm px-1.5 focus:border-orange-500 focus:ring-1 focus:ring-orange-200"
                            disabled={loading}
                          />
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <label className="text-[11px] font-semibold text-orange-700">
                            Largo
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={p.largo === "" ? "" : p.largo || ""}
                            onChange={(e) =>
                              onLargoChange && onLargoChange(p.id, e.target.value)
                            }
                            className="h-8 w-[68px] rounded-sm border border-orange-300 bg-white text-sm px-1.5 focus:border-orange-500 focus:ring-1 focus:ring-orange-200"
                            disabled={loading}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Dimensiones para Maderas (M2 o Volumen) */}
                  {p.categoria === "Maderas" && normUnidad(p.unidad) !== "UNIDAD" && (
                    <div className="mt-2 flex flex-wrap items-start gap-3">
                      {normUnidad(p.unidad) === "M2" ? (
                        <>
                          <div className="inline-block w-fit rounded-md border border-orange-200/60 bg-orange-50/60 p-1.5 align-top">
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-700 text-sm font-semibold">
                                Dimensiones
                              </span>
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 text-sm font-semibold">
                                Total {totalM2AltoLargo(p).toFixed(2)} m²
                              </span>
                            </div>
                            <div className="flex items-end gap-2">
                              <div className="flex flex-col gap-0.5">
                                <label className="text-[11px] font-semibold text-orange-700">
                                  Alto
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={p.alto === "" ? "" : p.alto || ""}
                                  onChange={(e) =>
                                    onAltoChange &&
                                    onAltoChange(p.id, e.target.value)
                                  }
                                  className="h-8 w-[68px] rounded-sm border border-orange-300 bg-white text-sm px-1.5 focus:border-orange-500 focus:ring-1 focus:ring-orange-200"
                                  disabled={loading}
                                />
                              </div>
                              <div className="flex flex-col gap-0.5">
                                <label className="text-[11px] font-semibold text-orange-700">
                                  Largo
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={p.largo === "" ? "" : p.largo || ""}
                                  onChange={(e) =>
                                    onLargoChange &&
                                    onLargoChange(p.id, e.target.value)
                                  }
                                  className="h-8 w-[68px] rounded-sm border border-orange-300 bg-white text-sm px-1.5 focus:border-orange-500 focus:ring-1 focus:ring-orange-200"
                                  disabled={loading}
                                />
                              </div>
                              <div className="inline-block w-fit">
                                <label className="block text-[11px] font-semibold text-orange-700 mb-0.5">
                                  $/m²
                                </label>
                                <div className="relative">
                                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-sm text-orange-700 font-medium">
                                    $
                                  </span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={
                                      p.precioPorPie === ""
                                        ? ""
                                        : p.precioPorPie || ""
                                    }
                                    onChange={(e) =>
                                      onPrecioPorPieChange &&
                                      onPrecioPorPieChange(
                                        p.id,
                                        e.target.value
                                      )
                                    }
                                    className="h-8 w-[88px] pl-5 pr-2 text-sm border border-orange-300 rounded-md bg-white focus:border-orange-500 focus:ring-1 focus:ring-orange-200 focus:outline-none"
                                    disabled={loading}
                                    placeholder="0.00"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="inline-block w-fit rounded-md border border-blue-200/60 bg-blue-50/60 p-1.5 align-top">
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-sm font-semibold">
                                Dimensiones
                              </span>
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-sm font-semibold">
                                Volumen{" "}
                                {(
                                  (p.alto || 0) *
                                  (p.ancho || 0) *
                                  (p.largo || 0)
                                ).toFixed(2)}{" "}
                                cm³
                              </span>
                            </div>
                            <div className="flex items-end gap-2">
                              <div className="flex flex-col gap-0.5">
                                <label className="text-[11px] font-semibold text-blue-700">
                                  Alto
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={p.alto === "" ? "" : p.alto || ""}
                                  onChange={(e) =>
                                    onAltoChangeMadera &&
                                    onAltoChangeMadera(p.id, e.target.value)
                                  }
                                  className="h-8 w-[68px] rounded-sm border border-blue-300 bg-white text-sm px-1.5 focus:border-blue-500 focus:ring-1 focus:ring-blue-200"
                                  disabled={loading}
                                />
                              </div>
                              <div className="flex flex-col gap-0.5">
                                <label className="text-[11px] font-semibold text-blue-700">
                                  Ancho
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={p.ancho === "" ? "" : p.ancho || ""}
                                  onChange={(e) =>
                                    onAnchoChangeMadera &&
                                    onAnchoChangeMadera(p.id, e.target.value)
                                  }
                                  className="h-8 w-[68px] rounded-sm border border-blue-300 bg-white text-sm px-1.5 focus:border-blue-500 focus:ring-1 focus:ring-blue-200"
                                  disabled={loading}
                                />
                              </div>
                              <div className="flex flex-col gap-0.5">
                                <label className="text-[11px] font-semibold text-blue-700">
                                  Largo
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={p.largo === "" ? "" : p.largo || ""}
                                  onChange={(e) =>
                                    onLargoChangeMadera &&
                                    onLargoChangeMadera(p.id, e.target.value)
                                  }
                                  className="h-8 w-[68px] rounded-sm border border-blue-300 bg-white text-sm px-1.5 focus:border-blue-500 focus:ring-1 focus:ring-blue-200"
                                  disabled={loading}
                                />
                              </div>
                              <div className="inline-block w-fit">
                                <label className="block text-[11px] font-semibold text-green-700 mb-0.5">
                                  Valor
                                </label>
                                <div className="relative">
                                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-sm text-green-600 font-medium">
                                    $
                                  </span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={
                                      p.precioPorPie === ""
                                        ? ""
                                        : p.precioPorPie || ""
                                    }
                                    onChange={(e) => {
                                      // Usar handler específico si existe, sino el genérico
                                      if (onPrecioPorPieChangeMadera) {
                                        onPrecioPorPieChangeMadera(
                                          p.id,
                                          e.target.value
                                        );
                                      } else if (onPrecioPorPieChange) {
                                        onPrecioPorPieChange(
                                          p.id,
                                          e.target.value
                                        );
                                      }
                                    }}
                                    className="h-8 w-[88px] pl-5 pr-2 text-sm border border-green-300 rounded-md bg-white focus:border-green-500 focus:ring-1 focus:ring-green-200 focus:outline-none"
                                    disabled={loading}
                                    placeholder="0.00"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </td>
                <td className="p-4 align-middle text-center text-sm font-medium text-default-900">
                  <div className="flex items-center justify-center">
                    <div className="flex items-center bg-white border border-default-300 rounded-lg overflow-hidden shadow-sm">
                      <button
                        type="button"
                        onClick={() =>
                          onDecrementarCantidad && onDecrementarCantidad(p.id)
                        }
                        disabled={loading || p.cantidad <= 1}
                        className="px-3 py-2 text-default-500 hover:text-default-900 hover:bg-default-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        <svg
                          className="w-4 h-4"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            d="M20 12H4"
                          />
                        </svg>
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={p.cantidad === "" ? "" : p.cantidad}
                        onChange={(e) =>
                          onCantidadChange &&
                          onCantidadChange(p.id, e.target.value)
                        }
                        className="w-16 text-center text-base md:text-lg font-bold border-0 bg-transparent focus:ring-0 focus:outline-none text-gray-900 tabular-nums"
                        disabled={loading}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onIncrementarCantidad && onIncrementarCantidad(p.id)
                        }
                        disabled={loading}
                        className="px-3 py-2 text-default-500 hover:text-default-900 hover:bg-default-100 transition-colors"
                      >
                        <svg
                          className="w-4 h-4"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            d="M12 4v16m8-8H4"
                          />
                        </svg>
                      </button>
                    </div>
                  </div>
                </td>
                <td className="p-4 align-middle text-sm text-default-600">
                  <div className="flex justify-end">
                    <div className="relative w-[130px]">
                      <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-default-500">
                        $
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={p.precio === "" ? "" : p.precio || 0}
                        onChange={(e) =>
                          onPrecioChange && onPrecioChange(p.id, e.target.value)
                        }
                        className="h-9 w-full rounded-md border border-default-300 bg-white pl-6 pr-2 text-right text-sm font-semibold text-default-900 shadow-sm transition-colors focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-200 tabular-nums"
                        disabled={loading}
                        placeholder="0.00"
                      />
                    </div>
                  </div>
                </td>
                {mostrarDescuento && (
                  <td className="p-4 align-middle text-center text-sm text-default-600">
                    <div className="flex items-center justify-center gap-2">
                      <select
                        value={p.descuentoTipo || "porcentaje"}
                        onChange={(e) =>
                          onDescuentoTipoChange &&
                          onDescuentoTipoChange(p.id, e.target.value)
                        }
                        className="border border-default-300 rounded-md px-2 py-1 bg-white text-xs"
                        disabled={loading}
                      >
                        <option value="porcentaje">%</option>
                        <option value="monto">$</option>
                      </select>
                      <div className="w-20 md:w-24">
                      <input
                        type="number"
                        min="0"
                        max={
                          (p.descuentoTipo || "porcentaje") === "porcentaje"
                            ? 100
                            : undefined
                        }
                        value={
                          (p.descuentoTipo || "porcentaje") === "monto"
                            ? p.descuentoMonto === ""
                              ? ""
                              : p.descuentoMonto || 0
                            : p.descuento === ""
                            ? ""
                            : p.descuento || 0
                        }
                        onChange={(e) =>
                          onDescuentoChange &&
                          onDescuentoChange(p.id, e.target.value)
                        }
                        className="w-full text-center border border-default-300 rounded-md px-2 py-1 bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-200"
                        disabled={loading}
                      />
                      </div>
                    </div>
                  </td>
                )}
                {mostrarPrecioEfectivo && (
                  <td className="p-4 align-middle text-right text-sm text-green-600 font-medium tabular-nums">
                    $
                    {Math.max(0, computeLineSubtotal(p)).toLocaleString("es-AR")}
                  </td>
                )}
                {mostrarSubtotal && (
                  <td className="p-4 align-middle text-right text-sm font-bold text-default-900 tabular-nums">
                    $
                    {Math.max(0, computeLineSubtotal(p)).toLocaleString("es-AR")}
                  </td>
                )}
                <td className="p-4 align-middle text-center">
                  <button
                    onClick={() => onEliminar && onEliminar(p.id)}
                    className="p-2 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-full transition-colors"
                    title="Eliminar producto"
                    disabled={loading}
                  >
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                      />
                    </svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
