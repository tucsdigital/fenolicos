import { controladores } from "./controladores";
import { leerCatalogo } from "./repositorio";

export const api = controladores(leerCatalogo);
export { OPTIONS } from "./http";
