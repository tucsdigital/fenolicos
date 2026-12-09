import React from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@iconify/react";

export default function EditorProductosSeleccion({
  titulo = "Productos",
  subtitulo = "Selecciona los productos",
  categorias = [],
  categoriaId = "",
  onCategoriaChange,
  busqueda = "",
  onBusquedaChange,
  tiposMadera = [],
  filtroTipoMadera = "",
  onFiltroTipoMaderaChange,
  subCategoriasFerreteria = [],
  filtroSubCategoria = "",
  onFiltroSubCategoriaChange,
  productosPaginados = [],
  totalProductos = 0,
  paginaActual = 1,
  totalPaginas = 1,
  isPending = false,
  seleccionadosCount = 0,
  onAgregarEjemplo,
  isAgregado,
  onAgregarProducto,
  getPrecioTexto,
}) {
  return (
    <section className="bg-card rounded-xl border border-default-200 shadow-sm overflow-hidden">
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
              <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
            </div>
            <div>
              <h3 className="text-lg font-semibold ">{titulo}</h3>
              <p className="text-sm ">{subtitulo}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {onAgregarEjemplo && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onAgregarEjemplo}
                className="text-xs px-3 py-1 bg-green-50 text-green-700 border-green-200 hover:bg-green-100"
              >
                <Icon icon="heroicons:plus-circle" className="w-3 h-3 mr-1" />
                Agregar Ejemplo
              </Button>
            )}
            <div className="text-right">
              <div className="text-2xl font-bold text-blue-600">{seleccionadosCount}</div>
              <div className="text-xs text-gray-500">productos agregados</div>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex-1">
            <div className="flex bg-card rounded-lg p-1 shadow-sm border border-gray-200">
              {categorias.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`rounded-full px-4 py-1 text-sm flex items-center gap-2 transition-all ${
                    categoriaId === cat ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-700"
                  }`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onCategoriaChange(categoriaId === cat ? "" : cat);
                  }}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="w-full">
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <svg className="h-5 w-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
              <input
                type="text"
                placeholder="Buscar productos..."
                value={busqueda}
                onChange={(e) => onBusquedaChange(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 bg-card"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {categoriaId === "Maderas" && Array.isArray(tiposMadera) && tiposMadera.length > 0 && (
              <div className="w-full">
                <div className="flex flex-wrap gap-2 bg-card rounded-lg p-2 shadow-sm border border-gray-200">
                  <button
                    type="button"
                    className={`rounded-full px-4 py-1.5 text-sm flex items-center gap-2 transition-all ${
                      filtroTipoMadera === "" ? "bg-orange-600 text-white" : "bg-gray-100 text-gray-700"
                    }`}
                    onClick={() => onFiltroTipoMaderaChange("")}
                  >
                    Todos los tipos
                  </button>
                  {tiposMadera.map((tipo) => (
                    <button
                      key={tipo}
                      type="button"
                      className={`rounded-md px-4 py-1.5 text-sm flex items-center gap-2 transition-all ${
                        filtroTipoMadera === tipo ? "bg-orange-600 text-white" : "bg-gray-100 text-gray-700"
                      }`}
                      onClick={() => onFiltroTipoMaderaChange(tipo)}
                    >
                      {tipo}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {categoriaId === "Ferretería" && Array.isArray(subCategoriasFerreteria) && subCategoriasFerreteria.length > 0 && (
              <div className="w-full">
                <div className="flex flex-wrap gap-2 bg-card rounded-lg p-2 shadow-sm border border-gray-200 overflow-x-auto">
                  <button
                    type="button"
                    className={`rounded-full px-4 py-1.5 text-sm flex items-center gap-2 transition-all whitespace-nowrap ${
                      filtroSubCategoria === "" ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-700"
                    }`}
                    onClick={() => onFiltroSubCategoriaChange("")}
                  >
                    Todas las subcategorías
                  </button>
                  {subCategoriasFerreteria.map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      className={`rounded-md px-4 py-1.5 text-sm flex items-center gap-2 transition-all whitespace-nowrap ${
                        filtroSubCategoria === sc ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-700"
                      }`}
                      onClick={() => onFiltroSubCategoriaChange(sc)}
                    >
                      {sc}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="max-h-150 overflow-y-auto">
        <div className="px-4 py-2 bg-blue-50 dark:bg-blue-900/20 border-b border-blue-200 dark:border-blue-700">
          <div className="flex items-center justify-between text-sm">
            <span className="text-blue-700 dark:text-blue-300">
              Mostrando {productosPaginados.length} de {totalProductos} productos filtrados
            </span>
            <span className="text-blue-600 dark:text-blue-400 font-medium">
              Página {paginaActual} de {totalPaginas}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 relative">
          {isPending && (
            <div className="absolute inset-0 bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm z-10 flex items-center justify-center rounded-lg">
              <div className="flex items-center gap-3 bg-white dark:bg-gray-700 px-4 py-3 rounded-lg shadow-lg border border-gray-200 dark:border-gray-600">
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Cargando productos...</span>
              </div>
            </div>
          )}

          {productosPaginados.map((prod) => {
            const agregado = isAgregado ? isAgregado(prod) : false;
            const precioTxt = getPrecioTexto ? getPrecioTexto(prod) : "-";
            return (
              <div
                key={prod.id}
                className={`group relative dark:bg-gray-800 rounded-lg border-2 transition-all duration-200 hover:shadow-md h-full flex flex-col ${
                  agregado ? "border-green-200 bg-green-50 dark:bg-green-900/20 dark:border-green-700" : "border-gray-200 dark:border-gray-600 hover:border-blue-300 dark:hover:border-blue-500"
                }`}
              >
                <div className="p-4 flex flex-col h-full">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold truncate">{prod.nombre || prod.descripcion || "Producto"}</div>
                      {prod.descripcion && <div className="text-xs text-gray-500 normal-case">{prod.descripcion}</div>}
                    </div>
                  </div>
                  <div className="mt-auto pt-3 border-t flex items-center justify-between">
                    <div className="text-sm font-semibold text-blue-600">{precioTxt}</div>
                    <Button
                      type="button"
                      size="sm"
                      variant={agregado ? "secondary" : "default"}
                      onClick={() => onAgregarProducto && onAgregarProducto(prod)}
                    >
                      {agregado ? "Actualizar" : "Agregar"}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
