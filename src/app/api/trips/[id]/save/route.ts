import { handleSave } from "@/app/trips/save-http";
import { getCurrentUser } from "@/lib/session";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return handleSave(request, (await params).id, getCurrentUser);
}
