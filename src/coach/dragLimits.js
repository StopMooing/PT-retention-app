// Drag modifiers: rows only move up and down, and never past the list's own edges.
export function restrictToVerticalAxis({ transform }) {
  return { ...transform, x: 0 }
}

export function restrictToParentElement({ transform, draggingNodeRect, containerNodeRect }) {
  if (!draggingNodeRect || !containerNodeRect) return transform
  const minY = containerNodeRect.top - draggingNodeRect.top
  const maxY = containerNodeRect.bottom - draggingNodeRect.bottom
  return { ...transform, y: Math.min(Math.max(transform.y, minY), maxY) }
}
