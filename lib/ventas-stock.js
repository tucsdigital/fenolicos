import {
  collection,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";

const MANUAL_ID_PREFIXES = ["manual-", "ejemplo-", "custom-"];

const toNumber = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const getLinePrice = (line = {}) =>
  toNumber(
    line.precio ??
      line.precioVenta ??
      line.valorVenta ??
      line.precioPorPie ??
      line.precioUnidad ??
      0
  );

const isManualLine = (line = {}) => {
  if (!line) return true;
  if (line._esManual) return true;
  const id = String(line.id || "").trim();
  if (!id) return true;
  return MANUAL_ID_PREFIXES.some((prefix) => id.startsWith(prefix));
};

const aggregateLines = (lines = []) => {
  const map = new Map();
  for (const line of lines) {
    if (isManualLine(line)) continue;
    const id = String(line.id || "").trim();
    if (!id) continue;
    const cantidad = Math.abs(toNumber(line.cantidad));
    if (!cantidad) continue;
    const prev = map.get(id) || {
      productoId: id,
      cantidad: 0,
      precioUnitario: 0,
      productoNombre: "",
    };
    prev.cantidad += cantidad;
    const precioLinea = getLinePrice(line);
    if (precioLinea > 0) prev.precioUnitario = precioLinea;
    if (!prev.productoNombre && line.nombre) prev.productoNombre = String(line.nombre);
    map.set(id, prev);
  }
  return map;
};

export function computeVentaStockDeltas({ previousLines = [], nextLines = [] }) {
  const prevMap = aggregateLines(previousLines);
  const nextMap = aggregateLines(nextLines);
  const ids = new Set([...prevMap.keys(), ...nextMap.keys()]);
  const deltas = [];

  for (const id of ids) {
    const prev = prevMap.get(id);
    const next = nextMap.get(id);
    const prevQty = prev?.cantidad || 0;
    const nextQty = next?.cantidad || 0;
    const deltaQty = nextQty - prevQty;
    if (!deltaQty) continue;
    deltas.push({
      productoId: id,
      deltaQty,
      precioUnitario:
        next?.precioUnitario ||
        prev?.precioUnitario ||
        0,
      productoNombre: next?.productoNombre || prev?.productoNombre || "",
      cantidadAnterior: prevQty,
      cantidadNueva: nextQty,
    });
  }

  return deltas;
}

export async function validateVentaStockProducts({ db, lines = [] }) {
  const agg = aggregateLines(lines);
  const ids = Array.from(agg.keys());
  if (!ids.length) return { missingProducts: [] };

  const snaps = await Promise.all(
    ids.map(async (id) => ({ id, snap: await getDoc(doc(db, "productos", id)) }))
  );

  const missingProducts = snaps
    .filter((entry) => !entry.snap.exists())
    .map((entry) => ({
      productoId: entry.id,
      productoNombre: agg.get(entry.id)?.productoNombre || "",
    }));

  return { missingProducts };
}

export async function applyVentaStockDeltas({
  db,
  deltas = [],
  referencia,
  referenciaId,
  numeroPedido,
  usuario,
  observacionesSalida = "Salida por venta",
  observacionesEntrada = "Reposición por edición de venta",
  strict = true,
}) {
  const cleanDeltas = (deltas || []).filter(
    (d) => d?.productoId && Number.isFinite(Number(d?.deltaQty)) && Number(d.deltaQty) !== 0
  );
  if (!cleanDeltas.length) {
    return { appliedCount: 0, missingProducts: [] };
  }

  const uniqueIds = Array.from(new Set(cleanDeltas.map((d) => d.productoId)));
  const missingProducts = [];
  let appliedCount = 0;

  await runTransaction(db, async (tx) => {
    const productoMap = new Map();
    for (const id of uniqueIds) {
      const ref = doc(db, "productos", id);
      const snap = await tx.get(ref);
      productoMap.set(id, { ref, snap });
    }

    for (const delta of cleanDeltas) {
      const entry = productoMap.get(delta.productoId);
      if (!entry?.snap?.exists()) {
        missingProducts.push({
          productoId: delta.productoId,
          productoNombre: delta.productoNombre || "",
        });
      }
    }

    if (strict && missingProducts.length > 0) {
      const detalle = missingProducts
        .map((p) => p.productoNombre || p.productoId)
        .slice(0, 5)
        .join(", ");
      throw new Error(
        `No se pudo sincronizar stock. Productos inexistentes en catálogo: ${detalle}${
          missingProducts.length > 5 ? ", ..." : ""
        }`
      );
    }

    const stockActualMap = new Map();
    for (const delta of cleanDeltas) {
      const entry = productoMap.get(delta.productoId);
      if (!entry?.snap?.exists()) continue;
      const productoData = entry.snap.data() || {};
      const cantidad = Math.abs(toNumber(delta.deltaQty));
      if (!cantidad) continue;

      const isSalida = Number(delta.deltaQty) > 0;
      const stockDelta = isSalida ? -cantidad : cantidad;
      const stockActualBase = stockActualMap.has(delta.productoId)
        ? stockActualMap.get(delta.productoId)
        : toNumber(productoData.stock);
      // Política operativa: permitir stock libre (incluye negativos).
      const stockDespues = stockActualBase + stockDelta;

      tx.update(entry.ref, {
        stock: stockDespues,
        fechaActualizacion: serverTimestamp(),
      });

      const movRef = doc(collection(db, "movimientos"));
      tx.set(movRef, {
        productoId: delta.productoId,
        tipo: isSalida ? "salida" : "entrada",
        cantidad,
        usuario: usuario || "Sistema",
        fecha: serverTimestamp(),
        referencia: referencia || "venta",
        referenciaId: referenciaId || null,
        observaciones: isSalida ? observacionesSalida : observacionesEntrada,
        productoNombre: delta.productoNombre || productoData?.nombre || "",
        numeroPedido: numeroPedido || null,
        importeProducto: cantidad * Math.abs(toNumber(delta.precioUnitario)),
        stockDelta,
        stockAntes: stockActualBase,
        stockDespues,
        stockActualProducto: stockDespues,
        origen: "venta_stock_sync",
        cantidadAnterior: toNumber(delta.cantidadAnterior),
        cantidadNueva: toNumber(delta.cantidadNueva),
      });

      stockActualMap.set(delta.productoId, stockDespues);
      appliedCount += 1;
    }
  });

  return { appliedCount, missingProducts };
}
