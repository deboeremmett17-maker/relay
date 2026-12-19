import { NextResponse } from "next/server";
import { connectMode, getProvider } from "@/lib/platforms";
import { PLATFORM_IDS } from "@/lib/platforms/meta";
import { listAccountDTOs } from "@/lib/repo";

export async function GET() {
  const accounts = listAccountDTOs((p) => !!getProvider(p).refresh);
  const platforms = PLATFORM_IDS.map((id) => ({ id, mode: connectMode(id), scopes: getProvider(id).scopes }));
  return NextResponse.json({ accounts, platforms });
}
