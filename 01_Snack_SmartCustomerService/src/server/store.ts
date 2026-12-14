import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { ServiceError } from "./model";

export type State = {
  topic?: string;
  sku?: string;
  shopping?: string;
  shown?: string[];
  history: string[];
  pending?: { index: number; event: string; data: Record<string, unknown> };
};
export function session(user: string, conversation?: string) {
  const dir = join(process.cwd(), ".runtime");
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, "snack.sqlite"));
  try {
    db.exec(
      "PRAGMA busy_timeout=3000;CREATE TABLE IF NOT EXISTS profiles(user TEXT PRIMARY KEY,prefs TEXT,version INTEGER);CREATE TABLE IF NOT EXISTS chats(user TEXT,id TEXT,state TEXT,updated INTEGER,PRIMARY KEY(user,id))",
    );
    const id = conversation ?? randomUUID();
    const row = db
      .prepare("SELECT state FROM chats WHERE user=? AND id=? AND updated>?")
      .get(user, id, Date.now() - 86400000);
    if (conversation && !row)
      throw new ServiceError("会话已过期，请开启新对话。");
    const state: State = row ? JSON.parse(String(row.state)) : { history: [] };
    const profile = db
      .prepare("SELECT prefs,version FROM profiles WHERE user=?")
      .get(user);
    const prefs: string[] = profile ? JSON.parse(String(profile.prefs)) : [];
    const version = Number(profile?.version ?? 0);
    function commit(next: string[]) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const change = db
          .prepare(
            "INSERT INTO profiles VALUES(?,?,1) ON CONFLICT(user) DO UPDATE SET prefs=excluded.prefs,version=version+1 WHERE version=?",
          )
          .run(user, JSON.stringify(next), version);
        if (!change.changes) throw new ServiceError("会话已更新，请重新发送。");
        db.prepare("INSERT OR REPLACE INTO chats VALUES(?,?,?,?)").run(
          user,
          id,
          JSON.stringify(state),
          Date.now(),
        );
        db.prepare("DELETE FROM chats WHERE updated<?").run(
          Date.now() - 86400000,
        );
        db.exec("COMMIT");
      } catch (e: unknown) {
        db.exec("ROLLBACK");
        throw e;
      }
    }
    return { state, prefs, id, commit, close: () => db.close() };
  } catch (e: unknown) {
    db.close();
    throw e;
  }
}
