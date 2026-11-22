import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/lib/auth";

// Better Auth's endpoints: sign-in, the GitHub callback, sign-out, session and so on.
export const { GET, POST } = toNextJsHandler(auth);
