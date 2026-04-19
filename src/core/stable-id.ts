// Stable ID rules per D17:
//   - Node element: <node.id> (verbatim)
//   - Bound text:   text:<node.id>
//   - Edge:         edge:<from>:<to>  (with :<n> collision suffix)

export function nodeElementId(nodeId: string): string {
  return nodeId;
}

export function boundTextId(nodeId: string): string {
  return `text:${nodeId}`;
}

export function edgeBaseId(from: string, to: string): string {
  return `edge:${from}:${to}`;
}

/**
 * Compute the next available edge ID given a set of existing IDs.
 * Returns `edge:<from>:<to>` when free, otherwise appends `:<n>` starting at 1.
 */
export function edgeIdWithCollisionSuffix(
  from: string,
  to: string,
  existing: Set<string>,
): string {
  const base = edgeBaseId(from, to);
  if (!existing.has(base)) return base;
  let n = 1;
  while (existing.has(`${base}:${n}`)) {
    n += 1;
  }
  return `${base}:${n}`;
}
