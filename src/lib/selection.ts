// Selecting items in a list with checkboxes: one at a time, or a range with
// Shift, like a file manager.

/**
 * The selection after clicking the checkbox at `index`. With Shift held and an
 * earlier click (`anchor`), every item between the two takes the clicked
 * item's new state; otherwise only the clicked one changes.
 */
export function toggleSelection(
  ids: string[],
  selected: ReadonlySet<string>,
  index: number,
  { shift, anchor }: { shift: boolean; anchor: number | null },
): Set<string> {
  const id = ids[index];
  const next = new Set(selected);
  if (id === undefined) return next;
  const checked = !selected.has(id);
  const from = shift && anchor !== null ? Math.min(anchor, index) : index;
  const to = shift && anchor !== null ? Math.max(anchor, index) : index;
  for (const item of ids.slice(from, to + 1)) {
    if (checked) next.add(item);
    else next.delete(item);
  }
  return next;
}
