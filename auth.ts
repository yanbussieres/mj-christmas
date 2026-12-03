import { APIError } from "better-auth/api";
import { admin } from "better-auth/plugins";
import { defineAuth } from "void/auth";
import { isAllowedEmail } from "./server/auth-policy";

export default defineAuth(({ defaults, env }) => ({
  ...defaults,
  appName: "Le camping à MJ",
  emailAndPassword: {
    ...defaults.emailAndPassword,
    enabled: true,
    disableSignUp: true,
    requireEmailVerification: true,
    minPasswordLength: 12,
    revokeSessionsOnPasswordReset: true,
    async sendResetPassword({ user, url }) {
      if (!isAllowedEmail(user.email, env)) return;
      const { sendEmail } = await import("void/email");
      const result = await sendEmail({
        to: user.email,
        subject: "Ton accès au camping à MJ",
        text: [
          `Salut ${user.name}!`,
          "",
          "Voici ton lien personnel pour choisir ou réinitialiser ton mot de passe :",
          url,
          "",
          "Ce lien est temporaire et ne peut servir qu’une fois. Ne le partage pas.",
          "Si tu n’as pas demandé ce changement, tu peux ignorer ce courriel.",
          "",
          "Le camping à MJ · https://camping.christmas",
        ].join("\n"),
      });
      if (!result.ok)
        throw new APIError("SERVICE_UNAVAILABLE", {
          message: "Le courriel n’a pas pu être confirmé. Réessaie dans un moment.",
        });
    },
  },
  user: {
    ...defaults.user,
    changeEmail: { enabled: false },
  },
  plugins: [...(defaults.plugins ?? []), admin()],
  databaseHooks: {
    ...defaults.databaseHooks,
    session: {
      ...defaults.databaseHooks?.session,
      delete: {
        ...defaults.databaseHooks?.session?.delete,
        after: async (session) => {
          const { getRoom } = await import("void/ws/server");
          await Promise.all([
            getRoom("/chat").actions.revokeSession(session.id, 4001),
            getRoom("/checkers").actions.revokeSession(session.id, 4001),
          ]);
        },
      },
    },
    user: {
      ...defaults.databaseHooks?.user,
      create: {
        ...defaults.databaseHooks?.user?.create,
        before: async (user) => {
          if (!isAllowedEmail(user.email, env)) {
            throw new APIError("FORBIDDEN", { message: "Ce site est réservé à MJ et Yan." });
          }
          return { data: user };
        },
      },
      update: {
        ...defaults.databaseHooks?.user?.update,
        before: async (user) => {
          if (user.email && !isAllowedEmail(user.email, env)) {
            throw new APIError("FORBIDDEN", { message: "Cette adresse n’est pas autorisée." });
          }
          return { data: user };
        },
      },
    },
  },
}));
