/** Base's mark: a disc whose lower half is its blue, and whose upper half sweeps from white round to that blue. */
export function BaseMark({ className = 'size-4' }: { className?: string }) {
  return <span aria-hidden="true" className={`shrink-0 rounded-full bg-[conic-gradient(from_270deg,#fff,#2151f5_180deg)] ${className}`} />
}
