import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & {
      /** profiles.id in D1 */
      id: string;
      githubUsername: string;
      avatarUrl: string | null;
    };
  }
}

// next-auth v5 re-exports JWT from @auth/core — augment it there.
declare module "@auth/core/jwt" {
  interface JWT {
    uid: string;
    githubUsername: string;
    avatarUrl: string | null;
  }
}
