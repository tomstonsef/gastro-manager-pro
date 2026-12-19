import "server-only";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { canManageSlinavci } from "@/lib/slinavci-rules";
import { bearerToken, slinavacWebhookSecret, webhookSecretMatches } from "@/lib/slinavci-webhook";

export type SlinavacRequestAuth =
  | { kind: "session"; user: CurrentUser }
  | { kind: "webhook" }
  | { kind: "unauthenticated" }
  | { kind: "forbidden" };

export async function authenticateSlinavacRequest(request: Request, allowWebhookSecret = false): Promise<SlinavacRequestAuth> {
  const user = await getCurrentUser();
  if (user) {
    if (!canManageSlinavci(user.role)) return { kind: "forbidden" };
    return { kind: "session", user };
  }
  if (allowWebhookSecret) {
    const secret = slinavacWebhookSecret();
    const token = bearerToken(request.headers.get("authorization"));
    if (secret && webhookSecretMatches(token, secret)) return { kind: "webhook" };
  }
  return { kind: "unauthenticated" };
}
