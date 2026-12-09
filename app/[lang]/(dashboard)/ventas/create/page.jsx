"use client";
import React, { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useParams } from "next/navigation";
import { addDoc, collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/provider/auth.provider";
import {
  applyVentaStockDeltas,
  computeVentaStockDeltas,
  validateVentaStockProducts,
} from "@/lib/ventas-stock";

const FormularioVentaPresupuesto = dynamic(
  () => import("@/components/ventas/FormularioVentaPresupuesto").then((m) => ({ default: m.FormularioVentaPresupuesto })),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center min-h-[400px] rounded-2xl bg-default-100/50 animate-pulse" aria-hidden />
    ),
  }
);

const getNextVentaNumber = async () => {
  const snap = await getDocs(collection(db, "ventas"));
  let maxNum = 0;
  snap.docs.forEach((docSnap) => {
    const data = docSnap.data();
    if (data.numeroPedido && data.numeroPedido.startsWith("VENTA-")) {
      const num = parseInt(data.numeroPedido.replace("VENTA-", ""), 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  });
  return `VENTA-${String(maxNum + 1).padStart(5, "0")}`;
};

export default function CreateVentaPage() {
  const router = useRouter();
  const params = useParams();
  const { lang } = params;
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (formData) => {
    setLoading(true);
    try {
      const numeroPedido = await getNextVentaNumber();
      const venta = {
        ...formData,
        numeroPedido,
        fechaCreacion: new Date().toISOString(),
        vendedor: user?.email || "Usuario no identificado",
        tipo: "venta",
      };
      const cleanVenta = JSON.parse(
        JSON.stringify(venta, (k, v) => (v === undefined ? undefined : v))
      );
      const { missingProducts } = await validateVentaStockProducts({
        db,
        lines: cleanVenta.productos,
      });
      if (missingProducts.length > 0) {
        const detalle = missingProducts
          .map((p) => p.productoNombre || p.productoId)
          .slice(0, 5)
          .join(", ");
        throw new Error(
          `No se pudo crear la venta. Hay productos inexistentes en catálogo: ${detalle}${
            missingProducts.length > 5 ? ", ..." : ""
          }`
        );
      }
      const docRef = await addDoc(collection(db, "ventas"), cleanVenta);
      const deltas = computeVentaStockDeltas({
        previousLines: [],
        nextLines: cleanVenta.productos,
      });
      await applyVentaStockDeltas({
        db,
        deltas,
        referencia: "venta",
        referenciaId: docRef.id,
        numeroPedido,
        usuario: user?.email || "Sistema",
        observacionesSalida: "Salida por venta",
      });

      // Crear envío si corresponde
      if (cleanVenta.tipoEnvio) {
        const direccionResuelta =
          cleanVenta.tipoEnvio !== "retiro_local"
            ? cleanVenta.usarDireccionCliente === false
              ? cleanVenta.direccionEnvio
              : cleanVenta.cliente?.direccion
            : undefined;
        const localidadResuelta =
          cleanVenta.tipoEnvio !== "retiro_local"
            ? cleanVenta.usarDireccionCliente === false
              ? cleanVenta.localidadEnvio
              : cleanVenta.cliente?.localidad
            : undefined;
        const envio = {
          ventaId: docRef.id,
          clienteId: cleanVenta.clienteId,
          cliente: cleanVenta.cliente,
          fechaCreacion: new Date().toISOString(),
          fechaEntrega: cleanVenta.fechaEntrega,
          rangoHorario: cleanVenta.rangoHorario,
          estado: "pendiente",
          vendedor: user?.email || "Usuario no identificado",
          direccionEnvio: direccionResuelta,
          localidadEnvio: localidadResuelta,
          tipoEnvio: cleanVenta.tipoEnvio,
          costoEnvio: parseFloat(cleanVenta.costoEnvio) || 0,
          numeroFactura: cleanVenta.numeroFactura,
          numeroRemito: cleanVenta.numeroRemito,
          numeroPedido: cleanVenta.numeroPedido,
          totalVenta: cleanVenta.total,
          productos: cleanVenta.productos,
          cantidadTotal: cleanVenta.productos.reduce((acc, p) => acc + p.cantidad, 0),
          historialEstados: [
            {
              estado: "pendiente",
              fecha: new Date().toISOString(),
              comentario: "Envío creado automáticamente desde la venta",
            },
          ],
          observaciones: cleanVenta.observaciones,
          instruccionesEspeciales: "",
          fechaActualizacion: new Date().toISOString(),
          creadoPor: "sistema",
        };
        const cleanEnvio = Object.fromEntries(
          Object.entries(envio).filter(([_, v]) => v !== undefined)
        );
        await addDoc(collection(db, "envios"), cleanEnvio);
      }

      router.push(`/${lang}/ventas/${docRef.id}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="py-6">
      <FormularioVentaPresupuesto tipo="venta" onClose={() => {}} onSubmit={handleSubmit} />
    </div>
  );
}
