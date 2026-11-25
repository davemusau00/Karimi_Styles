import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';

function migrateLegacyLinks(database,graceDays) {
  const issuedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now()+graceDays*86400000).toISOString();
  const rows = database.prepare('SELECT id,client_key FROM enquiries WHERE length(client_key)=48').all();
  const insert = database.prepare(`INSERT INTO enquiry_client_links(id,enquiry_id,token_digest,source,issued_by,issued_at,expires_at)
    VALUES (?,?,?,'legacy','migration',?,?)`);
  const retirePlaintext = database.prepare("UPDATE enquiries SET client_key='retired:' || id WHERE id=?");
  for (const {id,client_key} of rows) {
    if (!/^[a-f0-9]{48}$/.test(client_key)) continue;
    insert.run(randomUUID(),id,createHash('sha256').update(client_key).digest('hex'),issuedAt,expiresAt);
    retirePlaintext.run(id);
  }
}

export function localDatabase(path = ':memory:',{legacyLinkDays=180}={}) {
  if (!Number.isInteger(legacyLinkDays) || legacyLinkDays<1 || legacyLinkDays>3650) {
    throw new Error('Set a valid legacy client link grace period in days.');
  }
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
      if (tag==='0002_enquiry_operations') migrateLegacyLinks(database,legacyLinkDays);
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

export async function clientLinkSecret(directory) {
  const file = join(directory,'client-link.key');
  try {
    await writeFile(file,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});
  } catch (error) {
    if (error.code!=='EEXIST') throw error;
  }
  const secret = await readFile(file,'utf8');
  if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error('Invalid client link key file.');
  return secret;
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
