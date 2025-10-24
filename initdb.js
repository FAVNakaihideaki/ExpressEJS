const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./todo.db');

db.serialize(() => {
  // usersテーブル作成
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE,
      password TEXT
    )
  `);

  // todosテーブル作成
  db.run(`
    CREATE TABLE IF NOT EXISTS todos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT,
      completed INTEGER DEFAULT 0,
      user_id INTEGER,
      FOREIGN KEY(user_id) REFERENCES users(id)
    )
  `);

  // reset_tokenカラム追加（無ければ）
  db.get(`PRAGMA table_info(users)`, (err, info) => {
    if (err) {
      console.error(err);
      return;
    }

    // カラム名リストを取得
    db.all(`PRAGMA table_info(users)`, (err, columns) => {
      if (err) return console.error(err);

      const colNames = columns.map(c => c.name);

      if (!colNames.includes('reset_token')) {
        db.run(`ALTER TABLE users ADD COLUMN reset_token TEXT`, err => {
          if (err) console.error(err);
          else console.log('✅ reset_tokenカラムを追加しました');
        });
      }

      if (!colNames.includes('reset_expires')) {
        db.run(`ALTER TABLE users ADD COLUMN reset_expires INTEGER`, err => {
          if (err) console.error(err);
          else console.log('✅ reset_expiresカラムを追加しました');
        });
      }
    });
  });
});

db.close();
console.log('✅ Database initialized with reset columns.');
