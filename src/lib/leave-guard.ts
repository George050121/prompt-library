// A page with unsaved changes (the prompt editor) asks before the app leaves
// it. The editor catches links itself; keyboard shortcuts and the command
// palette, which navigate in code, ask through here.

type Guard = () => boolean;

let current: Guard | null = null;

/** Sets the question to ask before leaving. Returns a function that removes it. */
export function setLeaveGuard(guard: Guard): () => void {
  current = guard;
  return () => {
    if (current === guard) current = null;
  };
}

/** Whether it's fine to leave the page: true unless the user says to stay. */
export function confirmLeave(): boolean {
  return current ? current() : true;
}
