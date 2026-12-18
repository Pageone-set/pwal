/**
 * In-process "data changed" signal.
 *
 * expo-sqlite's update hook is per connection, and balance mutations run on the separate
 * connection that `withExclusiveTransactionAsync` opens, so we cannot rely on
 * `addDatabaseChangeListener`. Every repository write calls `notifyDataChanged()` after it
 * commits; data hooks re-run their queries.
 */

export type DataTopic =
  | 'transactions'
  | 'accounts'
  | 'settings'
  | 'inbox'
  | 'cycles'
  /** budgets, goals, bills, debts, investments */
  | 'plans';

type Listener = (topics: ReadonlySet<DataTopic>) => void;

const listeners = new Set<Listener>();

export function subscribeDataChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyDataChanged(...topics: DataTopic[]): void {
  const set = new Set(topics);
  for (const l of listeners) l(set);
}
