import { useLayoutEffect, useState, type ChangeEvent } from 'react'
import { editPhone, groupDigits } from './phone'

/**
 * Para un campo de teléfono: lo escrito se acomoda solo ("867 123 4567") y, al corregir un dígito
 * de en medio, el cursor se queda ahí (al cambiar el texto, el navegador lo mandaría al final).
 */
export function usePhoneInput(
  digits: string,
  onDigits: (digits: string, country?: 'mx' | 'us') => void
): { value: string; onChange: (e: ChangeEvent<HTMLInputElement>) => void } {
  const [edited, setEdited] = useState<{ input: HTMLInputElement; at: number } | null>(null)

  useLayoutEffect(() => {
    if (edited && edited.input === document.activeElement)
      edited.input.setSelectionRange(edited.at, edited.at)
  }, [edited])

  return {
    value: groupDigits(digits),
    onChange(e) {
      const input = e.currentTarget
      const { inputType } = e.nativeEvent as InputEvent
      const next = editPhone(
        digits,
        input.value,
        input.selectionStart ?? input.value.length,
        inputType === 'deleteContentForward'
      )
      setEdited({ input, at: groupDigits(next.digits.slice(0, next.caret)).length })
      onDigits(next.digits, next.country)
    }
  }
}
