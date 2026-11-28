import { auth } from "@/auth";

/** Signed-in user's profile id for Route Handlers, or null when signed out. */
export async function getSessionUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}
