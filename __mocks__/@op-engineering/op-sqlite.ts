/** Node's own SQLite in place of the native one, so queries in tests really run. */
const { DatabaseSync } = require('node:sqlite');

export function open(_which: { name: string }) {
  const db = new DatabaseSync(':memory:');
  const executeSync = (sql: string, params: unknown[] = []) => {
    const statement = db.prepare(sql);
    if (statement.columns().length > 0) return { rows: statement.all(...params).map((r: object) => ({ ...r })) };
    statement.run(...params);
    return { rows: [] };
  };
  const executeBatch = async (commands: [string, unknown[]?][]) => {
    for (const [sql, params] of commands) executeSync(sql, params);
  };
  return { executeSync, executeBatch, close: () => db.close(), delete: () => {} };
}
