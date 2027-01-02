import type { Kind, TaskKind } from './entries'

// Every kind of Entry, in the order their buttons show.
export const KINDS: Kind[] = ['groceries', 'chore', 'admin']

// What the Family calls each kind of Entry.
export const KIND_NAMES: Record<Kind, string> = { groceries: 'Varer', chore: 'Fiks', admin: 'Admin' }

// The pale tint of a Task's Row or Suggestion. Groceries have none.
export const PALE: Record<Kind, string> = { groceries: '', chore: 'bg-chore-pale', admin: 'bg-admin-pale' }

// The colour of "Ny" on a Task's Row.
export const NEW_MARK: Record<TaskKind, string> = { chore: 'text-chore', admin: 'text-admin' }
