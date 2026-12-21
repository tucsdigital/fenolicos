import { collection, getDocsFromServer } from "firebase/firestore";
import { db } from "../firebase";
import { catalogo, producto } from "./catalogo";

// El catálogo general es independiente de los estados comerciales y de tienda.
// Para el catálogo actual se filtra y pagina la proyección pública en memoria.
async function cargar() {
  const snapshot = await getDocsFromServer(collection(db, "productos"));
  return catalogo(snapshot.docs.map(doc => producto(doc.id, doc.data())));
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
