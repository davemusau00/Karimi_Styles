import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export function localDatabase(path = ':memory:') {
  const database = new DatabaseSync(path);
  database.exec('PRAGMA foreign_keys=ON');
  if (!database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='website'").get()) {
    database.exec(readFileSync(new URL('../drizzle/0000_atelier.sql',import.meta.url),'utf8'));
  }

  function prepare(sql) {
    let bindings = [];
    const statement = database.prepare(sql);
    const execute = () => {
      if (/^\s*SELECT\b|\bRETURNING\b/i.test(sql)) return {results:statement.all(...bindings)};
      return {results:[],meta:{changes:statement.run(...bindings).changes}};
    };
    return {
      bind(...values) { bindings = values; return this; },
      first() { return statement.get(...bindings) ?? null; },
      all:execute,
      run:execute,
    };
  }

  function batch(statements) {
    database.exec('BEGIN IMMEDIATE');
    try {
      const results = statements.map((statement) => statement.run());
      database.exec('COMMIT');
      return results;
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }

  return {prepare,batch,close:() => database.close()};
}

export function localBucket() {
  const contents = new Map();
  return {
    async put(key,body,{httpMetadata}) { contents.set(key,{body,httpMetadata}); },
    async head(key) { return contents.get(key) || null; },
    async get(key) {
      const data = contents.get(key);
      if (!data) return null;
      return {
        body:data.body,
        writeHttpMetadata(headers) { headers.set('Content-Type',data.httpMetadata.contentType); },
      };
    },
  };
}
