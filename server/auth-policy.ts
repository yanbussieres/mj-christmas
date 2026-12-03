export function isAllowedEmail(
  email: string,
  accounts: { OWNER_EMAIL?: unknown; MJ_EMAIL?: unknown },
) {
  const normalized = email.trim().toLowerCase();
  return [accounts.OWNER_EMAIL, accounts.MJ_EMAIL].some(
    (allowed) => typeof allowed === "string" && allowed.toLowerCase() === normalized,
  );
}
