import { collection, getDocsFromServer, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { catalogo, producto } from "./catalogo";

// Una sola consulta indexada por ventana, incluso con solicitudes concurrentes.
// Para el catálogo actual se filtra y pagina la proyección pública en memoria.
async function cargar() {
  const publicados = query(collection(db, "productos"), where("estadoTienda", "==", "Activo"));
  const snapshot = await getDocsFromServer(publicados);
  return catalogo(snapshot.docs.flatMap(doc => producto(doc.id, doc.data()) ?? []));
}

let cache: ReturnType<typeof cargar> | undefined;
let vence = 0;
export function leerCatalogo() {
  if (!cache || Date.now() >= vence) {
    vence = Date.now() + 30000;
    cache = cargar().catch(error => {
      cache = undefined;
      throw error;
    });
  }
  return cache;
}
