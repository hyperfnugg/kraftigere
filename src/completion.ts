import { useLayoutEffect, useState, type FormEvent, type RefObject } from 'react'

// Inline completion for a combobox field: what's typed is completed to the first item whose
// name starts with it, the rest selected, so typing goes on over it. Deleting, or drop(), leaves
// what's typed uncompleted until it changes. The field takes `value` and `onInput`; onInput,
// not onChange, since typing the one letter left of a completion leaves the value as it was,
// and React's onChange skips that. onInput gives the new text.
export function useCompletion<T extends { name: string }>(
  field: RefObject<HTMLInputElement | null>,
  text: string,
  items: T[],
) {
  const [dropped, setDropped] = useState<string | null>(null)
  const completion =
    dropped === text
      ? undefined
      : items.find((i) => i.name.length > text.length && i.name.toLowerCase().startsWith(text.toLowerCase()))
  const value = completion ? text + completion.name.slice(text.length) : text
  useLayoutEffect(() => {
    const el = field.current
    if (completion && el && document.activeElement === el) el.setSelectionRange(text.length, value.length)
  }, [field, completion, text.length, value.length])
  return {
    completion,
    value,
    drop: () => setDropped(text),
    onInput(e: FormEvent<HTMLInputElement>) {
      const next = e.currentTarget.value
      setDropped((e.nativeEvent as InputEvent).inputType?.startsWith('delete') ? next : null)
      return next
    },
  }
}
