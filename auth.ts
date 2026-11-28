import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/**
 * GitHub sign-in with stateless JWT sessions. The only server-side state is
 * the `profiles` row, upserted on sign-in and keyed by GitHub's numeric id, so
 * a username change on GitHub updates the row instead of creating a new user.
 *
 * Env: AUTH_SECRET, AUTH_GITHUB_ID, AUTH_GITHUB_SECRET (Worker secrets in prod,
 * .env.local in dev). The config is built lazily so it reads env per request —
 * on Workers, secrets aren't in process.env at module-evaluation time.
 */
export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  providers: [GitHub],
  session: { strategy: "jwt" },
  trustHost: true,
  callbacks: {
    async jwt({ token, account, profile }) {
      if (account?.provider !== "github" || !profile) return token;
      const githubId = Number(profile.id);
      const githubUsername = String(profile.login ?? "");
      const avatarUrl = typeof profile.avatar_url === "string" ? profile.avatar_url : null;

      const db = getDb();
      if (!db) throw new Error("Sign-in needs the D1 binding (DB) — none in this context");
      const [row] = await db
        .insert(schema.profiles)
        .values({ github_id: githubId, github_username: githubUsername, avatar_url: avatarUrl })
        .onConflictDoUpdate({
          target: schema.profiles.github_id,
          set: {
            github_username: githubUsername,
            avatar_url: avatarUrl,
            updated_at: sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
          },
        })
        .returning({ id: schema.profiles.id });

      token.uid = row.id;
      token.githubUsername = githubUsername;
      token.avatarUrl = avatarUrl;
      return token;
    },
    session({ session, token }) {
      session.user = {
        ...session.user,
        id: token.uid,
        githubUsername: token.githubUsername,
        avatarUrl: token.avatarUrl,
      };
      return session;
    },
  },
}));
