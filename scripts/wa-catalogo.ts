import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { auditar, csv } from "../lib/whatsapp/auditoria";
import { configuracion, id, Registro } from "../lib/whatsapp/modelo";
import { hash } from "../lib/whatsapp/operaciones";

const [accion, origen, entrada, modo] = process.argv.slice(2);
const dir = resolve(process.env.WHATSAPP_DIR ?? "data/whatsapp");
const archivo = join(dir, "config.json");
const leer = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const escribir = (nombre: string, valor: unknown) => {
  const path = join(dir, nombre);
  const temporal = `${path}.${process.pid}.tmp`;
  writeFileSync(temporal, typeof valor === "string" ? valor : JSON.stringify(valor, null, 2), {
    mode: 0o600,
  });
  renameSync(temporal, path);
};
const fila = z.object({ id, datos: z.record(z.unknown()) });
async function fuenteAutorizada() {
  if (origen !== "--firestore") return leer(origen);
  const empresa = id.parse(process.env.WHATSAPP_EMPRESA);
  if (!process.env.FIREBASE_PROJECT_ID || process.env.WHATSAPP_LECTURA !== process.env.FIREBASE_PROJECT_ID)
    throw new Error("Se requiere autorización explícita del proyecto.");
  const { getAdminAuth } = await import("../lib/firebase-admin");
  const { getFirestore } = await import("firebase-admin/firestore");
  const db = getFirestore(getAdminAuth().app);
  try {
    const snapshot = await db.collection("productos").get();
    return {
      empresa,
      total: snapshot.size,
      productos: snapshot.docs.map((doc) => {
        const datos = doc.data();
        if (datos.stockActualizadoEl?.toDate)
          datos.stockActualizadoEl = datos.stockActualizadoEl.toDate().toISOString();
        return { id: doc.id, datos };
      }),
    };
  } finally {
    await db.terminate();
  }
}
async function main() {
  if (!["auditar", "importar", "revertir"].includes(accion) || !origen)
    throw new Error("Uso: wa:catalogo auditar|importar|revertir export.json [fichas.json|-] [--aplicar]");
  mkdirSync(dir, { recursive: true });
  const errores: string[] = [];
  const registros: Registro[] = [];
  const ids = new Set<string>();
  let total = 0,
    empresa = "";
  try {
    const fuente = z
      .object({ empresa: id, total: z.number().int().nonnegative(), productos: z.array(z.unknown()) })
      .parse(await fuenteAutorizada());
    empresa = fuente.empresa;
    total = fuente.total;
    for (let i = 0; i < fuente.productos.length; i++) {
      const raw = fuente.productos[i];
      const parsed = fila.safeParse(raw);
      if (!parsed.success || ids.has(parsed.data.id)) {
        errores.push(`Fila ${i + 1} inválida o ID repetido`);
        continue;
      }
      const { datos, id } = parsed.data;
      if ([datos.empresa, datos.empresaId].some((e) => e != null && e !== empresa)) {
        errores.push(`Fila ${i + 1} de otra empresa`);
        continue;
      }
      ids.add(id);
      registros.push({ id, datos, reservadas: null });
    }
  } catch {
    errores.push("No se pudo leer la exportación completa.");
  }
  const actual = configuracion.parse(
    existsSync(archivo) ? leer(archivo) : { empresa: empresa || "sin-fuente" },
  );
  if (empresa && empresa !== actual.empresa) throw new Error("Empresa incompatible");
  if (accion === "auditar") {
    const informe = auditar(registros, actual, total, errores);
    escribir("auditoria.json", informe);
    escribir("auditoria.csv", csv(informe));
    console.log({
      total,
      revisados: registros.length,
      parcial: informe.parcial,
      alertas: informe.alertas.length,
    });
    if (informe.parcial) process.exitCode = 2;
    return;
  }
  if (errores.length || total !== registros.length) throw new Error("Fuente parcial");
  const backup = accion === "revertir" ? leer(join(dir, "anterior.json")) : null;
  const propuesta = configuracion.parse(backup ? backup.config : leer(entrada));
  if (propuesta.empresa !== empresa || Object.keys(propuesta.aprobados).some((k) => !ids.has(k)))
    throw new Error("Empresa o referencia incorrecta");
  if (
    Object.values(propuesta.aprobados).some((f) =>
      [...(f.alternativas ?? []), ...(f.complementos ?? [])].some((k) => !ids.has(k)),
    )
  )
    throw new Error("Relación con ID inexistente");
  const antes = hash(actual),
    despues = hash(propuesta);
  if (antes === despues) {
    console.log("Sin cambios");
    return;
  }
  if (backup && backup.reemplazo !== antes) throw new Error("La configuración cambió después de importar");
  const registro = {
    accion,
    fecha: new Date().toISOString(),
    antes,
    despues,
    referencias: Object.keys(propuesta.aprobados),
  };
  console.log(modo === "--aplicar" ? "Aplicar" : "Simulación", registro);
  if (modo === "--aplicar") {
    if (!backup) escribir("anterior.json", { config: actual, reemplazo: despues });
    escribir(`cambio-${Date.now()}.json`, registro);
    escribir("config.json", propuesta);
  }
}
main().catch((e) => {
  console.error(e instanceof z.ZodError ? e.issues.map((i) => i.path) : e.message);
  process.exitCode = 1;
});
