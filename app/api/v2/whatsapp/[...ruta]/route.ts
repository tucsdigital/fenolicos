import { responder } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(req: Request, { params }: { params: { ruta: string[] } }) {
  return responder(req, params.ruta);
}
export const POST = GET;
