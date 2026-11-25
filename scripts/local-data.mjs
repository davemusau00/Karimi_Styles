import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export function localDatabase(path = ':memory:') {
  const database = new DatabaseSync(path);
  database.exec('PRAGMA foreign_keys=ON');
  database.exec('PRAGMA busy_timeout=5000');
  const journal = JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url),'utf8'));
  database.exec('BEGIN IMMEDIATE');
  try {
    const version = database.prepare('PRAGMA user_version').get().user_version;
    if (version > journal.entries.length) throw new Error('This database requires a newer Karimi release.');
    for (const {idx,tag} of journal.entries.slice(version)) {
      const existingBaseline = idx === 0 && database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='website'").get();
      if (!existingBaseline) database.exec(readFileSync(new URL('../drizzle/' + tag + '.sql',import.meta.url),'utf8'));
      database.exec('PRAGMA user_version=' + (idx+1));
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    database.close();
    throw error;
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
