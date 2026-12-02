// Invite link paths, for the browser too (unlike ./invites, which makes and
// hashes the tokens on the server).

/** The path of an invite link, such as /join/abc…. */
export function invitePath(token: string): string {
  return `/join/${token}`;
}
