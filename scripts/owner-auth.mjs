import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const sessionLifetime = 8 * 60 * 60;
export const sessionCookie = '__Host-karimi_studio';
const cookieFlags = 'Path=/; Secure; HttpOnly; SameSite=Strict';
const digest = (value) => createHash('sha256').update(value).digest('hex');
const epoch = () => Math.floor(Date.now()/1000);
const emailOf = (email) => email?.trim().toLowerCase();
const passwordHash = (password,salt) => derive(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});

export function ownerAuth(path,allowedEmail) {
  const email = emailOf(allowedEmail);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Set a valid Studio owner email.');
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS studio_owner(
      singleton INTEGER PRIMARY KEY CHECK(singleton=1), id TEXT NOT NULL, email TEXT NOT NULL,
      salt BLOB NOT NULL, password_hash BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS studio_sessions(token_digest TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS studio_session_expiry ON studio_sessions(expires_at);
    CREATE TABLE IF NOT EXISTS studio_login_attempts(bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires_at INTEGER NOT NULL);`);
  const identity = () => db.prepare('SELECT * FROM studio_owner WHERE singleton=1 AND email=?').get(email);
  let activeLogins = 0;
  function sessionToken(cookie) {
    const value = cookie?.split(';').map((entry) => entry.trim()).find((entry) => entry.startsWith(sessionCookie+'='))
      ?.slice(sessionCookie.length+1);
    return /^[a-f0-9]{64}$/.test(value || '') ? value : null;
  }
  function attempt(bucket,limit,seconds,now) {
    const row = db.prepare(`INSERT INTO studio_login_attempts(bucket,hits,expires_at) VALUES (?,1,?)
      ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN expires_at<=? THEN 1 ELSE hits+1 END,
      expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING hits`)
      .get(bucket,now+seconds,now,now);
    return row.hits<=limit;
  }
  return {
    ready:() => Boolean(identity()),
    async setPassword(password,{rotate=false}={}) {
      if (typeof password!=='string' || password.length<14 || password.length>128) {
        throw new Error('Use a passphrase of 14 to 128 characters.');
      }
      const salt = randomBytes(32);
      const hash = await passwordHash(password,salt);
      db.exec('BEGIN IMMEDIATE');
      try {
        const existing = db.prepare('SELECT id,email FROM studio_owner WHERE singleton=1').get();
        if (existing && (!rotate || existing.email!==email)) throw new Error('An owner is already configured.');
        db.prepare(`INSERT INTO studio_owner(singleton,id,email,salt,password_hash) VALUES (1,?,?,?,?)
          ON CONFLICT(singleton) DO UPDATE SET salt=excluded.salt,password_hash=excluded.password_hash`)
          .run(existing?.id || randomUUID(),email,salt,hash);
        db.exec('DELETE FROM studio_sessions; DELETE FROM studio_login_attempts; COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    async signIn(login,password,clientIP) {
      const owner = identity();
      if (!owner) return {status:503};
      if (typeof password!=='string' || password.length>128 || !password) return {status:401};
      const now = epoch();
      db.prepare('DELETE FROM studio_login_attempts WHERE expires_at<=?').run(now);
      if (activeLogins>=3 || !attempt('ip:'+digest(clientIP),8,600,now) || !attempt('studio',32,600,now)) return {status:429};
      activeLogins++;
      try {
        const computed = await passwordHash(password,owner.salt);
        if (!timingSafeEqual(computed,owner.password_hash) || emailOf(login)!==owner.email) return {status:401};
        const token = randomBytes(32).toString('hex');
        db.prepare('DELETE FROM studio_sessions WHERE expires_at<=?').run(now);
        const created = db.prepare(`INSERT INTO studio_sessions(token_digest,expires_at)
          SELECT ?,? FROM studio_owner WHERE singleton=1 AND password_hash=? RETURNING expires_at`)
          .get(digest(token),now+sessionLifetime,owner.password_hash);
        if (!created) return {status:401};
        db.prepare('DELETE FROM studio_login_attempts WHERE bucket=?').run('ip:'+digest(clientIP));
        return {status:303,cookie:sessionCookie+'='+token+'; '+cookieFlags+'; Max-Age='+sessionLifetime};
      } finally {
        activeLogins--;
      }
    },
    session(cookie) {
      const token = sessionToken(cookie);
      if (!token) return null;
      const found = db.prepare('SELECT 1 FROM studio_sessions WHERE token_digest=? AND expires_at>?').get(digest(token),epoch());
      const owner = found ? identity() : null;
      return owner ? {id:owner.id,email:owner.email} : null;
    },
    signOut(cookie) {
      const token = sessionToken(cookie);
      if (token) db.prepare('DELETE FROM studio_sessions WHERE token_digest=?').run(digest(token));
      return sessionCookie+'=; '+cookieFlags+'; Max-Age=0';
    },
    close:() => db.close(),
  };
}
