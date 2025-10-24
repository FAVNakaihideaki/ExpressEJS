const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./todo.db');

db.serialize(() => {
  db.all(`PRAGMA table_info(users)`, (err, columns) => {
    if (err) {
      console.error(err);
      return db.close();
    }

    const colNames = columns.map(c => c.name);

    const tasks = [];

    if (!colNames.includes('reset_token')) {
      tasks.push(new Promise(resolve => {
        db.run(`ALTER TABLE users ADD COLUMN reset_token TEXT`, err => {
          if (err) console.error(err);
          else console.log('✅ reset_tokenカラムを追加しました');
          resolve();
        });
      }));
    }

    if (!colNames.includes('reset_expires')) {
      tasks.push(new Promise(resolve => {
        db.run(`ALTER TABLE users ADD COLUMN reset_expires INTEGER`, err => {
          if (err) console.error(err);
          else console.log('✅ reset_expiresカラムを追加しました');
          resolve();
        });
      }));
    }

    if (tasks.length === 0) {
      console.log('✅ reset_token と reset_expires はすでに存在します');
    }

    // 全ての処理が終わったらDBを閉じる
    Promise.all(tasks).then(() => db.close());
  });
});
