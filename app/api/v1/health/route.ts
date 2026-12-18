import { endpoint } from "@/lib/api/http";
export { OPTIONS } from "@/lib/api/http";
export const dynamic = "force-dynamic";
export const GET = endpoint(() => ({ estado: "OK" }));
