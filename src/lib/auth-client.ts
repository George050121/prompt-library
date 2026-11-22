import { createAuthClient } from "better-auth/react";

// Browser-side Better Auth client, used for sign-in and sign-out buttons.
// Never call it from server code; use `@/lib/session` there instead.
export const authClient = createAuthClient();
