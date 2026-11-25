// D1 de mentira em cima do SQLite embutido no Node (node:sqlite), com a mesma API que o Worker usa:
// prepare().bind().first()/all()/run() e batch(). Cada chamada cede a vez (setImmediate) como uma
// chamada de rede ao D1 de verdade, para que pedidos em paralelo se intercalem.
import { DatabaseSync } from "node:sqlite";

const cederVez = () => new Promise((r) => setImmediate(r));

export function criarD1() {
  const db = new DatabaseSync(":memory:");
  class Stmt {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Stmt(this.sql, args); }
    async first() { await cederVez(); return db.prepare(this.sql).get(...this.args) ?? null; }
    async all() { await cederVez(); return { results: db.prepare(this.sql).all(...this.args) }; }
    async run() { await cederVez(); return this.executar(); }
    executar() {
      const r = db.prepare(this.sql).run(...this.args);
      return { meta: { changes: Number(r.changes) } };
    }
  }
  return {
    db,
    prepare: (sql) => new Stmt(sql),
    async batch(stmts) { await cederVez(); return stmts.map((s) => s.executar()); },
  };
}
