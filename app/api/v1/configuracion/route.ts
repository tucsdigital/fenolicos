import { endpoint } from "@/lib/api/http";
import { comercializacion, iva } from "@/lib/api/precios";
export { OPTIONS } from "@/lib/api/http";
export const dynamic = "force-dynamic";
export const GET = endpoint(() => ({ ...comercializacion, iva, maxItems: 50, maxCantidad: 10000, maxPagina: 100 }));
