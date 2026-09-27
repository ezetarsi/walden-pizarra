/** Atajos a las secciones de la página (chips con ancla). */
export function JumpNav({ label, jumps }: { label: string; jumps: Array<{ href: string; label: string }> }) {
  return (
    <nav aria-label={label} className="-mx-4 mt-10 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex w-max items-center gap-1.5">
        {jumps.map((j) => (
          <li key={j.href}>
            <a
              href={j.href}
              className="inline-flex h-8 items-center whitespace-nowrap rounded-full border border-line bg-surface px-3 text-[13px] font-medium text-muted backdrop-blur transition-colors hover:border-line-strong hover:text-fg"
            >
              {j.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
