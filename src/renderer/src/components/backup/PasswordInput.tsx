import { useState, type ReactElement } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from '@/components/ui/input'

/** Campo de contraseña con botón grande para ver lo que se escribe. */
export function PasswordInput({
  id,
  value,
  onChange,
  autoFocus,
  placeholder
}: Readonly<{
  id: string
  value: string
  onChange: (v: string) => void
  autoFocus?: boolean
  placeholder?: string
}>): ReactElement {
  const [show, setShow] = useState(false)
  return (
    <div className="flex gap-2">
      <Input
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 flex-1 text-lg"
        autoComplete="off"
        spellCheck={false}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="flex h-12 cursor-pointer items-center gap-2 rounded-lg border border-input bg-card px-3 text-base font-semibold hover:bg-accent"
      >
        {show ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
        {show ? 'Ocultar' : 'Ver'}
      </button>
    </div>
  )
}
