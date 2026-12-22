import type { ReactElement, ReactNode } from 'react'

/** Tarjeta de una sección de Configuración. */
export function SettingsCard({
  title,
  description,
  children
}: Readonly<{ title: string; description: string; children: ReactNode }>): ReactElement {
  return (
    <section className="rounded-2xl border border-border bg-card px-6 py-5">
      <h2 className="text-xl font-bold text-foreground">{title}</h2>
      <p className="mt-1 mb-5 text-base text-muted-foreground">{description}</p>
      {children}
    </section>
  )
}
