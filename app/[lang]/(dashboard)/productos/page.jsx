"use client";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Boxes,
  Plus,
  Loader2,
  CheckCircle,
  AlertCircle,
  Upload,
  FileSpreadsheet,
  Download,
} from "lucide-react";
import { db } from "@/lib/firebase";
import {
  collection,
  addDoc,
  serverTimestamp,
  onSnapshot,
  query,
  orderBy,
  doc,
  updateDoc,
  getDocs,
  writeBatch,
} from "firebase/firestore";
import { useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import DragDropImageModal from "@/components/productos/DragDropImageModal";
import ToastNotification from "@/components/ui/toast-notification";
import { getPrecioVenta, getEspesor, getTipoMaterial, getSubcategoria, getMedidas, DEFAULTS_PRODUCTO } from "@/lib/producto-utils";
import { useAuth } from "@/provider/auth.provider";
import { shouldHideProductCost } from "@/lib/access-control";
import ExportFormatDialog from "@/components/ui/export-format-dialog";
import { exportRowsToFile } from "@/lib/utils";

// Función para formatear números en formato argentino
const formatearNumeroArgentino = (numero) => {
  if (numero === null || numero === undefined || isNaN(numero)) return "0";
  return Number(numero).toLocaleString("es-AR");
};

// Función para calcular precio de corte de madera
function calcularPrecioCorteMadera({
  alto,
  ancho,
  largo,
  precioPorPie,
  factor = 0.2734,
}) {
  if (
    [alto, ancho, largo, precioPorPie].some(
      (v) => typeof v !== "number" || v <= 0
    )
  ) {
    return 0;
  }
  const precio = factor * alto * ancho * largo * precioPorPie;
  // Redondear a centenas (múltiplos de 100)
  return Math.round(precio / 100) * 100;
}

// Función para calcular precio de machimbre/deck (unidad M2)
function calcularPrecioMachimbre({ alto, largo, cantidad, precioPorPie }) {
  if (
    [alto, largo, cantidad, precioPorPie].some(
      (v) => typeof v !== "number" || v <= 0
    )
  ) {
    return 0;
  }
  const metrosCuadrados = alto * largo;
  const precio = metrosCuadrados * precioPorPie * cantidad;
  // Redondear a centenas (múltiplos de 100)
  return Math.round(precio / 100) * 100;
}

// Esquemas de validación por categoría
const baseSchema = {
  codigo: yup.string().required("El código es obligatorio"),
  nombre: yup.string().required("El nombre es obligatorio"),
  descripcion: yup.string().required("La descripción es obligatoria"),
  categoria: yup.string().required("La categoría es obligatoria"),
  subcategoria: yup.string().nullable(),
  deposito: yup
    .string()
    .oneOf(["deposito_1", "deposito_2"])
    .required("El depósito es obligatorio"),
  estado: yup
    .string()
    .oneOf(["Activo", "Inactivo", "Descontinuado"])
    .required(),
  estadoTienda: yup
    .string()
    .oneOf(["Activo", "Inactivo"])
    .required("El estado de tienda es obligatorio"),
  costo: yup
    .number()
    .transform((v, o) => (o === "" || o == null ? undefined : v))
    .when("$hideCost", {
      is: true,
      then: (s) => s.min(0).notRequired(),
      otherwise: (s) => s.positive().required("El costo es obligatorio"),
    }),
};

// Esquema unificado: espesor (reemplaza alto), tipoMaterial (reemplaza tipoMadera), precioVenta (único)
const productosNormalesSchema = yup.object().shape({
  ...baseSchema,
  largo: yup.number().nullable().transform((v) => (v === "" || v == null ? null : v)),
  ancho: yup.number().nullable().transform((v) => (v === "" || v == null ? null : v)),
  espesor: yup.number().nullable().transform((v) => (v === "" || v == null ? null : v)),
  peso: yup
    .number()
    .nullable()
    .max(100, "Peso máximo 100 kg")
    .transform((v) => (v === "" || v == null ? null : v)),
  proveedor: yup.string().nullable(),
  uso: yup.string().nullable(),
  tipoMaterial: yup.string().nullable(),
  unidadMedida: yup.string().required("Unidad de medida obligatoria"),
  precioVenta: yup.number().min(0).required("Precio de venta obligatorio"),
});

// Componente FormularioProducto mejorado
function FormularioProducto({ onClose, onSuccess, categoriasSugeridas = [] }) {
  const [categoria, setCategoria] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState(null);
  const [submitMessage, setSubmitMessage] = useState("");
  const { user } = useAuth();
  const hideCost = shouldHideProductCost(user);
  // Debug UI eliminado; se mantienen logs en consola

  // Normalizador robusto de números (acepta coma y punto)
  const toNumber = (value) => {
    if (value === null || value === undefined) return undefined;
    if (typeof value === "number") return Number.isNaN(value) ? undefined : value;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed) return undefined;
      const normalized = trimmed.replace(/,/g, ".");
      const num = Number(normalized);
      return Number.isNaN(num) ? undefined : num;
    }
    const num = Number(value);
    return Number.isNaN(num) ? undefined : num;
  };
  
  // Estados para agregar nuevos valores
  const [showAddTipoMadera, setShowAddTipoMadera] = useState(false);
  const [showAddSubcategoria, setShowAddSubcategoria] = useState(false);
  const [showAddUnidadMedida, setShowAddUnidadMedida] = useState(false);
  const [showAddProveedor, setShowAddProveedor] = useState(false);
  const [newValue, setNewValue] = useState("");
  
  // Estados para valores precargados
  const [tiposMaderaUnicos, setTiposMaderaUnicos] = useState([]);
  const [subCategoriasUnicas, setSubCategoriasUnicas] = useState([]);
  const [unidadesMedidaUnicas, setUnidadesMedidaUnicas] = useState([]);
  const [proveedoresUnicos, setProveedoresUnicos] = useState([]);
  
  const schema = productosNormalesSchema;
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
    setValue,
  } = useForm({
    resolver: yupResolver(schema, { context: { hideCost } }),
    defaultValues: { estado: "Activo", estadoTienda: "Activo", deposito: "deposito_1" },
  });

  useEffect(() => {
    if (categoria) {
      cargarDatosPrecargados();
    }
  }, [categoria]);

  useEffect(() => {
    if (!categoria) return;
    setValue("unidadMedida", "");
  }, [categoria, setValue]);

  const cargarDatosPrecargados = async () => {
    try {
      const productosSnap = await getDocs(collection(db, "productos"));
      const productos = productosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      
      const productosCategoria = productos.filter(p => p.categoria === categoria);
      const tiposMaterial = [...new Set(productosCategoria.map((p) => getTipoMaterial(p)).filter(Boolean))].sort();
      const subCategorias = [...new Set(productosCategoria.map((p) => getSubcategoria(p)).filter(Boolean))].sort();
      const unidadesMedida = [...new Set(productosCategoria.map((p) => p.unidadMedida).filter(Boolean))].sort();
      const proveedores = [...new Set(productosCategoria.map((p) => p.proveedor).filter(Boolean))].sort();
      setTiposMaderaUnicos(tiposMaterial);
      setSubCategoriasUnicas(subCategorias);
      setUnidadesMedidaUnicas(unidadesMedida);
      setProveedoresUnicos(proveedores);
    } catch (error) {
      console.error("Error al cargar datos precargados:", error);
    }
  };

  const handleAddNewValue = async (tipo, valor) => {
    if (!valor.trim()) return;
    
    try {
      switch (tipo) {
        case "tipoMaterial":
        case "tipoMadera":
          setTiposMaderaUnicos((prev) => (prev.includes(valor.trim()) ? prev : [...prev, valor.trim()].sort()));
          setValue("tipoMaterial", valor.trim());
          break;
        case 'subcategoria':
          setSubCategoriasUnicas(prev => [...prev, valor.trim()]);
          setValue('subcategoria', valor.trim());
          break;
        case 'unidadMedida':
          setUnidadesMedidaUnicas(prev => [...prev, valor.trim()]);
          setValue('unidadMedida', valor.trim());
          break;
        case 'proveedor':
          setProveedoresUnicos(prev => [...prev, valor.trim()]);
          setValue('proveedor', valor.trim());
          break;
      }
      
      setShowAddTipoMadera(false);
      setShowAddSubcategoria(false);
      setShowAddUnidadMedida(false);
      setShowAddProveedor(false);
      setNewValue("");
    } catch (error) {
      console.error("Error al agregar nuevo valor:", error);
    }
  };

  const onSubmit = async (data) => {
    setIsSubmitting(true);
    setSubmitStatus(null);
    setSubmitMessage("");
    try {
      // Normalizar datos antes de guardar
      const payload = { ...data };
      if (payload.subCategoria) delete payload.subCategoria;
      payload.costo = toNumber(payload.costo) ?? 0;
      payload.largo = payload.largo !== undefined && payload.largo !== "" ? toNumber(payload.largo) : null;
      payload.ancho = payload.ancho !== undefined && payload.ancho !== "" ? toNumber(payload.ancho) : null;
      payload.espesor = payload.espesor !== undefined && payload.espesor !== "" ? toNumber(payload.espesor) : null;
      payload.peso = payload.peso !== undefined && payload.peso !== "" ? toNumber(payload.peso) : null;
      payload.precioVenta = toNumber(payload.precioVenta) ?? 0;
      if (payload.stock !== undefined) payload.stock = toNumber(payload.stock) ?? 0;
      delete payload.alto;
      delete payload.tipoMadera;
      delete payload.precioPorPie;
      delete payload.valorVenta;
      delete payload.valorCompra;
      delete payload.ubicacion;
      delete payload.precioCalculado;
      Object.assign(payload, DEFAULTS_PRODUCTO);

      // Eliminar claves con undefined para evitar errores de Firestore
      Object.keys(payload).forEach((k) => {
        if (payload[k] === undefined) {
          delete payload[k];
        }
      });

      const expectedFields = ["codigo", "nombre", "descripcion", "categoria", "estado", "estadoTienda", "costo", "unidadMedida", "precioVenta"];
      const missing = expectedFields.filter((field) => {
        const value = payload[field];
        if (value === 0) return false;
        return value === undefined || value === null || value === "" || Number.isNaN(value);
      });
      const typeMap = Object.fromEntries(
        Object.entries(payload).map(([k, v]) => [k, Array.isArray(v) ? "array" : typeof v])
      );
      try {
        console.groupCollapsed("FormularioProducto › onSubmit");
        console.info("Raw data (RHF):", data);
        console.info("Payload normalizado:", payload);
        console.info("Campos esperados:", expectedFields);
        console.warn("Faltantes:", missing);
        console.info("Tipos:", typeMap);
      } finally {
        console.groupEnd();
      }

      await addDoc(collection(db, "productos"), {
        ...payload,
        fechaCreacion: new Date().toISOString(),
        fechaActualizacion: new Date().toISOString(),
      });
      setSubmitStatus("success");
      setSubmitMessage("Producto guardado exitosamente");
      reset();
      setCategoria("");
      setTimeout(() => {
        onSuccess && onSuccess();
        onClose();
      }, 1200);
    } catch (e) {
      setSubmitStatus("error");
      setSubmitMessage("Error al guardar: " + e.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const onSubmitError = (errors) => {
    const fieldNames = Object.keys(errors || {});
    const messages = fieldNames.map((k) => errors[k]?.message || k);
    // Solo logs en consola, sin UI
    setSubmitStatus("error");
    setSubmitMessage(
      messages.length
        ? `Validación fallida: ${messages.join("; ")}`
        : "Validación fallida. Revisa los campos obligatorios."
    );
    try {
      // eslint-disable-next-line no-console
      console.groupCollapsed("FormularioProducto › validation errors");
      // eslint-disable-next-line no-console
      console.warn("Campos con error:", fieldNames);
      // eslint-disable-next-line no-console
      console.warn("Detalle de errores:", errors);
    } finally {
      // eslint-disable-next-line no-console
      console.groupEnd();
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit, onSubmitError)} className="space-y-6">
      {/* Feedback de guardado con animación */}
      {submitStatus && (
        <div
          className={`mb-6 p-4 rounded-xl flex items-center gap-3 text-sm shadow-lg transform transition-all duration-300 ${
            submitStatus === "success"
              ? "bg-gradient-to-r from-green-50 to-emerald-50 text-green-800 border border-green-200"
              : "bg-gradient-to-r from-red-50 to-pink-50 text-red-800 border border-red-200"
          }`}
        >
          <div className={`p-2 rounded-full ${submitStatus === "success" ? "bg-green-100" : "bg-red-100"}`}>
            {submitStatus === "success" ? (
              <CheckCircle className="w-5 h-5 text-green-600" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600" />
            )}
          </div>
          <div>
            <div className="font-semibold">
              {submitStatus === "success" ? "¡Éxito!" : "Error"}
            </div>
            <div className="text-sm opacity-90">{submitMessage}</div>
          </div>
        </div>
      )}

      {/* Debug UI removido: usar consola para inspección */}

      {/* Selector de categoría con diseño moderno */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
          <label className="text-lg font-semibold text-gray-800">Categoría del Producto</label>
        </div>
        <div className="relative">
          <Input
            {...register("categoria")}
            value={categoria}
            onChange={(e) => {
              const v = e.target.value;
              setCategoria(v);
              setValue("categoria", v);
            }}
            list="categorias-sugeridas"
            placeholder="Escribí o elegí una categoría..."
            className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-100 transition-all duration-200 bg-white shadow-sm hover:border-gray-300 disabled:bg-gray-50 disabled:cursor-not-allowed"
            disabled={isSubmitting}
          />
          <datalist id="categorias-sugeridas">
            {(categoriasSugeridas || []).map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        {errors.categoria && (
          <div className="flex items-center gap-2 text-red-600 text-sm">
            <AlertCircle className="w-4 h-4" />
            {errors.categoria.message}
          </div>
        )}
      </div>

      {/* Solo mostrar el resto del formulario si hay categoría seleccionada */}
      {categoria && (
        <div className="space-y-8">
          {/* Sección: Datos generales */}
          <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-2xl p-6 border border-blue-100">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 bg-blue-500 rounded-lg">
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div>
                <h3 className="text-xl font-bold text-gray-800">Datos Generales</h3>
                <p className="text-sm text-gray-600">Información básica del producto</p>
              </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                  <span className="text-red-500">*</span>
                  Código del Producto
                </label>
                <Input
                  {...register("codigo")}
                  placeholder="Ej: MAD-001"
                  disabled={isSubmitting}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-100 transition-all duration-200 bg-white shadow-sm hover:border-gray-300 disabled:bg-gray-50"
                />
                {errors.codigo && (
                  <div className="flex items-center gap-2 text-red-600 text-sm">
                    <AlertCircle className="w-4 h-4" />
                    {errors.codigo.message}
                  </div>
                )}
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                  <span className="text-red-500">*</span>
                  Nombre del Producto
                </label>
                <Input
                  {...register("nombre")}
                  placeholder="Ej: Tabla de Pino"
                  disabled={isSubmitting}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-100 transition-all duration-200 bg-white shadow-sm hover:border-gray-300 disabled:bg-gray-50"
                />
                {errors.nombre && (
                  <div className="flex items-center gap-2 text-red-600 text-sm">
                    <AlertCircle className="w-4 h-4" />
                    {errors.nombre.message}
                  </div>
                )}
              </div>
              
              <div className="md:col-span-2 space-y-2">
                <label className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                  <span className="text-red-500">*</span>
                  Descripción
                </label>
                <textarea
                  {...register("descripcion")}
                  placeholder="Describe las características del producto..."
                  disabled={isSubmitting}
                  rows={3}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-100 transition-all duration-200 bg-white shadow-sm hover:border-gray-300 disabled:bg-gray-50 resize-none"
                />
                {errors.descripcion && (
                  <div className="flex items-center gap-2 text-red-600 text-sm">
                    <AlertCircle className="w-4 h-4" />
                    {errors.descripcion.message}
                  </div>
                )}
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                  <span className="text-red-500">*</span>
                  Subcategoría
                </label>
                <div className="flex gap-2">
                  <select
                    {...register("subcategoria")}
                    className="flex-1 px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-100 transition-all duration-200 bg-white shadow-sm hover:border-gray-300 disabled:bg-gray-50"
                    disabled={isSubmitting}
                  >
                    <option value="">Seleccionar subcategoría</option>
                    {subCategoriasUnicas.map((subCategoria) => (
                      <option key={subCategoria} value={subCategoria}>
                        {subCategoria}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowAddSubcategoria(true)}
                    className="px-4 py-3 border-2 border-gray-200 rounded-xl hover:border-blue-500 hover:bg-blue-50 transition-all duration-200"
                    disabled={isSubmitting}
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
                {showAddSubcategoria && (
                  <div className="flex gap-2 mt-3 p-3 bg-gray-50 rounded-xl border border-gray-200">
                    <Input
                      value={newValue}
                      onChange={(e) => setNewValue(e.target.value)}
                      placeholder="Nueva subcategoría"
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleAddNewValue('subcategoria', newValue)}
                      disabled={isSubmitting}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                      Agregar
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setShowAddSubcategoria(false);
                        setNewValue("");
                      }}
                      disabled={isSubmitting}
                      className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                    >
                      Cancelar
                    </Button>
                  </div>
                )}
                {errors.subcategoria && (
                  <div className="flex items-center gap-2 text-red-600 text-sm">
                    <AlertCircle className="w-4 h-4" />
                    {errors.subcategoria.message}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                  <span className="text-red-500">*</span>
                  Depósito
                </label>
                <select
                  {...register("deposito")}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-100 transition-all duration-200 bg-white shadow-sm hover:border-gray-300 disabled:bg-gray-50"
                  disabled={isSubmitting}
                >
                  <option value="deposito_1">Depósito 1</option>
                  <option value="deposito_2">Depósito 2</option>
                </select>
                {errors.deposito && (
                  <div className="flex items-center gap-2 text-red-600 text-sm">
                    <AlertCircle className="w-4 h-4" />
                    {errors.deposito.message}
                  </div>
                )}
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                  <span className="text-red-500">*</span>
                  Estado
                </label>
                <select
                  {...register("estado")}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-100 transition-all duration-200 bg-white shadow-sm hover:border-gray-300 disabled:bg-gray-50"
                  disabled={isSubmitting}
                >
                  <option value="Activo">Activo</option>
                  <option value="Inactivo">Inactivo</option>
                  <option value="Descontinuado">Descontinuado</option>
                </select>
                {errors.estado && (
                  <div className="flex items-center gap-2 text-red-600 text-sm">
                    <AlertCircle className="w-4 h-4" />
                    {errors.estado.message}
                  </div>
                )}
              </div>
            
            <div className="space-y-2">
              <label className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                <span className="text-red-500">*</span>
                Tienda
              </label>
              <select
                {...register("estadoTienda")}
                className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-100 transition-all duration-200 bg-white shadow-sm hover:border-gray-300 disabled:bg-gray-50"
                disabled={isSubmitting}
              >
                <option value="Activo">Activo</option>
                <option value="Inactivo">Inactivo</option>
              </select>
              {errors.estadoTienda && (
                <div className="flex items-center gap-2 text-red-600 text-sm">
                  <AlertCircle className="w-4 h-4" />
                  {errors.estadoTienda.message}
                </div>
              )}
            </div>
              
              {!hideCost && (
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                    <span className="text-red-500">*</span>
                    Costo Unitario
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">$</span>
                    <Input
                      {...register("costo")}
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      disabled={isSubmitting}
                      className="w-full pl-8 pr-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-100 transition-all duration-200 bg-white shadow-sm hover:border-gray-300 disabled:bg-gray-50"
                    />
                  </div>
                  {errors.costo && (
                    <div className="flex items-center gap-2 text-red-600 text-sm">
                      <AlertCircle className="w-4 h-4" />
                      {errors.costo.message}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Sección estándar: espesor, tipoMaterial, precioVenta */}
          {categoria && (
            <div className="bg-gradient-to-br from-amber-50 to-orange-50 rounded-2xl p-6 border border-amber-100">
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 bg-amber-500 rounded-lg">
                  <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-xl font-bold text-gray-800">Especificaciones del producto</h3>
                  <p className="text-sm text-gray-600">Dimensiones, material y precio de venta</p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-700">Tipo de material</label>
                  <div className="flex gap-2">
                    <select
                      {...register("tipoMaterial")}
                      className="flex-1 px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-amber-500 focus:ring-4 focus:ring-amber-100 bg-white"
                      disabled={isSubmitting}
                    >
                      <option value="">Seleccionar (opcional)</option>
                      {tiposMaderaUnicos.map((tipo) => (
                        <option key={tipo} value={tipo}>{tipo}</option>
                      ))}
                    </select>
                    <Button type="button" variant="outline" size="sm" onClick={() => setShowAddTipoMadera(true)} disabled={isSubmitting}>
                      <Plus className="w-4 h-4" />
                    </Button>
                  </div>
                  {showAddTipoMadera && (
                    <div className="flex gap-2 mt-3 p-3 bg-amber-50 rounded-xl border border-amber-200">
                      <Input value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="Nuevo tipo de material" className="flex-1" />
                      <Button type="button" size="sm" onClick={() => handleAddNewValue("tipoMaterial", newValue)} disabled={isSubmitting}>Agregar</Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => { setShowAddTipoMadera(false); setNewValue(""); }} disabled={isSubmitting}>Cancelar</Button>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-700">Uso</label>
                  <Input {...register("uso")} placeholder="Ej: Exterior, Interior" disabled={isSubmitting} className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white" />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-700">Largo (opcional)</label>
                  <Input {...register("largo")} type="number" step="0.01" placeholder="mm" disabled={isSubmitting} className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white" />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-700">Ancho (opcional)</label>
                  <Input {...register("ancho")} type="number" step="0.01" placeholder="mm" disabled={isSubmitting} className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white" />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-700">Espesor (opcional)</label>
                  <Input {...register("espesor")} type="number" step="0.01" placeholder="mm" disabled={isSubmitting} className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white" />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-700">Peso (kg) (opcional, máx. 100)</label>
                  <Input {...register("peso")} type="number" min="0" max="100" step="0.1" placeholder="0.0" disabled={isSubmitting} className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white" />
                  {errors.peso && <div className="text-red-600 text-sm flex items-center gap-1"><AlertCircle className="w-4 h-4" />{errors.peso.message}</div>}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-700 flex items-center gap-2"><span className="text-red-500">*</span>Unidad de medida</label>
                  <div className="flex gap-2">
                    <select {...register("unidadMedida")} className="flex-1 px-4 py-3 border-2 border-gray-200 rounded-xl bg-white" disabled={isSubmitting}>
                      <option value="">Seleccionar</option>
                      {unidadesMedidaUnicas.map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                    <Button type="button" variant="outline" size="sm" onClick={() => setShowAddUnidadMedida(true)} disabled={isSubmitting}><Plus className="w-4 h-4" /></Button>
                  </div>
                  {showAddUnidadMedida && (
                    <div className="flex gap-2 mt-3 p-3 bg-gray-50 rounded-xl">
                      <Input value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="Nueva unidad" className="flex-1" />
                      <Button type="button" size="sm" onClick={() => handleAddNewValue("unidadMedida", newValue)} disabled={isSubmitting}>Agregar</Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => { setShowAddUnidadMedida(false); setNewValue(""); }} disabled={isSubmitting}>Cancelar</Button>
                    </div>
                  )}
                  {errors.unidadMedida && <div className="text-red-600 text-sm flex items-center gap-1"><AlertCircle className="w-4 h-4" />{errors.unidadMedida.message}</div>}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-700">Proveedor</label>
                  <div className="flex gap-2">
                    <select {...register("proveedor")} className="flex-1 px-4 py-3 border-2 border-gray-200 rounded-xl bg-white" disabled={isSubmitting}>
                      <option value="">Seleccionar (opcional)</option>
                      {proveedoresUnicos.map((prov) => <option key={prov} value={prov}>{prov}</option>)}
                    </select>
                    <Button type="button" variant="outline" size="sm" onClick={() => setShowAddProveedor(true)} disabled={isSubmitting}><Plus className="w-4 h-4" /></Button>
                  </div>
                  {showAddProveedor && (
                    <div className="flex gap-2 mt-3 p-3 bg-gray-50 rounded-xl">
                      <Input value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="Nuevo proveedor" className="flex-1" />
                      <Button type="button" size="sm" onClick={() => handleAddNewValue("proveedor", newValue)} disabled={isSubmitting}>Agregar</Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => { setShowAddProveedor(false); setNewValue(""); }} disabled={isSubmitting}>Cancelar</Button>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-700 flex items-center gap-2"><span className="text-red-500">*</span>Precio de venta</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                    <Input {...register("precioVenta")} type="number" step="0.01" placeholder="0.00" disabled={isSubmitting} className="w-full pl-8 pr-4 py-3 border-2 border-gray-200 rounded-xl bg-white" />
                  </div>
                  {errors.precioVenta && <div className="text-red-600 text-sm flex items-center gap-1"><AlertCircle className="w-4 h-4" />{errors.precioVenta.message}</div>}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-gray-700">Stock inicial (opcional)</label>
                  <Input {...register("stock")} type="number" step="1" placeholder="0" disabled={isSubmitting} className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white" />
                </div>
              </div>
            </div>
          )}

          {/* Footer con botones modernos */}
          <div className="flex justify-end gap-4 pt-6 border-t border-gray-200">
            <Button
              variant="outline"
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-6 py-3 border-2 border-gray-300 rounded-xl hover:border-gray-400 hover:bg-gray-50 transition-all duration-200"
            >
              Cancelar
            </Button>
            <Button 
              variant="default" 
              type="submit" 
              disabled={isSubmitting}
              className="px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl shadow-lg hover:shadow-xl transition-all duration-200"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Guardando...
                </>
              ) : (
                "Guardar Producto"
              )}
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}

const ProductosPage = () => {
  const params = useParams();
  const lang = params?.lang ? String(params.lang) : "";
  const productosBasePath = lang ? `/${lang}/productos` : "/productos";
  const { user } = useAuth();
  const hideCost = shouldHideProductCost(user);
  const [open, setOpen] = useState(false);
  const [openBulk, setOpenBulk] = useState(false);
  const [openBulkFerreteria, setOpenBulkFerreteria] = useState(false);
  const [openBulkObras, setOpenBulkObras] = useState(false);
  const [filtro, setFiltro] = useState("");
  const [cat, setCat] = useState("");
  const [filtroTipoMadera, setFiltroTipoMadera] = useState("");
  const [filtroSubCategoria, setFiltroSubCategoria] = useState("");
  const [filtroTienda, setFiltroTienda] = useState("");
  const [filtroStock, setFiltroStock] = useState(""); // "" = todos, "conStock" = con stock, "sinStock" = sin stock
  const [filtroImagenes, setFiltroImagenes] = useState(""); // "" = todos, "conImagenes" = con imágenes, "sinImagenes" = sin imágenes

  const [reload, setReload] = useState(false);
  const [productos, setProductos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Estados para datos precargados de Firebase
  const [proveedores, setProveedores] = useState([]);
  const [subcategorias, setSubcategorias] = useState([]);
  const [tiposMadera, setTiposMadera] = useState([]);
  const [unidadesMedida, setUnidadesMedida] = useState([]);

  // Estados para agregar nuevos valores
  const [showAddProveedor, setShowAddProveedor] = useState(false);
  const [showAddSubcategoria, setShowAddSubcategoria] = useState(false);
  const [showAddTipoMadera, setShowAddTipoMadera] = useState(false);
  const [showAddUnidadMedida, setShowAddUnidadMedida] = useState(false);
  const [newValue, setNewValue] = useState("");

  // Estados para carga masiva
  const [bulkStatus, setBulkStatus] = useState(null);
  const [bulkMessage, setBulkMessage] = useState("");
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ current: 0, total: 0 });
  const [bulkFile, setBulkFile] = useState(null);

  // Estados para carga masiva Ferretería
  const [bulkStatusFerreteria, setBulkStatusFerreteria] = useState(null);
  const [bulkMessageFerreteria, setBulkMessageFerreteria] = useState("");
  const [bulkLoadingFerreteria, setBulkLoadingFerreteria] = useState(false);
  const [bulkProgressFerreteria, setBulkProgressFerreteria] = useState({
    current: 0,
    total: 0,
  });
  const [bulkFileFerreteria, setBulkFileFerreteria] = useState(null);

  // Estados para carga masiva Obras
  const [bulkStatusObras, setBulkStatusObras] = useState(null);
  const [bulkMessageObras, setBulkMessageObras] = useState("");
  const [bulkLoadingObras, setBulkLoadingObras] = useState(false);
  const [bulkProgressObras, setBulkProgressObras] = useState({
    current: 0,
    total: 0,
  });
  const [bulkFileObras, setBulkFileObras] = useState(null);

  // Estados para selección múltiple
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [selectAll, setSelectAll] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState("");

  // Estados para dropdowns
  const [importDropdownOpen, setImportDropdownOpen] = useState(false);
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const [exportDialog, setExportDialog] = useState({ open: false, scope: null });
  const [exportingFormat, setExportingFormat] = useState(null);

  const getProductKey = useCallback((p) => `${p.__collection || "productos"}:${p.id}`, []);
  const parseProductKey = useCallback((key) => {
    const raw = String(key || "");
    const idx = raw.indexOf(":");
    if (idx === -1) return { collection: "productos", id: raw };
    return { collection: raw.slice(0, idx), id: raw.slice(idx + 1) };
  }, []);

  // Estados para edición masiva
  const [bulkEditModalOpen, setBulkEditModalOpen] = useState(false);
  const [bulkEditForm, setBulkEditForm] = useState({
    estado: "",
    estadoTienda: "",
    unidadMedida: "",
  });
  const [bulkEditLoading, setBulkEditLoading] = useState(false);
  const [bulkEditMessage, setBulkEditMessage] = useState("");

  // Estados para paginación optimizada
  const [paginaActual, setPaginaActual] = useState(1);
  const [productosPorPagina, setProductosPorPagina] = useState(20);
  const [isLoadingPagination, setIsLoadingPagination] = useState(false);

  // Estados para Drag & Drop de imágenes
  const [dragOverProductId, setDragOverProductId] = useState(null);
  const [dragDropModalOpen, setDragDropModalOpen] = useState(false);
  const [draggedImage, setDraggedImage] = useState(null);
  const [targetProduct, setTargetProduct] = useState(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState("info");
  const [showDragDropBanner, setShowDragDropBanner] = useState(true);

  // Función para cargar datos precargados de Firebase
  const cargarDatosPrecargados = () => {
    // Extraer proveedores únicos
    const proveedoresUnicos = [...new Set(
      productos
        .filter(p => p.proveedor)
        .map(p => p.proveedor)
    )].sort();
    setProveedores(proveedoresUnicos);

    // Extraer subcategorías únicas
    const subcategoriasUnicas = [...new Set(
      productos
        .map((p) => getSubcategoria(p))
        .filter(Boolean)
    )].sort();
    setSubcategorias(subcategoriasUnicas);

    // Extraer tipos de material únicos (tipoMaterial o tipoMadera)
    const tiposMaterialUnicos = [...new Set(
      productos.map((p) => getTipoMaterial(p)).filter(Boolean)
    )].sort();
    setTiposMadera(tiposMaterialUnicos);

    // Extraer unidades de medida únicas
    const unidadesMedidaUnicas = [...new Set(
      productos
        .filter(p => p.unidadMedida)
        .map(p => p.unidadMedida)
    )].sort();
    setUnidadesMedida(unidadesMedidaUnicas);
  };

  // Funciones para agregar nuevos valores
  const handleAddNewValue = (tipo, valor) => {
    if (!valor.trim()) return;
    
    switch (tipo) {
      case 'proveedor':
        if (!proveedores.includes(valor)) {
          setProveedores(prev => [...prev, valor].sort());
        }
        setShowAddProveedor(false);
        break;
      case 'subcategoria':
        if (!subcategorias.includes(valor)) {
          setSubcategorias(prev => [...prev, valor].sort());
        }
        setShowAddSubcategoria(false);
        break;
      case "tipoMaterial":
      case "tipoMadera":
        if (!tiposMadera.includes(valor)) {
          setTiposMadera((prev) => [...prev, valor].sort());
        }
        setShowAddTipoMadera(false);
        break;
      case 'unidadMedida':
        if (!unidadesMedida.includes(valor)) {
          setUnidadesMedida(prev => [...prev, valor].sort());
        }
        setBulkEditForm(prev => ({ ...prev, unidadMedida: valor }));
        setShowAddUnidadMedida(false);
        break;
    }
    setNewValue("");
  };



  useEffect(() => {
    setLoading(true);
    setError(null);
    
    const productosQuery = query(collection(db, "productos"), orderBy("nombre"));
    const productosObrasQuery = query(collection(db, "productos_obras"), orderBy("nombre"));

    let productosNormales = [];
    let productosObras = [];
    let hasProductos = false;
    let hasObras = false;

    const maybeFinishLoading = () => {
      if (hasProductos && hasObras) setLoading(false);
    };

    const unsubProductos = onSnapshot(
      productosQuery,
      (snapshot) => {
        productosNormales = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
          __collection: "productos",
        }));
        hasProductos = true;
        setProductos([...productosNormales, ...productosObras]);
        maybeFinishLoading();
      },
      (err) => {
        setError("Error al cargar productos: " + err.message);
        setLoading(false);
      }
    );

    const unsubObras = onSnapshot(
      productosObrasQuery,
      (snapshot) => {
        productosObras = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
          __collection: "productos_obras",
        }));
        hasObras = true;
        setProductos([...productosNormales, ...productosObras]);
        maybeFinishLoading();
      },
      (err) => {
        console.error("Error al cargar productos de obras:", err);
        hasObras = true;
        productosObras = [];
        setProductos([...productosNormales]);
        maybeFinishLoading();
      }
    );

    return () => {
      unsubProductos();
      unsubObras();
    };
  }, [reload]);

  useEffect(() => {
    cargarDatosPrecargados();
  }, [productos]);


  // Productos filtrados optimizados con useMemo
  const productosFiltrados = useMemo(() => {
    return productos.filter((p) => {
      // Función para normalizar texto (eliminar espacios y convertir a minúsculas)
      const normalizarTexto = (texto) => {
        if (!texto) return "";
        return texto.toLowerCase().replace(/\s+/g, '');
      };

      // Normalizar el término de búsqueda
      const filtroNormalizado = normalizarTexto(filtro || "");
      
      // Normalizar el nombre del producto
      const nombreNormalizado = normalizarTexto(p.nombre || "");
      
      // Normalizar el código del producto
      const codigoNormalizado = normalizarTexto(p.codigo || "");

      const cumpleCategoria = cat ? p.categoria === cat : true;
      // Filtro por búsqueda de texto con lógica mejorada
      let cumpleFiltro = !filtro;
      
      if (filtro) {
        // Si la búsqueda termina con punto, usar búsqueda dinámica (starts with)
        if (filtroNormalizado.endsWith('.')) {
          const busquedaSinPunto = filtroNormalizado.slice(0, -1);
          cumpleFiltro = 
            nombreNormalizado.startsWith(busquedaSinPunto) ||
            codigoNormalizado.startsWith(busquedaSinPunto);
        } else {
          // Búsqueda normal: incluye el texto en cualquier parte
          cumpleFiltro = 
            nombreNormalizado.includes(filtroNormalizado) ||
            codigoNormalizado.includes(filtroNormalizado);
        }
      }

      // Filtro por tipo de material (tipoMaterial o tipoMadera)
      const tipoMaterialProd = getTipoMaterial(p);
      const cumpleTipoMadera =
        filtroTipoMadera === "" || tipoMaterialProd === filtroTipoMadera;

      // Filtro por subcategoría (lectura unificada)
      const subCat = getSubcategoria(p);
      const cumpleSubCategoria =
        filtroSubCategoria === "" || subCat === filtroSubCategoria;

      // Filtro por estado de tienda
      // Si no tiene estadoTienda, se considera "Inactivo" por defecto
      const estadoTiendaProducto = p.estadoTienda || "Inactivo";
      const cumpleTienda =
        filtroTienda === "" ||
        estadoTiendaProducto === filtroTienda;

      // Filtro por stock
      const stockProducto = Number(p.stock) || 0;
      const cumpleStock =
        filtroStock === "" ||
        (filtroStock === "conStock" && stockProducto > 0) ||
        (filtroStock === "sinStock" && stockProducto <= 0);

      // Filtro por imágenes
      const tieneImagenes = p.imagenes && Array.isArray(p.imagenes) && p.imagenes.length > 0;
      const cumpleImagenes =
        filtroImagenes === "" ||
        (filtroImagenes === "conImagenes" && tieneImagenes) ||
        (filtroImagenes === "sinImagenes" && !tieneImagenes);

      return cumpleCategoria && cumpleFiltro && cumpleTipoMadera && cumpleSubCategoria && cumpleTienda && cumpleStock && cumpleImagenes;
    }).sort((a, b) => {
      // Ordenar por stock: primero los que tienen stock, luego los que no
      const stockA = Number(a.stock) || 0;
      const stockB = Number(b.stock) || 0;
      
      if (stockA > 0 && stockB === 0) return -1; // a tiene stock, b no
      if (stockA === 0 && stockB > 0) return 1;  // b tiene stock, a no
      
      // Si ambos tienen stock o ambos no tienen stock, mantener orden original
      return 0;
    });
  }, [productos, cat, filtro, filtroTipoMadera, filtroSubCategoria, filtroTienda, filtroStock, filtroImagenes]);

  // Productos paginados optimizados
  const productosPaginados = useMemo(() => {
    const inicio = (paginaActual - 1) * productosPorPagina;
    const fin = inicio + productosPorPagina;
    return productosFiltrados.slice(inicio, fin);
  }, [productosFiltrados, paginaActual, productosPorPagina]);

  // Cálculo de totales optimizados
  const totalProductos = productosFiltrados.length;
  const totalPaginas = Math.ceil(totalProductos / productosPorPagina);

  // Función para cambiar página con feedback visual
  const cambiarPagina = useCallback((nuevaPagina) => {
    if (nuevaPagina < 1 || nuevaPagina > totalPaginas) return;
    
    setIsLoadingPagination(true);
    setPaginaActual(nuevaPagina);
    
    // Simular un pequeño delay para mostrar el feedback visual
    setTimeout(() => {
      setIsLoadingPagination(false);
    }, 300);
  }, [totalPaginas]);

  // Resetear página cuando cambian los filtros
  useEffect(() => {
    setPaginaActual(1);
  }, [cat, filtro, filtroTipoMadera, filtroSubCategoria, filtroTienda, filtroStock, filtroImagenes]);

  useEffect(() => {
    setFiltroSubCategoria("");
  }, [cat]);

  const categoriasDisponibles = useMemo(() => {
    return [...new Set(productos.map((p) => String(p?.categoria || "").trim()).filter(Boolean))].sort();
  }, [productos]);

  // Obtener tipos de madera únicos
  const tiposMaderaUnicos = [
    ...new Set(
      productos
        .filter((p) => getTipoMaterial(p))
        .map((p) => getTipoMaterial(p))
    ),
  ].filter(Boolean);

  const subcategoriasDisponiblesFiltro = useMemo(() => {
    if (!cat) return [];
    return [
      ...new Set(
        productos
          .filter((p) => String(p?.categoria || "").trim() === cat)
          .map((p) => getSubcategoria(p))
          .filter(Boolean)
      ),
    ].sort();
  }, [productos, cat]);

  // Función para procesar archivo Excel/CSV
  const processExcelFile = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = (e) => {
        try {
          const content = e.target.result;
          console.log("Archivo leído:", file.name, "Tamaño:", file.size);

          // Si es un archivo CSV, procesar directamente
          if (file.name.toLowerCase().endsWith(".csv")) {
            const lines = content.split("\n");
            console.log("Líneas CSV encontradas:", lines.length);

            if (lines.length < 2) {
              reject(
                new Error(
                  "El archivo CSV debe tener al menos una fila de encabezados y una fila de datos"
                )
              );
              return;
            }

            const headers = lines[0]
              .split(",")
              .map((h) => h.trim().replace(/"/g, ""));
            console.log("Encabezados detectados:", headers);

            const productos = [];
            for (let i = 1; i < lines.length; i++) {
              if (lines[i].trim()) {
                // Función para parsear valores CSV correctamente
                const parseCSVLine = (line) => {
                  const result = [];
                  let current = "";
                  let inQuotes = false;

                  for (let j = 0; j < line.length; j++) {
                    const char = line[j];
                    if (char === '"') {
                      inQuotes = !inQuotes;
                    } else if (char === "," && !inQuotes) {
                      result.push(current.trim());
                      current = "";
                    } else {
                      current += char;
                    }
                  }
                  result.push(current.trim());
                  return result;
                };

                const values = parseCSVLine(lines[i]);
                const producto = {};

                headers.forEach((header, index) => {
                  let value = values[index] || "";

                  // Limpiar comillas
                  value = value.replace(/"/g, "");

                  // Convertir valores numéricos (incluye nueva estructura: espesor, Costo, precioVenta, stock)
                  if (
                    [
                      "costo", "Costo", "largo", "ancho", "alto", "espesor",
                      "precioPorPie", "precioVenta", "valorVenta", "stock",
                      "peso",
                    ].includes(header)
                  ) {
                    value = String(value).replace(",", ".");
                    const num = parseFloat(value);
                    producto[header] = Number.isFinite(num) ? num : (header === "stock" ? 0 : value);
                  } else {
                    producto[header] = value;
                  }
                });

                // Validar que tenga los campos mínimos
                if (producto.codigo && producto.nombre && producto.categoria) {
                  productos.push(producto);
                  console.log("Producto válido agregado:", producto.codigo);
                } else {
                  console.log("Producto inválido ignorado:", producto);
                }
              }
            }

            console.log("Total de productos válidos:", productos.length);
            resolve(productos);
          } else {
            // Para archivos Excel (.xlsx, .xls), mostrar error por ahora
            reject(
              new Error(
                "Los archivos Excel (.xlsx, .xls) no están soportados aún. Por favor, guarda tu archivo como CSV y súbelo nuevamente."
              )
            );
          }
        } catch (error) {
          console.error("Error procesando archivo:", error);
          reject(error);
        }
      };

      reader.onerror = () => {
        console.error("Error al leer el archivo");
        reject(new Error("Error al leer el archivo"));
      };

      // Leer como texto para CSV
      reader.readAsText(file);
    });
  };

  // Función para procesar archivo Excel/CSV específico para Ferretería
  const processExcelFileFerreteria = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = (e) => {
        try {
          const content = e.target.result;
          console.log(
            "Archivo Ferretería leído:",
            file.name,
            "Tamaño:",
            file.size
          );

          // Si es un archivo CSV, procesar directamente
          if (file.name.toLowerCase().endsWith(".csv")) {
            // Parser CSV mejorado que maneja descripciones multilínea
            const parseCSV = (text) => {
              const rows = [];
              let currentRow = [];
              let currentField = "";
              let inQuotes = false;
              
              for (let i = 0; i < text.length; i++) {
                const char = text[i];
                const nextChar = text[i + 1];
                
                if (char === '"' && nextChar === '"' && inQuotes) {
                  // Comillas dobles dentro de un campo entrecomillado
                  currentField += '"';
                  i++; // Saltar la siguiente comilla
                } else if (char === '"') {
                  // Toggle estado de comillas
                  inQuotes = !inQuotes;
                } else if (char === ',' && !inQuotes) {
                  // Separador de campo fuera de comillas
                  currentRow.push(currentField.trim());
                  currentField = "";
                } else if ((char === '\n' || char === '\r') && !inQuotes) {
                  // Fin de línea fuera de comillas
                  if (char === '\r' && nextChar === '\n') {
                    i++; // Saltar el \n en \r\n
                  }
                  if (currentField.trim() || currentRow.length > 0) {
                    currentRow.push(currentField.trim());
                    if (currentRow.some(field => field.length > 0)) {
                      rows.push(currentRow);
                    }
                    currentRow = [];
                    currentField = "";
                  }
                } else {
                  // Agregar carácter al campo actual
                  currentField += char;
                }
              }
              
              // Agregar última fila si existe
              if (currentField.trim() || currentRow.length > 0) {
                currentRow.push(currentField.trim());
                if (currentRow.some(field => field.length > 0)) {
                  rows.push(currentRow);
                }
              }
              
              return rows;
            };

            const rows = parseCSV(content);
            console.log("Filas CSV Ferretería encontradas:", rows.length);

            if (rows.length < 2) {
              reject(
                new Error(
                  "El archivo CSV debe tener al menos una fila de encabezados y una fila de datos"
                )
              );
              return;
            }

            const headers = rows[0].map(h => h.replace(/"/g, "").trim());
            console.log("Encabezados Ferretería detectados:", headers);

            const productos = [];
            for (let i = 1; i < rows.length; i++) {
              const values = rows[i];
              if (values.length === 0 || values.every(v => !v)) continue;
              
              const producto = {};

              headers.forEach((header, index) => {
                let value = values[index] || "";

                // Limpiar comillas
                value = value.replace(/^"|"$/g, "").trim();

                // Convertir valores numéricos
                if (
                  [
                    "costo",
                    "stockMinimo",
                    "valorCompra",
                    "valorVenta",
                    "stock",
                    "peso",
                  ].includes(header)
                ) {
                  // Manejar comas en números (formato argentino)
                  value = value.replace(",", ".");
                  value = parseFloat(value) || 0;
                }

                producto[header] = value;
              });

              // Validar que tenga los campos mínimos
              if (producto.codigo && producto.nombre && producto.categoria) {
                productos.push(producto);
                console.log(
                  "Producto Ferretería válido agregado:",
                  producto.codigo
                );
              } else {
                console.log(
                  "Producto Ferretería inválido ignorado en fila",
                  i + 1,
                  ":",
                  producto
                );
              }
            }

            console.log(
              "Total de productos Ferretería válidos:",
              productos.length
            );
            resolve(productos);
          } else {
            // Para archivos Excel (.xlsx, .xls), mostrar error por ahora
            reject(
              new Error(
                "Los archivos Excel (.xlsx, .xls) no están soportados aún. Por favor, guarda tu archivo como CSV y súbelo nuevamente."
              )
            );
          }
        } catch (error) {
          console.error("Error procesando archivo Ferretería:", error);
          reject(error);
        }
      };

      reader.onerror = () => {
        console.error("Error al leer el archivo Ferretería");
        reject(new Error("Error al leer el archivo"));
      };

      // Leer como texto para CSV
      reader.readAsText(file);
    });
  };

  // Función para procesar archivo Excel/CSV específico para Obras
  const processExcelFileObras = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = (e) => {
        try {
          const content = e.target.result;
          console.log(
            "Archivo Obras leído:",
            file.name,
            "Tamaño:",
            file.size
          );

          // Si es un archivo CSV, procesar directamente
          if (file.name.toLowerCase().endsWith(".csv")) {
            const lines = content.split("\n");
            console.log("Líneas CSV Obras encontradas:", lines.length);

            if (lines.length < 2) {
              reject(
                new Error(
                  "El archivo CSV debe tener al menos una fila de encabezados y una fila de datos"
                )
              );
              return;
            }

            const headers = lines[0]
              .split(",")
              .map((h) => h.trim().replace(/"/g, ""));
            console.log("Encabezados Obras detectados:", headers);

            const productos = [];
            for (let i = 1; i < lines.length; i++) {
              if (lines[i].trim()) {
                // Función para parsear valores CSV correctamente
                const parseCSVLine = (line) => {
                  const result = [];
                  let current = "";
                  let inQuotes = false;

                  for (let j = 0; j < line.length; j++) {
                    const char = line[j];
                    if (char === '"') {
                      inQuotes = !inQuotes;
                    } else if (char === "," && !inQuotes) {
                      result.push(current.trim());
                      current = "";
                    } else {
                      current += char;
                    }
                  }
                  result.push(current.trim());
                  return result;
                };

                const values = parseCSVLine(lines[i]);
                const producto = {};

                headers.forEach((header, index) => {
                  let value = values[index] || "";

                  // Limpiar comillas
                  value = value.replace(/"/g, "");

                  // Convertir valores numéricos
                  if (
                    [
                      "unidad",
                      "stockMinimo",
                      "valorVenta",
                    ].includes(header)
                  ) {
                    // Manejar comas en números (formato argentino)
                    value = value.replace(",", ".");
                    value = parseFloat(value) || 0;
                  }

                  producto[header] = value;
                });

                // Validar que tenga los campos mínimos
                if (producto.codigo && producto.nombre && producto.categoria) {
                  productos.push(producto);
                  console.log(
                    "Producto Obras válido agregado:",
                    producto.codigo
                  );
                } else {
                  console.log(
                    "Producto Obras inválido ignorado:",
                    producto
                  );
                }
              }
            }

            console.log(
              "Total de productos Obras válidos:",
              productos.length
            );
            resolve(productos);
          } else {
            // Para archivos Excel (.xlsx, .xls), mostrar error por ahora
            reject(
              new Error(
                "Los archivos Excel (.xlsx, .xls) no están soportados aún. Por favor, guarda tu archivo como CSV y súbelo nuevamente."
              )
            );
          }
        } catch (error) {
          console.error("Error procesando archivo Obras:", error);
          reject(error);
        }
      };

      reader.onerror = () => {
        console.error("Error al leer el archivo Obras");
        reject(new Error("Error al leer el archivo"));
      };

      // Leer como texto para CSV
      reader.readAsText(file);
    });
  };

  // Función para procesar carga masiva
  const handleBulkUpload = async () => {
    setBulkStatus(null);
    setBulkMessage("");
    setBulkLoading(true);
    setBulkProgress({ current: 0, total: 0 });

    try {
      let productosData;

      if (!bulkFile) {
        setBulkStatus("error");
        setBulkMessage("Debes seleccionar un archivo Excel/CSV.");
        setBulkLoading(false);
        return;
      }

      try {
        productosData = await processExcelFile(bulkFile);
      } catch (e) {
        setBulkStatus("error");
        setBulkMessage("Error al procesar el archivo: " + e.message);
        setBulkLoading(false);
        return;
      }

      // Validar productos
      const productosValidos = [];
      const productosInvalidos = [];

      for (let i = 0; i < productosData.length; i++) {
        const producto = productosData[i];

        // Validaciones básicas (código, nombre y categoría obligatorios)
        if (!producto.codigo || !producto.nombre || !producto.categoria) {
          productosInvalidos.push({
            index: i + 1,
            codigo: producto.codigo || "Sin código",
            error: "Faltan campos obligatorios (código, nombre, categoría)",
          });
          continue;
        }

        // Precio unificado: precioVenta (o legacy precioPorPie/valorVenta)
        const precioVentaNum = Number(producto.precioVenta ?? producto.precioPorPie ?? producto.valorVenta ?? 0);
        if (!Number.isFinite(precioVentaNum) || precioVentaNum < 0) {
          productosInvalidos.push({
            index: i + 1,
            codigo: producto.codigo,
            error: "precioVenta (o precioPorPie/valorVenta) debe ser un número >= 0",
          });
          continue;
        }

        // Mapear Costo -> costo si viene el header con mayúscula
        if (producto.Costo !== undefined && producto.costo === undefined) {
          producto.costo = Number(producto.Costo) || 0;
          delete producto.Costo;
        }
        const rawUnidad = (producto.unidadMedida ?? producto.unidad ?? "").toString().trim();
        const unidadNormalizada = rawUnidad || "Unidad";

        const pesoNum =
          producto.peso !== undefined && producto.peso !== ""
            ? Math.min(100, Number(producto.peso) || 0)
            : null;
        productosValidos.push({
          ...producto,
          categoria: producto.categoria,
          subcategoria: getSubcategoria(producto) || "",
          espesor: producto.espesor !== undefined && producto.espesor !== "" ? Number(producto.espesor) : null,
          peso: pesoNum,
          tipoMaterial: producto.tipoMaterial ?? producto.tipoMadera ?? "",
          precioVenta: precioVentaNum,
          unidadMedida: unidadNormalizada,
          stock: Number(producto.stock) || 0,
          ...DEFAULTS_PRODUCTO,
          fechaCreacion: new Date().toISOString(),
          fechaActualizacion: new Date().toISOString(),
        });
      }

      // Mostrar errores si hay productos inválidos
      if (productosInvalidos.length > 0) {
        setBulkStatus("error");
        const erroresDetallados = productosInvalidos
          .map((p) => `Línea ${p.index} (${p.codigo}): ${p.error}`)
          .join("\n");
        setBulkMessage(
          `Se encontraron ${productosInvalidos.length} productos con errores:\n\n${erroresDetallados}`
        );
        setBulkLoading(false);
        return;
      }

      // Procesar productos válidos
      setBulkProgress({ current: 0, total: productosValidos.length });

      for (let i = 0; i < productosValidos.length; i++) {
        const producto = productosValidos[i];

        try {
          await addDoc(collection(db, "productos"), producto);
          setBulkProgress({ current: i + 1, total: productosValidos.length });

          // Pequeña pausa para no sobrecargar Firebase
          await new Promise((resolve) => setTimeout(resolve, 100));
        } catch (e) {
          setBulkStatus("error");
          setBulkMessage(
            `Error al guardar producto ${producto.codigo}: ${e.message}`
          );
          setBulkLoading(false);
          return;
        }
      }

      setBulkStatus("success");
      setBulkMessage(
        `Se cargaron exitosamente ${productosValidos.length} productos.`
      );

      // Limpiar formulario y cerrar modal
      setTimeout(() => {
        setOpenBulk(false);
        setBulkFile(null);
        setBulkStatus(null);
        setBulkMessage("");
        setBulkLoading(false);
        setBulkProgress({ current: 0, total: 0 });
        setReload((r) => !r);
      }, 2000);
    } catch (e) {
      setBulkStatus("error");
      setBulkMessage("Error inesperado: " + e.message);
      setBulkLoading(false);
    }
  };

  // Función para procesar carga masiva de Ferretería
  const handleBulkUploadFerreteria = async () => {
    setBulkStatusFerreteria(null);
    setBulkMessageFerreteria("");
    setBulkLoadingFerreteria(true);
    setBulkProgressFerreteria({ current: 0, total: 0 });

    try {
      let productosData;

      if (!bulkFileFerreteria) {
        setBulkStatusFerreteria("error");
        setBulkMessageFerreteria("Debes seleccionar un archivo Excel/CSV.");
        setBulkLoadingFerreteria(false);
        return;
      }

      try {
        productosData = await processExcelFileFerreteria(bulkFileFerreteria);
      } catch (e) {
        setBulkStatusFerreteria("error");
        setBulkMessageFerreteria("Error al procesar el archivo: " + e.message);
        setBulkLoadingFerreteria(false);
        return;
      }

      // Validar productos
      const productosValidos = [];
      const productosInvalidos = [];

      for (let i = 0; i < productosData.length; i++) {
        const producto = productosData[i];

        // Validaciones básicas
        if (!producto.codigo || !producto.nombre || !producto.categoria) {
          productosInvalidos.push({
            index: i + 1,
            codigo: producto.codigo || "Sin código",
            error: "Faltan campos obligatorios (código, nombre, categoría)",
          });
          continue;
        }

        // Validar campos específicos de la plantilla
        const templateRequired = ["stockMinimo", "unidadMedida", "valorCompra", "valorVenta", "proveedor"];
        const missingTemplate = templateRequired.filter((k) => {
          const v = producto[k];
          return v === null || v === undefined || String(v).trim() === "";
        });
        if (missingTemplate.length > 0) {
          productosInvalidos.push({
            index: i + 1,
            codigo: producto.codigo,
            error: `Faltan campos obligatorios de la plantilla: ${missingTemplate.join(", ")}`,
          });
          continue;
        }

        // Validar que los valores numéricos sean válidos
        const valoresNumericos = ["costo", "stockMinimo", "valorCompra", "valorVenta"];
        let invalidNumeric = false;
        for (const campo of valoresNumericos) {
          const raw = producto[campo];
          if (campo === "costo" && (raw === null || raw === undefined || String(raw).trim() === "")) {
            producto[campo] = 0;
            continue;
          }
          const n = Number(raw);
          if (!Number.isFinite(n) || n < 0) {
            productosInvalidos.push({
              index: i + 1,
              codigo: producto.codigo,
              error: `Campo ${campo} debe ser un número válido mayor o igual a 0. Valor actual: ${raw}`,
            });
            invalidNumeric = true;
            break;
          }
          producto[campo] = n;
        }
        if (invalidNumeric) continue;

        // Validar stock (opcional, si se proporciona debe ser válido)
        // PERMITIR stocks negativos (útil para inventario con deuda/faltante)
        if (producto.stock !== undefined && producto.stock !== null && producto.stock !== "") {
          if (isNaN(producto.stock)) {
            productosInvalidos.push({
              index: i + 1,
              codigo: producto.codigo,
              error: `Campo stock debe ser un número válido. Valor actual: ${producto.stock}`,
            });
            continue;
          }
          // Convertir a número (acepta negativos)
          producto.stock = Number(producto.stock);
        } else {
          // Si no se proporciona stock, establecer en 0
          producto.stock = 0;
        }

        // Validar que valorVenta sea mayor que valorCompra
        if (producto.valorVenta <= producto.valorCompra) {
          productosInvalidos.push({
            index: i + 1,
            codigo: producto.codigo,
            error: `El valor de venta debe ser mayor al valor de compra. valorVenta: ${producto.valorVenta}, valorCompra: ${producto.valorCompra}`,
          });
          continue;
        }

        // Validar estadoTienda si está presente
        if (producto.estadoTienda !== undefined && producto.estadoTienda !== null && producto.estadoTienda !== "") {
          const estadoTiendaNormalizado = String(producto.estadoTienda).trim();
          if (estadoTiendaNormalizado !== "Activo" && estadoTiendaNormalizado !== "Inactivo") {
            productosInvalidos.push({
              index: i + 1,
              codigo: producto.codigo,
              error: `El campo estadoTienda debe ser "Activo" o "Inactivo". Valor actual: ${producto.estadoTienda}`,
            });
            continue;
          }
          // Normalizar el valor
          producto.estadoTienda = estadoTiendaNormalizado;
        } else {
          // Si no se proporciona estadoTienda, establecer por defecto "Inactivo"
          producto.estadoTienda = "Inactivo";
        }

        // Normalizar peso si viene y limitar a 100 kg
        if (producto.peso !== undefined && producto.peso !== null && producto.peso !== "") {
          const p = Number(producto.peso);
          producto.peso = Number.isFinite(p) ? Math.min(100, Math.max(0, p)) : null;
        }
        productosValidos.push({
          ...producto,
          costo: producto.costo ?? producto.valorCompra ?? 0,
          precioVenta: producto.precioVenta ?? producto.valorVenta ?? 0,
          subcategoria: getSubcategoria(producto) || "",
          ...DEFAULTS_PRODUCTO,
          fechaCreacion: new Date().toISOString(),
          fechaActualizacion: new Date().toISOString(),
        });
      }

      // Mostrar errores si hay productos inválidos
      if (productosInvalidos.length > 0) {
        setBulkStatusFerreteria("error");
        const erroresDetallados = productosInvalidos
          .map((p) => `Línea ${p.index} (${p.codigo}): ${p.error}`)
          .join("\n");
        setBulkMessageFerreteria(
          `Se encontraron ${productosInvalidos.length} productos con errores:\n\n${erroresDetallados}`
        );
        setBulkLoadingFerreteria(false);
        return;
      }

      // Procesar productos válidos
      setBulkProgressFerreteria({ current: 0, total: productosValidos.length });

      for (let i = 0; i < productosValidos.length; i++) {
        const producto = productosValidos[i];

        try {
          await addDoc(collection(db, "productos"), producto);
          setBulkProgressFerreteria({
            current: i + 1,
            total: productosValidos.length,
          });

          // Pequeña pausa para no sobrecargar Firebase
          await new Promise((resolve) => setTimeout(resolve, 100));
        } catch (e) {
          setBulkStatusFerreteria("error");
          setBulkMessageFerreteria(
            `Error al guardar producto ${producto.codigo}: ${e.message}`
          );
          setBulkLoadingFerreteria(false);
          return;
        }
      }

      setBulkStatusFerreteria("success");
      setBulkMessageFerreteria(
        `Se cargaron exitosamente ${productosValidos.length} productos.`
      );

      // Limpiar formulario y cerrar modal
      setTimeout(() => {
        setOpenBulkFerreteria(false);
        setBulkFileFerreteria(null);
        setBulkStatusFerreteria(null);
        setBulkMessageFerreteria("");
        setBulkLoadingFerreteria(false);
        setBulkProgressFerreteria({ current: 0, total: 0 });
        setReload((r) => !r);
      }, 2000);
    } catch (e) {
      setBulkStatusFerreteria("error");
      setBulkMessageFerreteria("Error inesperado: " + e.message);
      setBulkLoadingFerreteria(false);
    }
  };

  // Función para procesar carga masiva de Obras
  const handleBulkUploadObras = async () => {
    setBulkStatusObras(null);
    setBulkMessageObras("");
    setBulkLoadingObras(true);
    setBulkProgressObras({ current: 0, total: 0 });

    try {
      let productosData;

      if (!bulkFileObras) {
        setBulkStatusObras("error");
        setBulkMessageObras("Debes seleccionar un archivo Excel/CSV.");
        setBulkLoadingObras(false);
        return;
      }

      try {
        productosData = await processExcelFileObras(bulkFileObras);
      } catch (e) {
        setBulkStatusObras("error");
        setBulkMessageObras("Error al procesar el archivo: " + e.message);
        setBulkLoadingObras(false);
        return;
      }

      // Validar productos
      const productosValidos = [];
      const productosInvalidos = [];

      for (let i = 0; i < productosData.length; i++) {
        const producto = productosData[i];

        // Validaciones básicas
        if (!producto.codigo || !producto.nombre || !producto.categoria) {
          productosInvalidos.push({
            index: i + 1,
            codigo: producto.codigo || "Sin código",
            error: "Faltan campos obligatorios (código, nombre, categoría)",
          });
          continue;
        }

        // Validar campos específicos de obras
        const obrasRequired = ["subCategoria", "unidad", "stockMinimo", "unidadMedida", "valorVenta"];
        const missingObras = obrasRequired.filter((k) => {
          const v = producto[k];
          return v === null || v === undefined || String(v).trim() === "";
        });
        if (missingObras.length > 0) {
          productosInvalidos.push({
            index: i + 1,
            codigo: producto.codigo,
            error: `Faltan campos específicos de obras: ${missingObras.join(", ")}`,
          });
          continue;
        }

        // Validar que los valores numéricos sean válidos
        const valoresNumericos = [
          "unidad",
          "stockMinimo",
          "valorVenta",
        ];
        let invalidObrasNumeric = false;
        for (const campo of valoresNumericos) {
          const raw = producto[campo];
          const n = Number(raw);
          if (!Number.isFinite(n) || n < 0) {
            productosInvalidos.push({
              index: i + 1,
              codigo: producto.codigo,
              error: `Campo ${campo} debe ser un número válido mayor o igual a 0. Valor actual: ${raw}`,
            });
            invalidObrasNumeric = true;
            break;
          }
          producto[campo] = n;
        }
        if (invalidObrasNumeric) continue;

        const { subcategoria: _subcategoriaOmit, ...restProducto } = producto;
        productosValidos.push({
          ...restProducto,
          subCategoria: String(producto.subCategoria || "").trim(),
          precioVenta: producto.precioVenta ?? producto.valorVenta ?? 0,
          ...DEFAULTS_PRODUCTO,
          fechaCreacion: new Date().toISOString(),
          fechaActualizacion: new Date().toISOString(),
        });
      }

      // Mostrar errores si hay productos inválidos
      if (productosInvalidos.length > 0) {
        setBulkStatusObras("error");
        const erroresDetallados = productosInvalidos
          .map((p) => `Línea ${p.index} (${p.codigo}): ${p.error}`)
          .join("\n");
        setBulkMessageObras(
          `Se encontraron ${productosInvalidos.length} productos con errores:\n\n${erroresDetallados}`
        );
        setBulkLoadingObras(false);
        return;
      }

      // Procesar productos válidos
      setBulkProgressObras({ current: 0, total: productosValidos.length });

      for (let i = 0; i < productosValidos.length; i++) {
        const producto = productosValidos[i];

        try {
          await addDoc(collection(db, "productos_obras"), producto);
          setBulkProgressObras({
            current: i + 1,
            total: productosValidos.length,
          });
        } catch (error) {
          console.error("Error al guardar producto de obras:", error);
          productosInvalidos.push({
            index: i + 1,
            codigo: producto.codigo,
            error: "Error al guardar en Firebase: " + error.message,
          });
        }
      }

      // Mostrar resultado final
      if (productosInvalidos.length > 0) {
        setBulkStatusObras("error");
        const erroresDetallados = productosInvalidos
          .map((p) => `Línea ${p.index} (${p.codigo}): ${p.error}`)
          .join("\n");
        setBulkMessageObras(
          `Se procesaron ${productosValidos.length - productosInvalidos.length} productos exitosamente, pero ${productosInvalidos.length} tuvieron errores:\n\n${erroresDetallados}`
        );
      } else {
        setBulkStatusObras("success");
        setBulkMessageObras(
          `Se importaron exitosamente ${productosValidos.length} productos de obras.`
        );
      }

      setBulkLoadingObras(false);

      // Limpiar formulario y cerrar modal
      setTimeout(() => {
        setOpenBulkObras(false);
        setBulkFileObras(null);
        setBulkStatusObras(null);
        setBulkMessageObras("");
        setBulkLoadingObras(false);
        setBulkProgressObras({ current: 0, total: 0 });
        setReload((r) => !r);
      }, 2000);
    } catch (e) {
      setBulkStatusObras("error");
      setBulkMessageObras("Error inesperado: " + e.message);
      setBulkLoadingObras(false);
    }
  };

  // Función para descargar CSV de ejemplo (nueva estructura: espesor, tipoMaterial, precioVenta)
  const downloadExampleCSV = () => {
    const csvContent = `codigo,nombre,descripcion,largo,ancho,espesor,peso,proveedor,uso,tipoMaterial,categoria,subcategoria,unidadMedida,Costo,precioVenta,stock
1,Deck WPC Blanco Smoke,Tabla deck WPC apto exterior.,2200,138,22,10,Nativa Revestimientos,Exterior,WPC,Decks,Tablas Deck WPC,Unidad,1,1,0
2,Deck WPC Incienso,Tabla deck WPC apto exterior.,2200,138,22,12,Nativa Revestimientos,Exterior,WPC,Decks,Tablas Deck WPC,Unidad,1,1,0`;

    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ejemplo_productos.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  // Función para descargar CSV de ejemplo para Ferretería
  const downloadExampleCSVFerreteria = () => {
    const headers = [
      "codigo",
      "nombre",
      "descripcion",
      "categoria",
      "subCategoria",
      "unidadMedida",
      "proveedor",
      "stockMinimo",
      "valorCompra",
      "valorVenta",
      "stock",
      "peso",
      "estado",
      "estadoTienda",
    ];
    const csvContent =
      "data:text/csv;charset=utf-8," +
      headers.join(",") +
      "\n" +
      "1001,TUERCA CUPLA 1/2,TUERCA CUPLA 1/2,CategoriaEjemplo,SubcatEjemplo,Unidad,ProveedorEjemplo,1,859,1700,50,0,Activo,Activo";

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `plantilla_carga_masiva_${new Date()
        .toISOString()
        .split("T")[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Función para descargar CSV de ejemplo para Obras
  const downloadExampleCSVObras = () => {
    const headers = [
      "codigo",
      "nombre",
      "descripcion",
      "categoria",
      "subCategoria",
      "estado",
      "unidad",
      "stockMinimo",
      "unidadMedida",
      "valorVenta",
    ];
    const csvContent =
      "data:text/csv;charset=utf-8," +
      headers.join(",") +
      "\n" +
      "7000,Producto de obra ejemplo,Descripción,CategoriaEjemplo,SubcatEjemplo,Activo,1,1,M2,140000";

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `plantilla_carga_masiva_obras_${new Date()
        .toISOString()
        .split("T")[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const generarFilasExportacionProductos = useCallback(() => {
    const catalogo = productos.filter((p) => (p.__collection || "productos") === "productos");
    return catalogo.map((producto) => ({
      codigo: producto.codigo || "",
      nombre: producto.nombre || "",
      descripcion: producto.descripcion || "",
      largo: producto.largo ?? "",
      ancho: producto.ancho ?? "",
      espesor: producto.espesor ?? producto.alto ?? "",
      peso: producto.peso ?? "",
      proveedor: producto.proveedor || "",
      uso: producto.uso || "",
      tipoMaterial: getTipoMaterial(producto) || "",
      categoria: producto.categoria || "",
      subcategoria: producto.subcategoria ?? producto.subCategoria ?? "",
      unidadMedida: producto.unidadMedida || "Unidad",
      ...(hideCost ? {} : { Costo: producto.costo ?? "" }),
      precioVenta: getPrecioVenta(producto) || "",
      stock: producto.stock ?? "0",
      estado: producto.estado || "Activo",
      estadoTienda: producto.estadoTienda || "Inactivo",
      freeShipping: producto.freeShipping ? "Si" : "No",
      featuredBrand: producto.featuredBrand ? "Si" : "No",
      newArrival: producto.newArrival ? "Si" : "No",
      specialOffer: producto.specialOffer ? "Si" : "No",
      rating: producto.rating || "0",
      descuentoMonto: producto.discount?.amount || "0",
      descuentoPorcentaje: producto.discount?.percentage || "0",
      imagenes: (producto.imagenes || []).join(" | "),
    }));
  }, [productos, hideCost]);

  const generarFilasExportacionCategoria = useCallback(() => {
    const catalogo = productos.filter(
      (p) =>
        (p.__collection || "productos") === "productos" &&
        String(p?.categoria || "").trim() === cat
    );
    return catalogo.map((producto) => ({
      codigo: producto.codigo || "",
      nombre: producto.nombre || "",
      descripcion: producto.descripcion || "",
      largo: producto.largo ?? "",
      ancho: producto.ancho ?? "",
      espesor: producto.espesor ?? producto.alto ?? "",
      peso: producto.peso ?? "",
      proveedor: producto.proveedor || "",
      uso: producto.uso || "",
      tipoMaterial: getTipoMaterial(producto) || "",
      categoria: producto.categoria || "",
      subcategoria: getSubcategoria(producto) || "",
      unidadMedida: producto.unidadMedida || "Unidad",
      ...(hideCost ? {} : { Costo: producto.costo ?? "" }),
      precioVenta: getPrecioVenta(producto) || "",
      stock: producto.stock ?? "0",
      estado: producto.estado || "Activo",
      estadoTienda: producto.estadoTienda || "Inactivo",
      freeShipping: producto.freeShipping ? "Si" : "No",
      featuredBrand: producto.featuredBrand ? "Si" : "No",
      newArrival: producto.newArrival ? "Si" : "No",
      specialOffer: producto.specialOffer ? "Si" : "No",
      rating: producto.rating || "0",
      descuentoMonto: producto.discount?.amount || "0",
      descuentoPorcentaje: producto.discount?.percentage || "0",
      imagenes: (producto.imagenes || []).join(" | "),
    }));
  }, [productos, cat, hideCost]);

  const abrirDialogoExportacion = (scope) => {
    if (scope === "categoria" && !cat) {
      alert("Seleccioná una categoría para exportar");
      return;
    }

    setExportDialog({ open: true, scope });
  };

  const cerrarDialogoExportacion = () => {
    if (exportingFormat) return;
    setExportDialog({ open: false, scope: null });
  };

  const handleSeleccionFormatoExportacion = async (format) => {
    const isCategoria = exportDialog.scope === "categoria";
    const rows = isCategoria
      ? generarFilasExportacionCategoria()
      : generarFilasExportacionProductos();

    if (rows.length === 0) {
      alert(
        isCategoria
          ? "No hay productos para exportar en esa categoría"
          : "No hay productos para exportar"
      );
      setExportDialog({ open: false, scope: null });
      return;
    }

    try {
      setExportingFormat(format);
      await exportRowsToFile({
        filename: isCategoria ? `exportacion_categoria_${cat}` : "exportacion_productos",
        rows,
        format,
        sheetName: isCategoria ? `Categoria ${cat}` : "Productos",
      });
      setExportDialog({ open: false, scope: null });
    } catch (error) {
      console.error("Error al exportar productos:", error);
      alert("No se pudo generar la exportación.");
    } finally {
      setExportingFormat(null);
    }
  };

  // Precio unificado: siempre actualizar precioVenta
  const handlePrecioVentaChange = async (producto, nuevoPrecioVenta) => {
    try {
      const productoRef = doc(db, producto?.__collection || "productos", producto.id);
      const num = Number(nuevoPrecioVenta);
      if (!Number.isFinite(num) || num < 0) return;
      await updateDoc(productoRef, {
        precioVenta: num,
        fechaActualizacion: new Date().toISOString(),
      });
      showToast && showToast("Precio de venta actualizado", "success");
    } catch (error) {
      console.error("Error al actualizar precio de venta:", error);
      alert("Error al actualizar el precio: " + error.message);
    }
  };

  const handlePrecioPorPieChange = async (producto, nuevoPrecioPorPie) => {
    await handlePrecioVentaChange(producto, nuevoPrecioPorPie);
  };

  const handleCantidadChange = async (producto, nuevaCantidad) => {
    try {
      // Si el campo está vacío o es inválido, guardar como vacío (null)
      // Si tiene un valor, asegurarse de que sea al menos 1
      const cantidad = nuevaCantidad === "" || nuevaCantidad === null || nuevaCantidad === undefined
        ? null
        : Math.max(1, parseInt(nuevaCantidad) || 1);
      
      const productoRef = doc(db, producto?.__collection || "productos", producto.id);
      await updateDoc(productoRef, {
        cantidad: cantidad,
        fechaActualizacion: new Date().toISOString(),
      });
      console.log(`Cantidad actualizada para producto ${producto?.id}: ${cantidad || 'vacío (default: 1)'}`);
    } catch (error) {
      console.error("Error al actualizar cantidad:", error);
      alert("Error al actualizar la cantidad: " + error.message);
    }
  };

  // Funciones para Drag & Drop de imágenes
  const showToast = (message, type = "info") => {
    setToastMessage(message);
    setToastType(type);
    setToastVisible(true);
  };

  const handleDragOver = (e, productId) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverProductId(productId);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    // Solo resetear si realmente salimos de la fila (no de elementos hijos)
    const currentTarget = e.currentTarget;
    const relatedTarget = e.relatedTarget;
    if (!currentTarget.contains(relatedTarget)) {
      setDragOverProductId(null);
    }
  };

  const handleDrop = async (e, product) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverProductId(null);

    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    // Validar límite de imágenes (máximo 3 por producto)
    const currentImagesCount = (product.imagenes || []).length;
    if (currentImagesCount >= 3) {
      showToast("Este producto ya tiene el máximo de 3 imágenes permitidas", "error");
      return;
    }

    // Calcular cuántas imágenes se pueden agregar
    const espacioDisponible = 3 - currentImagesCount;
    const archivosASubir = files.slice(0, espacioDisponible);

    // Validar que todos sean imágenes
    const archivosInvalidos = archivosASubir.filter(file => !file.type.startsWith('image/'));
    if (archivosInvalidos.length > 0) {
      showToast("Por favor, arrastra solo archivos de imagen", "error");
      return;
    }

    // Validar tamaño (5MB máximo por imagen)
    const maxSize = 5 * 1024 * 1024; // 5MB
    const archivosGrandes = archivosASubir.filter(file => file.size > maxSize);
    if (archivosGrandes.length > 0) {
      showToast(`${archivosGrandes.length} imagen(es) son demasiado grandes. Tamaño máximo: 5MB`, "error");
      return;
    }

    // Si hay más archivos de los que se pueden subir, avisar
    if (files.length > espacioDisponible) {
      showToast(`Solo se pueden agregar ${espacioDisponible} imagen(es) más. Se procesarán las primeras ${espacioDisponible}.`, "warning");
    }

    // Crear previews para todas las imágenes
    const previews = [];
    let loadedCount = 0;

    archivosASubir.forEach((file, index) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        previews[index] = {
          file: file,
          preview: event.target.result,
          name: file.name
        };
        loadedCount++;

        // Cuando todas las imágenes estén cargadas, abrir el modal
        if (loadedCount === archivosASubir.length) {
          setDraggedImage(previews); // Ahora es un array
          setTargetProduct(product);
          setDragDropModalOpen(true);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleConfirmImageUpload = async () => {
    if (!draggedImage || !targetProduct) return;

    try {
      setUploadingImage(true);
      setUploadProgress(0);
      
      // Convertir a array si es un solo archivo (retrocompatibilidad)
      const imagesToUpload = Array.isArray(draggedImage) ? draggedImage : [draggedImage];
      
      // Validación adicional: verificar límite de imágenes
      const currentImages = targetProduct.imagenes || [];
      const espacioDisponible = 3 - currentImages.length;
      
      if (espacioDisponible === 0) {
        showToast("Este producto ya tiene el máximo de 3 imágenes permitidas", "error");
        setUploadingImage(false);
        setDragDropModalOpen(false);
        setDraggedImage(null);
        setTargetProduct(null);
        return;
      }

      // Limitar las imágenes a subir según el espacio disponible
      const imagenesFiltradas = imagesToUpload.slice(0, espacioDisponible);
      
      // Mensaje inicial más descriptivo
      const mensajeInicial = imagenesFiltradas.length === 1 
        ? 'Preparando imagen para subir...' 
        : `Preparando ${imagenesFiltradas.length} imágenes para subir...`;
      showToast(mensajeInicial, "loading");

      // Subir todas las imágenes al servidor
      const uploadedUrls = [];
      
      for (let i = 0; i < imagenesFiltradas.length; i++) {
        const imagen = imagenesFiltradas[i];
        
        // Actualizar progreso en el modal
        const progresoActual = Math.round(((i) / imagenesFiltradas.length) * 90); // 90% para subidas, 10% para guardar
        setUploadProgress(progresoActual);
        
        // Actualizar toast con progreso
        if (imagenesFiltradas.length > 1) {
          showToast(
            `📤 Subiendo imagen ${i + 1} de ${imagenesFiltradas.length}`, 
            "loading"
          );
        }
        
        const formData = new FormData();
        formData.append('file', imagen.file);

        const response = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.error || 'Error al subir imagen');
        }

        const result = await response.json();
        uploadedUrls.push(result.url);
      }

      // Actualizar el producto en Firebase con todas las nuevas imágenes
      setUploadProgress(95);
      showToast("💾 Guardando en la base de datos...", "loading");
      const productoRef = doc(db, targetProduct?.__collection || "productos", targetProduct.id);
      
      await updateDoc(productoRef, {
        imagenes: [...currentImages, ...uploadedUrls],
        fechaActualizacion: new Date().toISOString(),
      });

      setUploadProgress(100);

      // Cerrar modal y mostrar éxito
      setDragDropModalOpen(false);
      setDraggedImage(null);
      setTargetProduct(null);
      setUploadProgress(0);
      
      const totalImagenes = currentImages.length + uploadedUrls.length;
      const imagenesRestantes = 3 - totalImagenes;
      
      const mensajeExito = imagenesFiltradas.length === 1
        ? `✅ Imagen subida correctamente. Galería: ${totalImagenes}/3${imagenesRestantes > 0 ? ` (${imagenesRestantes} espacio${imagenesRestantes !== 1 ? 's' : ''} disponible${imagenesRestantes !== 1 ? 's' : ''})` : ' (completa)'}`
        : `✅ ${uploadedUrls.length} imágenes subidas correctamente. Galería: ${totalImagenes}/3${imagenesRestantes > 0 ? ` (${imagenesRestantes} espacio${imagenesRestantes !== 1 ? 's' : ''} disponible${imagenesRestantes !== 1 ? 's' : ''})` : ' (completa)'}`;
      
      showToast(mensajeExito, "success");

    } catch (error) {
      console.error("Error al subir imágenes:", error);
      showToast("❌ Error al subir las imágenes: " + error.message, "error");
      setUploadProgress(0);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleCloseImageModal = () => {
    if (!uploadingImage) {
      setDragDropModalOpen(false);
      setDraggedImage(null);
      setTargetProduct(null);
    }
  };

  const handleValorVentaChange = async (producto, nuevoValorVenta) => {
    await handlePrecioVentaChange(producto, nuevoValorVenta);
  };

  // Función para cambiar el estado de tienda rápidamente
  const handleToggleEstadoTienda = async (producto) => {
    try {
      const estadoActual = producto?.estadoTienda || "Inactivo";
      const nuevoEstado = estadoActual === "Activo" ? "Inactivo" : "Activo";
      const productoRef = doc(db, producto?.__collection || "productos", producto.id);
      
      await updateDoc(productoRef, {
        estadoTienda: nuevoEstado,
        fechaActualizacion: new Date().toISOString(),
      });
      
      showToast(
        `Estado de tienda cambiado a ${nuevoEstado}`,
        "success"
      );
    } catch (error) {
      console.error("Error al cambiar estado de tienda:", error);
      showToast("Error al cambiar el estado de tienda", "error");
    }
  };

  // Efecto para actualizar selectAll cuando cambia la selección
  useEffect(() => {
    if (productosPaginados.length > 0) {
      const allSelected = productosPaginados.every((p) => selectedProducts.includes(getProductKey(p)));
      setSelectAll(allSelected);
    } else {
      setSelectAll(false);
    }
  }, [selectedProducts, productosPaginados]);

  // Efecto para limpiar selección cuando cambian los filtros
  useEffect(() => {
    setSelectedProducts([]);
    setSelectAll(false);
  }, [filtro, cat, filtroTipoMadera, filtroSubCategoria, filtroTienda, filtroStock, filtroImagenes]);

  // Efecto para cerrar dropdowns cuando se hace clic fuera
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!event.target.closest('.dropdown-container')) {
        setImportDropdownOpen(false);
        setExportDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Efecto para cerrar dropdowns cuando se abren modales
  useEffect(() => {
    if (open || openBulk || openBulkFerreteria || openBulkObras || deleteModalOpen || bulkEditModalOpen) {
      setImportDropdownOpen(false);
      setExportDropdownOpen(false);
    }
  }, [open, openBulk, openBulkFerreteria, openBulkObras, deleteModalOpen, bulkEditModalOpen]);

  // Funciones para selección múltiple
  const handleSelectProduct = (productKey) => {
    setSelectedProducts(prev => {
      if (prev.includes(productKey)) {
        return prev.filter(id => id !== productKey);
      } else {
        return [...prev, productKey];
      }
    });
  };

  const handleSelectAll = () => {
    if (selectAll) {
      setSelectedProducts([]);
      setSelectAll(false);
    } else {
      setSelectedProducts(productosPaginados.map((p) => getProductKey(p)));
      setSelectAll(true);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedProducts.length === 0) return;
    
    setDeleteLoading(true);
    setDeleteMessage("");
    
    try {
      const batch = writeBatch(db);
      
      selectedProducts.forEach((productKey) => {
        const { collection: productCollection, id: productId } = parseProductKey(productKey);
        const productRef = doc(db, productCollection, productId);
        batch.delete(productRef);

        // Auditoría: registrar eliminación de producto
        const prod = (productos || []).find((p) => getProductKey(p) === productKey);
        const auditRef = doc(collection(db, "auditoria"));
        batch.set(auditRef, {
          accion: "ELIMINACION",
          coleccion: productCollection,
          documentoId: productId,
          datosEliminados: prod
            ? {
                codigo: prod.codigo ?? null,
                nombre: prod.nombre ?? null,
                categoria: prod.categoria ?? null,
              }
            : null,
          usuarioId: user?.uid || null,
          usuarioEmail: user?.email || "Sistema",
          fechaEliminacion: serverTimestamp(),
        });
      });
      
      await batch.commit();
      
      setDeleteMessage(`Se eliminaron ${selectedProducts.length} producto(s) correctamente`);
      setSelectedProducts([]);
      setSelectAll(false);
      
      setTimeout(() => {
        setDeleteModalOpen(false);
        setDeleteMessage("");
      }, 2000);
      
    } catch (error) {
      setDeleteMessage("Error al eliminar productos: " + error.message);
    } finally {
      setDeleteLoading(false);
    }
  };

  // Función para edición masiva de productos
  const handleBulkEdit = async () => {
    if (selectedProducts.length === 0) return;
    
    setBulkEditLoading(true);
    setBulkEditMessage("");
    
    try {
      const batch = writeBatch(db);
      const updates = {};
      
      // Solo incluir campos que han sido modificados
      if (bulkEditForm.estado) {
        updates.estado = bulkEditForm.estado;
      }
      if (bulkEditForm.estadoTienda) {
        updates.estadoTienda = bulkEditForm.estadoTienda;
      }
      if (bulkEditForm.unidadMedida) {
        updates.unidadMedida = bulkEditForm.unidadMedida;
      }
      
      // Si no hay campos para actualizar, mostrar mensaje
      if (Object.keys(updates).length === 0) {
        setBulkEditMessage("No hay campos para actualizar. Selecciona al menos un campo.");
        setBulkEditLoading(false);
        return;
      }
      
      // Agregar fecha de actualización
      updates.fechaActualizacion = new Date().toISOString();
      
      // Aplicar actualizaciones a todos los productos seleccionados
      selectedProducts.forEach((productKey) => {
        const { collection: productCollection, id: productId } = parseProductKey(productKey);
        const productRef = doc(db, productCollection, productId);
        batch.update(productRef, updates);
      });
      
      await batch.commit();
      
      setBulkEditMessage(`Se actualizaron ${selectedProducts.length} producto(s) correctamente`);
      
      // Limpiar formulario y cerrar modal después de un delay
      setTimeout(() => {
        setBulkEditModalOpen(false);
        setBulkEditForm({ estado: "", estadoTienda: "", unidadMedida: "" });
        setBulkEditMessage("");
        setSelectedProducts([]);
        setSelectAll(false);
      }, 2000);
      
    } catch (error) {
      setBulkEditMessage("Error al actualizar productos: " + error.message);
    } finally {
      setBulkEditLoading(false);
    }
  };

  // Función para abrir modal de edición masiva
  const openBulkEditModal = () => {
    setBulkEditForm({ estado: "", estadoTienda: "", unidadMedida: "" });
    setBulkEditMessage("");
    setBulkEditModalOpen(true);
  };

  return (
    <div className="py-8 px-2 max-w-8xl mx-auto">
      <div className="mb-8 flex items-center gap-4">
        <Boxes className="w-10 h-10 text-primary" />
        <div>
          <h1 className="text-3xl font-bold mb-1">Productos</h1>
          <p className="text-lg text-gray-500">
            Catálogo y stock de productos madereros.
          </p>
        </div>
      </div>
      <Card>
        <CardHeader className="flex flex-col gap-4">
          <div className="flex flex-col xl:flex-row gap-6 items-start xl:items-center justify-between">
            <div className="flex flex-col sm:flex-row gap-3 w-full xl:w-auto">
              <Input
                placeholder="Buscar producto..."
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
                className="w-full sm:w-72 shadow-sm hover:shadow-md transition-shadow"
              />
              <select
                value={cat}
                onChange={(e) => setCat(e.target.value)}
                className="h-10 rounded-md border border-default-300 bg-white px-3 text-sm shadow-sm hover:shadow-md transition-shadow w-full sm:w-60"
              >
                <option value="">Todas las categorías</option>
                {categoriasDisponibles.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {cat && subcategoriasDisponiblesFiltro.length > 0 && (
                <select
                  value={filtroSubCategoria}
                  onChange={(e) => setFiltroSubCategoria(e.target.value)}
                  className="h-10 rounded-md border border-default-300 bg-white px-3 text-sm shadow-sm hover:shadow-md transition-shadow w-full sm:w-60"
                >
                  <option value="">Todas las subcategorías</option>
                  {subcategoriasDisponiblesFiltro.map((sc) => (
                    <option key={sc} value={sc}>
                      {sc}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Botones de acción principales */}
            <div className="flex flex-col sm:flex-row gap-3 w-full xl:w-auto">
              {/* Botón Agregar Producto */}
              <Button 
                variant="default" 
                onClick={() => setOpen(true)}
                className="w-full sm:w-auto bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-lg hover:shadow-xl transition-all duration-200 font-medium"
              >
                <Plus className="w-4 h-4 mr-2" />
                Agregar Producto
              </Button>

              {/* Botón Importar con dropdown */}
              <div className="relative dropdown-container">
                <Button 
                  variant="outline" 
                  onClick={() => setImportDropdownOpen(!importDropdownOpen)}
                  className="w-full sm:w-auto border-2 border-gray-200 hover:border-blue-500 hover:bg-blue-50 transition-all duration-200 font-medium"
                >
                  <Upload className="w-4 h-4 mr-2" />
                  Importar
                  <svg className={`w-4 h-4 ml-2 transition-transform duration-200 ${importDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                  </svg>
                </Button>
                
                {/* Dropdown de importación */}
                {importDropdownOpen && (
                  <div className="absolute top-full right-0 mt-2 w-64 bg-white border border-gray-200 rounded-lg shadow-xl z-50">
                    <div className="p-2">
                      <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide px-3 py-2 border-b border-gray-100">
                        Seleccionar tipo de importación
                      </div>
                      <button
                        onClick={() => {
                          setOpenBulk(true);
                          setImportDropdownOpen(false);
                        }}
                        className="w-full text-left px-3 py-3 hover:bg-orange-50 rounded-md transition-colors duration-150 flex items-center gap-3 group"
                      >
                        <div className="w-8 h-8 bg-orange-100 rounded-lg flex items-center justify-center group-hover:bg-orange-200 transition-colors">
                          <svg className="w-5 h-5 text-orange-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                        </div>
                        <div>
                          <div className="font-medium text-gray-900">Importar Productos</div>
                          <div className="text-xs text-gray-500">Productos desde CSV (catálogo general)</div>
                        </div>
                      </button>
                      <button
                        onClick={() => {
                          setOpenBulkFerreteria(true);
                          setImportDropdownOpen(false);
                        }}
                        className="w-full text-left px-3 py-3 hover:bg-blue-50 rounded-md transition-colors duration-150 flex items-center gap-3 group"
                      >
                        <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center group-hover:bg-blue-200 transition-colors">
                          <svg className="w-5 h-5 text-blue-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          </svg>
                        </div>
                        <div>
                          <div className="font-medium text-gray-900">Importar Plantilla</div>
                          <div className="text-xs text-gray-500">Carga con campos extra (sin categorías fijas)</div>
                        </div>
                      </button>
                      <button
                        onClick={() => {
                          setOpenBulkObras(true);
                          setImportDropdownOpen(false);
                        }}
                        className="w-full text-left px-3 py-3 hover:bg-purple-50 rounded-md transition-colors duration-150 flex items-center gap-3 group"
                      >
                        <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center group-hover:bg-purple-200 transition-colors">
                          <svg className="w-5 h-5 text-purple-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z" />
                          </svg>
                        </div>
                        <div>
                          <div className="font-medium text-gray-900">Importar Obras</div>
                          <div className="text-xs text-gray-500">Carga en productos_obras</div>
                        </div>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Botón Exportar con dropdown */}
              <div className="relative dropdown-container">
                <Button 
                  variant="outline" 
                  onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
                  className="w-full sm:w-auto border-2 border-gray-200 hover:border-green-500 hover:bg-green-50 transition-all duration-200 font-medium"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Exportar
                  <svg className={`w-4 h-4 ml-2 transition-transform duration-200 ${exportDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                  </svg>
                </Button>
                
                {/* Dropdown de exportación */}
                {exportDropdownOpen && (
                  <div className="absolute top-full right-0 mt-2 w-64 bg-white border border-gray-200 rounded-lg shadow-xl z-50">
                    <div className="p-2">
                      <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide px-3 py-2 border-b border-gray-100">
                        Seleccionar tipo de exportación
                      </div>
                      <button
                        onClick={() => {
                          setExportDropdownOpen(false);
                          abrirDialogoExportacion("productos");
                        }}
                        className="w-full text-left px-3 py-3 hover:bg-orange-50 rounded-md transition-colors duration-150 flex items-center gap-3 group"
                      >
                        <div className="w-8 h-8 bg-orange-100 rounded-lg flex items-center justify-center group-hover:bg-orange-200 transition-colors">
                          <svg className="w-5 h-5 text-orange-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                        </div>
                        <div>
                          <div className="font-medium text-gray-900">Exportar Productos</div>
                          <div className="text-xs text-gray-500">Descargar catálogo de productos</div>
                        </div>
                      </button>
                      <button
                        onClick={() => {
                          setExportDropdownOpen(false);
                          abrirDialogoExportacion("categoria");
                        }}
                        className="w-full text-left px-3 py-3 hover:bg-green-50 rounded-md transition-colors duration-150 flex items-center gap-3 group"
                      >
                        <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center group-hover:bg-green-200 transition-colors">
                          <svg className="w-5 h-5 text-green-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
                          </svg>
                        </div>
                        <div>
                          <div className="font-medium text-gray-900">Exportar Categoría</div>
                          <div className="text-xs text-gray-500">Usa la categoría del filtro</div>
                        </div>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Botones de acción para productos seleccionados (siempre visibles) */}
              {/* Botón Editar Masivo */}
              <Button
                variant="outline"
                onClick={openBulkEditModal}
                disabled={selectedProducts.length === 0}
                className={`w-full sm:w-auto border-2 transition-all duration-200 font-medium ${
                  selectedProducts.length > 0
                    ? 'border-blue-200 hover:border-blue-500 hover:bg-blue-50 text-blue-700'
                    : 'border-gray-200 text-gray-400 cursor-not-allowed'
                }`}
              >
                <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                Editar {selectedProducts.length > 0 ? `(${selectedProducts.length})` : ''}
              </Button>

              {/* Botón Borrar Seleccionados */}
              <Button
                variant="destructive"
                onClick={() => setDeleteModalOpen(true)}
                disabled={selectedProducts.length === 0}
                className={`w-full sm:w-auto transition-all duration-200 font-medium ${
                  selectedProducts.length > 0
                    ? 'bg-gradient-to-r from-red-600 to-pink-600 hover:from-red-700 hover:to-pink-700 text-white shadow-lg hover:shadow-xl'
                    : 'bg-gray-200 text-gray-400 cursor-not-allowed hover:bg-gray-200'
                }`}
              >
                <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                Borrar {selectedProducts.length > 0 ? `(${selectedProducts.length})` : ''}
              </Button>
            </div>
          </div>

          {/* Filtros eliminados (categorías/stock/tienda/imagenes) */}
          <div className="flex flex-col gap-3">
            {/* Banner informativo sobre drag & drop de imágenes */}
            {showDragDropBanner && (
              <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-purple-50 border-2 border-blue-200 rounded-xl p-4 shadow-sm animate-fadeIn">
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-gradient-to-br from-blue-100 to-indigo-100 rounded-lg flex-shrink-0 shadow-sm">
                    <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <h4 className="text-sm font-semibold text-blue-900 mb-1 flex items-center gap-2">
                      <span className="text-lg">💡</span>
                      <span>Tip: Agregar imágenes a productos</span>
                    </h4>
                    <p className="text-xs text-blue-700 leading-relaxed">
                      Puedes <strong className="font-bold bg-blue-100 px-1.5 py-0.5 rounded">arrastrar y soltar</strong> imágenes (o múltiples imágenes a la vez) directamente sobre cualquier producto de la lista. 
                      Cada producto puede tener hasta <strong className="font-bold text-blue-900">3 imágenes</strong>. 
                      El <span className="inline-flex items-center gap-1 bg-blue-100 px-1.5 py-0.5 rounded text-blue-800 font-medium">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                        <span className="text-[10px]">0/3</span>
                      </span> indicador muestra cuántas ya tiene cada producto.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDragDropBanner(false)}
                    className="p-1.5 hover:bg-blue-200 rounded-lg transition-colors flex-shrink-0 group"
                    title="Cerrar"
                  >
                    <svg className="w-4 h-4 text-blue-600 group-hover:text-blue-800 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {loading ? (
            <div className="flex justify-center items-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : error ? (
            <div className="text-red-600 py-4 text-center">{error}</div>
          ) : productosFiltrados.length === 0 ? (
            <div className="text-gray-500 py-4 text-center">
              No hay productos para mostrar.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full caption-top text-sm overflow-hidden">
                <thead className="[&_tr]:border-b bg-default-">
                  <tr className="border-b border-default-300 transition-colors data-[state=selected]:bg-muted">
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      <div className="flex items-center justify-center">
                        <input
                          type="checkbox"
                          checked={selectAll}
                          onChange={handleSelectAll}
                          className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500 focus:ring-2"
                        />
                      </div>
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Código
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Producto
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Categoría
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Subcategoría
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Tipo de material
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Espesor
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Peso (kg)
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Medidas (L×A×E)
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Unidad Medida
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Proveedor
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Stock
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Depósito
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Cantidad
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Precio unit.
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Precio total
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Estado
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Tienda
                    </th>
                    <th className="h-14 px-4 ltr:text-left rtl:text-right last:ltr:text-right last:rtl:text-left align-middle font-semibold text-sm text-default-800 capitalize [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="relative">
                  {/* Overlay de carga durante la paginación */}
                  {isLoadingPagination && (
                    <div className="absolute inset-0 bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm z-10 flex items-center justify-center rounded-lg">
                      <div className="flex items-center gap-3 bg-white dark:bg-gray-700 px-4 py-3 rounded-lg shadow-lg border border-gray-200 dark:border-gray-600">
                        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                          Cargando productos...
                        </span>
                      </div>
                    </div>
                  )}
                  
                  {productosPaginados.map((p) => (
                    <tr
                      key={p.id}
                      className={`border-b border-default-300 relative ${
                        dragOverProductId === p.id 
                          ? (p.imagenes && p.imagenes.length >= 3)
                            ? 'bg-red-50/50 border-red-300'
                            : 'bg-green-50/50 border-green-300'
                          : 'hover:bg-gray-50'
                      }`}
                      onDragOver={(e) => handleDragOver(e, p.id)}
                      onDragLeave={handleDragLeave}
                      onDrop={(e) => handleDrop(e, p)}
                    >
                      {/* Overlay cuando se arrastra sobre el producto */}
                      {dragOverProductId === p.id && (
                        <td colSpan="100%" className="absolute inset-0 pointer-events-none z-10 p-0">
                          <div className={`absolute inset-0 flex items-center justify-center ${
                            (p.imagenes && p.imagenes.length >= 3)
                              ? 'bg-red-500/5'
                              : 'bg-green-500/5'
                          }`}>
                            <div className={`flex items-center gap-3 px-6 py-3 rounded-lg shadow-lg border ${
                              (p.imagenes && p.imagenes.length >= 3)
                                ? 'bg-red-50 border-red-200 text-red-700'
                                : 'bg-green-50 border-green-200 text-green-700'
                            }`}>
                              {(p.imagenes && p.imagenes.length >= 3) ? (
                                <>
                                  <svg className="w-5 h-5 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.64-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                                  </svg>
                                  <div>
                                    <div className="font-semibold text-sm">Límite alcanzado</div>
                                    <div className="text-xs">Este producto ya tiene 3/3 imágenes</div>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                  </svg>
                                  <div>
                                    <div className="font-semibold text-sm flex items-center gap-2">
                                      <span>Soltar imágenes aquí</span>
                                    </div>
                                    <div className="text-xs">
                                      {p.imagenes && p.imagenes.length > 0 
                                        ? `${p.imagenes.length}/3 imágenes - ${3 - p.imagenes.length} espacio${3 - p.imagenes.length !== 1 ? 's' : ''} disponible${3 - p.imagenes.length !== 1 ? 's' : ''}`
                                        : 'Hasta 3 imágenes permitidas'
                                      }
                                    </div>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        </td>
                      )}
                    
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="flex items-center justify-center">
                          <input
                            type="checkbox"
                            checked={selectedProducts.includes(getProductKey(p))}
                            onChange={() => handleSelectProduct(getProductKey(p))}
                            className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500 focus:ring-2"
                          />
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="font-semibold text-default-900">
                          {p.codigo}
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="flex items-center gap-2">
                          <div className="font-semibold text-default-900 flex-1">
                            {p.nombre}
                          </div>
                          {p.imagenes && p.imagenes.length > 0 ? (
                            <div className="group relative flex-shrink-0">
                              <div className={`flex items-center gap-1 px-2 py-1 rounded-full ${
                                p.imagenes.length >= 3
                                  ? 'bg-gradient-to-r from-green-50 to-emerald-50 border border-green-300'
                                  : 'bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200'
                              }`}>
                                <svg className={`w-3.5 h-3.5 ${
                                  p.imagenes.length >= 3 ? 'text-green-600' : 'text-blue-600'
                                }`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                </svg>
                                <span className={`text-xs font-semibold ${
                                  p.imagenes.length >= 3 ? 'text-green-700' : 'text-blue-700'
                                }`}>
                                  {p.imagenes.length}/3
                                </span>
                                {p.imagenes.length >= 3 && (
                                  <svg className="w-3 h-3 text-green-600" fill="currentColor" viewBox="0 0 20 20">
                                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                                  </svg>
                                )}
                              </div>
                              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1.5 bg-gray-900 text-white text-xs rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap pointer-events-none z-10">
                                {p.imagenes.length >= 3 
                                  ? '✓ Límite alcanzado (3/3)'
                                  : `${p.imagenes.length} ${p.imagenes.length === 1 ? 'imagen' : 'imágenes'} - Puedes agregar ${3 - p.imagenes.length} más`
                                }
                                <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-1 border-4 border-transparent border-t-gray-900"></div>
                              </div>
                            </div>
                          ) : (
                            <div className="group relative flex-shrink-0">
                              <div className="flex items-center gap-1 px-2 py-1 bg-gray-50 border border-gray-200 rounded-full opacity-40">
                                <svg className="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                </svg>
                                <span className="text-xs font-semibold text-gray-400">
                                  0/3
                                </span>
                              </div>
                              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1.5 bg-gray-900 text-white text-xs rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap pointer-events-none z-10">
                                Sin imágenes - Arrastra una imagen aquí
                                <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-1 border-4 border-transparent border-t-gray-900"></div>
                              </div>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="font-semibold text-default-900">
                          {p.categoria}
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="font-semibold text-default-900">
                          {getSubcategoria(p) || "-"}
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="font-semibold text-default-900">
                          {getTipoMaterial(p) || "-"}
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="font-semibold text-default-900">
                          {getEspesor(p) ?? "-"}
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="font-semibold text-default-900">
                          {p.peso != null && p.peso !== "" ? p.peso : "-"}
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="font-semibold text-default-900">
                          {getMedidas(p) || "-"}
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="font-semibold text-default-900">
                          {p.unidadMedida || "-"}
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="font-semibold text-default-900">
                          {p.proveedor || "-"}
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <span
                          className={`font-bold ${
                            p.stock > 10
                              ? "text-green-600"
                              : p.stock > 0
                              ? "text-yellow-600"
                              : "text-red-600"
                          }`}
                        >
                          {p.stock || 0}
                        </span>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <span className="inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold bg-default-100 text-default-700 border border-default-200">
                          {(p.deposito || "deposito_1") === "deposito_2" ? "Depósito 2" : "Depósito 1"}
                        </span>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="flex items-center justify-center">
                          <input
                            type="number"
                            min="1"
                            value={p.cantidad === null || p.cantidad === undefined ? "" : p.cantidad}
                            onChange={(e) => {
                              handleCantidadChange(p, e.target.value);
                            }}
                            placeholder="1"
                            className="w-16 text-center border border-gray-300 rounded px-2 py-1 text-sm font-medium bg-white focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200 placeholder:text-gray-400"
                            title="Cantidad (default: 1)"
                          />
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="flex items-center justify-center font-semibold text-default-900">
                          ${formatearNumeroArgentino(getPrecioVenta(p))}
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="flex flex-col items-center">
                          <span className="font-bold text-lg text-green-600">
                            $
                            {formatearNumeroArgentino(
                              getPrecioVenta(p) * (p.cantidad === null || p.cantidad === undefined ? 1 : Number(p.cantidad) || 1)
                            )}
                          </span>
                          <span className="text-xs text-gray-500">Total</span>
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <span
                          className={`px-2 py-1 rounded-full text-xs font-semibold ${
                            p.estado === "Activo"
                              ? "bg-green-100 text-green-800"
                              : p.estado === "Inactivo"
                              ? "bg-yellow-100 text-yellow-800"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {p.estado}
                        </span>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => handleToggleEstadoTienda(p)}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${
                              p.estadoTienda === "Activo"
                                ? "bg-green-500"
                                : "bg-gray-300"
                            }`}
                            title={`Click para ${p.estadoTienda === "Activo" ? "desactivar" : "activar"} en tienda`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                p.estadoTienda === "Activo"
                                  ? "translate-x-6"
                                  : "translate-x-1"
                              }`}
                            />
                          </button>
                          <span
                            className={`text-xs font-semibold ${
                              p.estadoTienda === "Activo"
                                ? "text-green-700"
                                : "text-gray-600"
                            }`}
                          >
                            {p.estadoTienda || "Inactivo"}
                          </span>
                        </div>
                      </td>
                      <td className="p-4 align-middle text-sm text-default-600 last:text-right last:rtl:text-left font-normal [&:has([role=checkbox])]:ltr:pr-0 [&:has([role=checkbox])]:rtl:pl-0">
                        <div className="flex gap-2 justify-center">
                          <Link href={`${productosBasePath}/${p.id}?col=${encodeURIComponent(p.__collection || "productos")}`}>
                            <Button
                              size="sm"
                              variant="outline"
                              className="bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100"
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
                                  d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                                />
                              </svg>
                              Editar
                            </Button>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          
          {/* Paginación profesional */}
          {productosFiltrados.length > 0 && (
            <div className="flex items-center justify-between px-6 py-4 border-t border-gray-200 bg-gray-50">
              <div className="flex items-center gap-4">
                <div className="text-sm text-gray-600">
                  Mostrando <span className="font-semibold">
                    {((paginaActual - 1) * productosPorPagina) + 1}
                  </span> a <span className="font-semibold">
                    {Math.min(paginaActual * productosPorPagina, totalProductos)}
                  </span> de <span className="font-semibold">{totalProductos}</span> productos
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-600">Productos por página:</span>
                  <select
                    value={productosPorPagina}
                    onChange={(e) => {
                      setProductosPorPagina(Number(e.target.value));
                      setPaginaActual(1);
                    }}
                    className="px-2 py-1 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </div>
              </div>
              
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => cambiarPagina(1)}
                  disabled={paginaActual === 1}
                  className="px-3 py-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                  </svg>
                </Button>
                
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => cambiarPagina(paginaActual - 1)}
                  disabled={paginaActual === 1}
                  className="px-3 py-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
                  </svg>
                </Button>
                
                <div className="flex items-center gap-1">
                  {(() => {
                    const paginas = [];
                    const paginasAMostrar = 5;
                    const inicio = Math.max(1, paginaActual - Math.floor(paginasAMostrar / 2));
                    const fin = Math.min(totalPaginas, inicio + paginasAMostrar - 1);
                    
                    // Agregar primera página si no está incluida
                    if (inicio > 1) {
                      paginas.push(
                        <Button
                          key={1}
                          variant={paginaActual === 1 ? "default" : "outline"}
                          size="sm"
                          onClick={() => cambiarPagina(1)}
                          className="px-3 py-1"
                        >
                          1
                        </Button>
                      );
                      if (inicio > 2) {
                        paginas.push(
                          <span key="dots1" className="px-2 text-gray-500">...</span>
                        );
                      }
                    }
                    
                    // Agregar páginas del rango
                    for (let i = inicio; i <= fin; i++) {
                      paginas.push(
                        <Button
                          key={i}
                          variant={paginaActual === i ? "default" : "outline"}
                          size="sm"
                          onClick={() => cambiarPagina(i)}
                          className="px-3 py-1"
                        >
                          {i}
                        </Button>
                      );
                    }
                    
                    // Agregar última página si no está incluida
                    if (fin < totalPaginas) {
                      if (fin < totalPaginas - 1) {
                        paginas.push(
                          <span key="dots2" className="px-2 text-gray-500">...</span>
                        );
                      }
                      paginas.push(
                        <Button
                          key={totalPaginas}
                          variant={paginaActual === totalPaginas ? "default" : "outline"}
                          size="sm"
                          onClick={() => cambiarPagina(totalPaginas)}
                          className="px-3 py-1"
                        >
                          {totalPaginas}
                        </Button>
                      );
                    }
                    
                    return paginas;
                  })()}
                </div>
                
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => cambiarPagina(paginaActual + 1)}
                  disabled={paginaActual === totalPaginas}
                  className="px-3 py-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                  </svg>
                </Button>
                
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => cambiarPagina(totalPaginas)}
                  disabled={paginaActual === totalPaginas}
                  className="px-3 py-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 5l7 7-7 7m-8 0l7-7-7-7" />
                  </svg>
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[95vw] max-w-[1000px] p-0 overflow-hidden shadow-2xl">
          <div className="relative">
            {/* Header con gradiente y diseño moderno */}
            <div className="bg-gradient-to-br from-blue-600 via-indigo-700 to-purple-800 text-white px-8 py-8 relative overflow-hidden">
              <div className="absolute inset-0 bg-black/10"></div>
              <div className="relative z-10">
                <div className="flex items-center gap-4 mb-3">
                  <div className="p-3 bg-white/20 rounded-xl backdrop-blur-sm">
                    <Boxes className="w-7 h-7" />
                  </div>
                  <div>
                    <DialogTitle className="text-3xl font-bold text-white mb-1">
                      Agregar Nuevo Producto
                    </DialogTitle>
                    <p className="text-blue-100 text-base">
                      Complete la información del producto para agregarlo al inventario
                    </p>
                  </div>
                </div>
              </div>
              {/* Elementos decorativos animados */}
              <div className="absolute top-0 right-0 w-40 h-40 bg-white/5 rounded-full -translate-y-20 translate-x-20 animate-pulse"></div>
              <div className="absolute bottom-0 left-0 w-32 h-32 bg-white/5 rounded-full translate-y-16 -translate-x-16 animate-pulse delay-1000"></div>
              <div className="absolute top-1/2 left-1/4 w-16 h-16 bg-white/3 rounded-full animate-bounce"></div>
            </div>
            
            {/* Contenido del formulario con scroll suave */}
            <div className="max-h-[75vh] overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100">
              <div className="px-8 py-8">
                <FormularioProducto
                  onClose={() => setOpen(false)}
                  onSuccess={() => setReload((r) => !r)}
                  categoriasSugeridas={categoriasDisponibles}
                />
              </div>
            </div>
            
            {/* Footer con diseño moderno - solo información */}
            <div className="bg-gradient-to-r from-gray-50 via-gray-100 to-gray-50 border-t border-gray-200 px-8 py-4">
              <div className="flex items-center justify-center gap-3 text-sm text-gray-600">
                <div className="p-2 bg-blue-100 rounded-lg">
                  <svg className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <span className="font-medium">Tip:</span> Los campos marcados con <span className="text-red-500 font-bold">*</span> son obligatorios
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <ExportFormatDialog
        open={exportDialog.open}
        onOpenChange={(open) => {
          if (!open) {
            cerrarDialogoExportacion();
          }
        }}
        onSelectFormat={handleSeleccionFormatoExportacion}
        loadingFormat={exportingFormat}
        title={
          exportDialog.scope === "categoria"
            ? "Exportar categoría filtrada"
            : "Exportar catálogo de productos"
        }
        description="Elegí CSV o XLSX para descargar los productos con columnas separadas correctamente en Excel."
      />

      {/* Modal de Carga Masiva */}
      <Dialog open={openBulk} onOpenChange={setOpenBulk}>
        <DialogContent className="w-[95vw] max-w-[800px] max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>Importar Productos</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-4">
            {bulkStatus && (
              <div
                className={`p-3 rounded-lg flex items-center gap-2 text-sm ${
                  bulkStatus === "success"
                    ? "bg-green-50 text-green-800 border border-green-200"
                    : "bg-red-50 text-red-800 border border-red-200"
                }`}
              >
                {bulkStatus === "success" ? (
                  <CheckCircle className="w-4 h-4" />
                ) : (
                  <AlertCircle className="w-4 h-4" />
                )}
                {bulkMessage}
              </div>
            )}

            {/* Barra de progreso */}
            {bulkLoading && bulkProgress.total > 0 && (
              <div className="bg-blue-50 p-3 rounded-lg">
                <div className="flex justify-between text-sm mb-2">
                  <span>Procesando productos...</span>
                  <span>
                    {bulkProgress.current} / {bulkProgress.total}
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        (bulkProgress.current / bulkProgress.total) * 100
                      }%`,
                    }}
                  ></div>
                </div>
              </div>
            )}

            <div>
              <label className="font-semibold text-sm mb-2 block">
                Archivo Excel/CSV
              </label>
              <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center">
                <FileSpreadsheet className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) => setBulkFile(e.target.files[0])}
                  className="hidden"
                  id="file-upload"
                  disabled={bulkLoading}
                />
                <label
                  htmlFor="file-upload"
                  className="cursor-pointer bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Seleccionar archivo CSV
                </label>
                {bulkFile && (
                  <div className="mt-4 p-3 bg-green-50 rounded-lg flex items-center gap-2">
                    <svg className="w-5 h-5 text-green-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p className="text-sm text-green-800">
                      Archivo seleccionado: <strong>{bulkFile.name}</strong>
                    </p>
                  </div>
                )}
                <p className="text-sm text-gray-500 mt-2">
                  Formato soportado: CSV (guarda tu Excel como CSV)
                </p>
                <button
                  type="button"
                  onClick={downloadExampleCSV}
                  className="mt-4 text-sm text-blue-600 hover:text-blue-800 underline flex items-center gap-1.5 mx-auto"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Descargar ejemplo CSV
                </button>
              </div>
            </div>

            <div className="bg-yellow-50 p-3 rounded-lg border border-yellow-200">
              <div className="flex items-center gap-2 mb-2">
                <svg className="w-5 h-5 text-yellow-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-1.96-1.333-2.732 0L3.732 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <h4 className="font-semibold text-yellow-800">
                  Instrucciones:
                </h4>
              </div>
              <ul className="text-sm text-yellow-700 space-y-1">
                <li>• Requiere: código, nombre y categoría</li>
                <li>• Todos los campos obligatorios deben estar presentes</li>
                <li>• El campo &quot;precioVenta&quot; es obligatorio y no puede ser negativo</li>
                <li>• Se agregarán automáticamente las fechas de creación</li>
                <li>• Si no viene &quot;unidadMedida&quot;, se usa &quot;Unidad&quot;</li>
                <li>• El archivo debe tener encabezados en la primera fila</li>
                <li>• Los campos numéricos se convertirán automáticamente</li>
                <li>• Se ignorarán las filas vacías</li>
                <li>• Guarda tu archivo Excel como CSV antes de subirlo</li>
                <li>
                  • Asegúrate de que las columnas coincidan con el formato
                  esperado
                </li>
              </ul>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpenBulk(false)}
              disabled={bulkLoading}
            >
              Cancelar
            </Button>
            <Button
              variant="default"
              onClick={handleBulkUpload}
              disabled={bulkLoading || !bulkFile}
            >
              {bulkLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Procesando...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4 mr-2" />
                  Cargar Productos
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Carga Masiva Ferretería */}
      <Dialog open={openBulkFerreteria} onOpenChange={setOpenBulkFerreteria}>
        <DialogContent className="w-[95vw] max-w-[800px] max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>Importar Plantilla</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-4">
            {bulkStatusFerreteria && (
              <div
                className={`p-3 rounded-lg flex items-center gap-2 text-sm ${
                  bulkStatusFerreteria === "success"
                    ? "bg-green-50 text-green-800 border border-green-200"
                    : "bg-red-50 text-red-800 border border-red-200"
                }`}
              >
                {bulkStatusFerreteria === "success" ? (
                  <CheckCircle className="w-4 h-4" />
                ) : (
                  <AlertCircle className="w-4 h-4" />
                )}
                {bulkMessageFerreteria}
              </div>
            )}

            {/* Barra de progreso */}
            {bulkLoadingFerreteria && bulkProgressFerreteria.total > 0 && (
              <div className="bg-blue-50 p-3 rounded-lg">
                <div className="flex justify-between text-sm mb-2">
                  <span>Procesando productos...</span>
                  <span>
                    {bulkProgressFerreteria.current} /{" "}
                    {bulkProgressFerreteria.total}
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        (bulkProgressFerreteria.current /
                          bulkProgressFerreteria.total) *
                        100
                      }%`,
                    }}
                  ></div>
                </div>
              </div>
            )}

            <div>
              <label className="font-semibold text-sm mb-2 block">
                Archivo Excel/CSV
              </label>
              <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center">
                <FileSpreadsheet className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) => setBulkFileFerreteria(e.target.files[0])}
                  className="hidden"
                  id="file-upload-ferreteria"
                  disabled={bulkLoadingFerreteria}
                />
                <label
                  htmlFor="file-upload-ferreteria"
                  className="cursor-pointer bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Seleccionar archivo CSV
                </label>
                {bulkFileFerreteria && (
                  <div className="mt-4 p-3 bg-green-50 rounded-lg flex items-center gap-2">
                    <svg className="w-5 h-5 text-green-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p className="text-sm text-green-800">
                      Archivo seleccionado:{" "}
                      <strong>{bulkFileFerreteria.name}</strong>
                    </p>
                  </div>
                )}
                <p className="text-sm text-gray-500 mt-2">
                  Formato soportado: CSV (guarda tu Excel como CSV)
                </p>
                <button
                  type="button"
                  onClick={downloadExampleCSVFerreteria}
                  className="mt-4 text-sm text-blue-600 hover:text-blue-800 underline flex items-center gap-1.5 mx-auto"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Descargar ejemplo CSV
                </button>
              </div>
            </div>

            <div className="bg-yellow-50 p-3 rounded-lg border border-yellow-200">
              <div className="flex items-center gap-2 mb-2">
                <svg className="w-5 h-5 text-yellow-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-1.96-1.333-2.732 0L3.732 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <h4 className="font-semibold text-yellow-800">
                  Instrucciones:
                </h4>
              </div>
              <ul className="text-sm text-yellow-700 space-y-1">
                <li>• <strong>Campos obligatorios:</strong> codigo, nombre, descripcion, categoria, subCategoria, unidadMedida, proveedor, stockMinimo, valorCompra, valorVenta, estado</li>
                <li>• <strong>Campos opcionales:</strong> stock (si no se proporciona, se establecerá en 0), estadoTienda</li>
                <li>• El campo &quot;estadoTienda&quot; debe ser &quot;Activo&quot; o &quot;Inactivo&quot;. Si no se proporciona, se establecerá por defecto como &quot;Inactivo&quot;</li>
                <li>• El campo &quot;stockMinimo&quot; debe ser un número positivo</li>
                <li>
                  • El campo &quot;valorCompra&quot; y &quot;valorVenta&quot; deben ser números
                  positivos
                </li>
                <li>• El campo &quot;stock&quot; es opcional y <strong>puede ser negativo</strong> (útil para registrar deuda o faltante de inventario)</li>
                <li>• El campo &quot;proveedor&quot; es obligatorio</li>
                <li>• Se agregarán automáticamente las fechas de creación</li>
                <li>• El archivo debe tener encabezados en la primera fila</li>
                <li>• <strong>Las descripciones pueden tener múltiples líneas</strong> dentro de comillas</li>
                <li>• Los campos numéricos se convertirán automáticamente</li>
                <li>• Se ignorarán las filas vacías</li>
                <li>• Guarda tu archivo Excel como CSV antes de subirlo</li>
                <li>
                  • Asegúrate de que las columnas coincidan con el formato
                  esperado
                </li>
              </ul>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpenBulkFerreteria(false)}
              disabled={bulkLoadingFerreteria}
            >
              Cancelar
            </Button>
            <Button
              variant="default"
              onClick={handleBulkUploadFerreteria}
              disabled={bulkLoadingFerreteria || !bulkFileFerreteria}
            >
              {bulkLoadingFerreteria ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Procesando...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4 mr-2" />
                  Cargar Productos
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Carga Masiva Obras */}
      <Dialog open={openBulkObras} onOpenChange={setOpenBulkObras}>
        <DialogContent className="w-[95vw] max-w-[800px] max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>Importar Obras</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-4">
            {bulkStatusObras && (
              <div
                className={`p-3 rounded-lg flex items-center gap-2 text-sm ${
                  bulkStatusObras === "success"
                    ? "bg-green-50 text-green-800 border border-green-200"
                    : "bg-red-50 text-red-800 border border-red-200"
                }`}
              >
                {bulkStatusObras === "success" ? (
                  <CheckCircle className="w-4 h-4" />
                ) : (
                  <AlertCircle className="w-4 h-4" />
                )}
                {bulkMessageObras}
              </div>
            )}

            {/* Barra de progreso */}
            {bulkLoadingObras && bulkProgressObras.total > 0 && (
              <div className="bg-blue-50 p-3 rounded-lg">
                <div className="flex justify-between text-sm mb-2">
                  <span>Procesando productos...</span>
                  <span>
                    {bulkProgressObras.current} /{" "}
                    {bulkProgressObras.total}
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        (bulkProgressObras.current /
                          bulkProgressObras.total) *
                        100
                      }%`,
                    }}
                  ></div>
                </div>
              </div>
            )}

            <div>
              <label className="font-semibold text-sm mb-2 block">
                Archivo Excel/CSV
              </label>
              <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center">
                <FileSpreadsheet className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) => setBulkFileObras(e.target.files[0])}
                  className="hidden"
                  id="file-upload-obras"
                  disabled={bulkLoadingObras}
                />
                <label
                  htmlFor="file-upload-obras"
                  className="cursor-pointer bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Seleccionar archivo CSV
                </label>
                {bulkFileObras && (
                  <div className="mt-4 p-3 bg-green-50 rounded-lg flex items-center gap-2">
                    <svg className="w-5 h-5 text-green-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p className="text-sm text-green-800">
                      Archivo seleccionado:{" "}
                      <strong>{bulkFileObras.name}</strong>
                    </p>
                  </div>
                )}
                <p className="text-sm text-gray-500 mt-2">
                  Formato soportado: CSV (guarda tu Excel como CSV)
                </p>
                <button
                  type="button"
                  onClick={downloadExampleCSVObras}
                  className="mt-4 text-sm text-blue-600 hover:text-blue-800 underline flex items-center gap-1.5 mx-auto"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Descargar ejemplo CSV
                </button>
              </div>
            </div>

            <div className="bg-yellow-50 p-3 rounded-lg border border-yellow-200">
              <div className="flex items-center gap-2 mb-2">
                <svg className="w-5 h-5 text-yellow-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <h4 className="font-semibold text-yellow-800">
                  Formato requerido para Obras:
                </h4>
              </div>
              <ul className="text-sm text-yellow-700 space-y-1">
                <li>• <strong>codigo</strong>: Código único del producto</li>
                <li>• <strong>nombre</strong>: Nombre del producto</li>
                <li>• <strong>descripcion</strong>: Descripción del producto</li>
                <li>• <strong>categoria</strong>: Categoría del producto</li>
                <li>• <strong>subCategoria</strong>: Subcategoría del producto</li>
                <li>• <strong>estado</strong>: Estado del producto (Activo/Inactivo)</li>
                <li>• <strong>unidad</strong>: Cantidad de unidades</li>
                <li>• <strong>stockMinimo</strong>: Stock mínimo requerido</li>
                <li>• <strong>unidadMedida</strong>: Unidad de medida (M2, etc.)</li>
                <li>• <strong>valorVenta</strong>: Precio de venta</li>
              </ul>
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setOpenBulkObras(false)}
                disabled={bulkLoadingObras}
              >
                Cancelar
              </Button>
              <Button
                onClick={handleBulkUploadObras}
                disabled={!bulkFileObras || bulkLoadingObras}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {bulkLoadingObras ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Cargando Productos
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4 mr-2" />
                    Cargar Productos
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>



      {/* Modal de Edición Masiva */}
      <Dialog open={bulkEditModalOpen} onOpenChange={setBulkEditModalOpen}>
        <DialogContent className="w-[95vw] max-w-[600px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-blue-600">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
              Edición Masiva de Productos
            </DialogTitle>
          </DialogHeader>
          
          <div className="py-4">
            {/* Información de productos seleccionados */}
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
              <div className="flex items-center gap-2 mb-2">
                <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="font-semibold text-blue-800">Productos Seleccionados</span>
              </div>
              <p className="text-blue-700">
                Se editarán <strong>{selectedProducts.length}</strong> producto(s) seleccionado(s).
                Los cambios se aplicarán a todos los productos de la selección.
              </p>
            </div>

            {/* Formulario de edición masiva */}
            <div className="space-y-6">
              {/* Campo Estado */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">
                  Estado de los Productos
                </label>
                <select
                  value={bulkEditForm.estado}
                  onChange={(e) => setBulkEditForm(prev => ({ ...prev, estado: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">No cambiar estado</option>
                  <option value="Activo">Activo</option>
                  <option value="Inactivo">Inactivo</option>
                  <option value="Descontinuado">Descontinuado</option>
                </select>
                <p className="text-xs text-gray-500">
                  Selecciona un nuevo estado para todos los productos o déjalo vacío para no modificar
                </p>
              </div>

              {/* Campo Tienda */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">
                  Estado de Tienda
                </label>
                <select
                  value={bulkEditForm.estadoTienda}
                  onChange={(e) => setBulkEditForm(prev => ({ ...prev, estadoTienda: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">No cambiar estado de tienda</option>
                  <option value="Activo">Activo</option>
                  <option value="Inactivo">Inactivo</option>
                </select>
                <p className="text-xs text-gray-500">
                  Selecciona un nuevo estado de tienda para todos los productos o déjalo vacío para no modificar
                </p>
              </div>

              {/* Campo Unidad de Medida */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">
                  Unidad de Medida
                </label>
                <div className="flex gap-2">
                  <select
                    value={bulkEditForm.unidadMedida}
                    onChange={(e) => setBulkEditForm(prev => ({ ...prev, unidadMedida: e.target.value }))}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">No cambiar unidad de medida</option>
                    {unidadesMedida.map((unidad) => (
                      <option key={unidad} value={unidad}>
                        {unidad}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowAddUnidadMedida(true)}
                    className="px-3"
                  >
                    +
                  </Button>
                </div>
                {showAddUnidadMedida && (
                  <div className="flex gap-2 mt-2">
                    <Input
                      value={newValue}
                      onChange={(e) => setNewValue(e.target.value)}
                      placeholder="Nueva unidad de medida"
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleAddNewValue('unidadMedida', newValue)}
                    >
                      Agregar
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setShowAddUnidadMedida(false);
                        setNewValue("");
                      }}
                    >
                      Cancelar
                    </Button>
                  </div>
                )}
                <p className="text-xs text-gray-500">
                  Selecciona una nueva unidad de medida para todos los productos o déjalo vacío para no modificar
                </p>
              </div>

              {/* Mensaje de estado */}
              {bulkEditMessage && (
                <div className={`p-3 rounded-lg text-sm ${
                  bulkEditMessage.startsWith("Error")
                    ? "bg-red-50 text-red-800 border border-red-200"
                    : "bg-green-50 text-green-800 border border-green-200"
                }`}>
                  {bulkEditMessage}
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => setBulkEditModalOpen(false)}
              disabled={bulkEditLoading}
            >
              Cancelar
            </Button>
            <Button
              variant="default"
              onClick={handleBulkEdit}
              disabled={bulkEditLoading}
              className="bg-blue-600 hover:bg-blue-700"
            >
              {bulkEditLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Actualizando...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                  Actualizar Productos
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de confirmación de borrado */}
      <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
        <DialogContent className="w-[95vw] max-w-[500px]">
          <DialogHeader>
                          <DialogTitle className="flex items-center gap-2 text-red-600">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
                </svg>
                Confirmar Borrado
              </DialogTitle>
          </DialogHeader>
          
          <div className="py-4">
                            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
                  <div className="flex items-center gap-2 mb-2">
                    <svg className="w-5 h-5 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
                    </svg>
                    <span className="font-semibold text-red-800">¡Atención!</span>
                  </div>
              <p className="text-red-700">
                Estás a punto de eliminar <strong>{selectedProducts.length}</strong> producto(s) de forma permanente.
                Esta acción no se puede deshacer.
              </p>
            </div>
            
            {deleteMessage && (
              <div className={`p-3 rounded-lg text-sm mb-4 ${
                deleteMessage.startsWith("Error")
                  ? "bg-red-50 text-red-800 border border-red-200"
                  : "bg-green-50 text-green-800 border border-green-200"
              }`}>
                {deleteMessage}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => setDeleteModalOpen(false)}
              disabled={deleteLoading}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteSelected}
              disabled={deleteLoading}
              className="bg-red-600 hover:bg-red-700"
            >
              {deleteLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Eliminando...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  Eliminar Productos
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de confirmación para Drag & Drop de imágenes */}
      <DragDropImageModal
        isOpen={dragDropModalOpen}
        onClose={handleCloseImageModal}
        onConfirm={handleConfirmImageUpload}
        imagePreview={Array.isArray(draggedImage) ? draggedImage : draggedImage?.preview}
        fileName={draggedImage?.name}
        producto={targetProduct}
        uploading={uploadingImage}
        uploadProgress={uploadProgress}
      />

      {/* Notificación Toast */}
      <ToastNotification
        type={toastType}
        message={toastMessage}
        isVisible={toastVisible}
        onClose={() => setToastVisible(false)}
      />
    </div>
  );
};

export default ProductosPage;
