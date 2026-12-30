/** What went wrong, in the words of whatever was thrown: an Error's message, or the thing itself as text. */
export function reasonOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}
