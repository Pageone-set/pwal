import type { SQLiteDatabase } from 'expo-sqlite';

import type { CategoryRow, CategoryType } from '../schema';

export async function listCategories(
  db: SQLiteDatabase,
  type?: CategoryType,
): Promise<CategoryRow[]> {
  if (type) {
    return db.getAllAsync<CategoryRow>(
      'SELECT * FROM categories WHERE type = ? ORDER BY sort_order, name',
      [type],
    );
  }
  return db.getAllAsync<CategoryRow>('SELECT * FROM categories ORDER BY type, sort_order, name');
}
