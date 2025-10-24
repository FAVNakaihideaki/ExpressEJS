const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const port = 3000;
const SECRET_KEY = 'SECRET_KEY';

// DB接続
const db = new sqlite3.Database('./todo.db');

// 設定
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// JWT認証ミドルウェア
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'No token provided' });

  jwt.verify(token, SECRET_KEY, (err, user) => {
    if (err) return res.status(403).json({ message: 'Invalid token' });
    req.user = user;
    next();
  });
}

// ======================
// EJS画面
// ======================
app.get('/', (req, res) => res.render('index', { title: 'やることリスト' }));
app.get('/login', (req, res) => res.render('login', { title: 'ログイン' }));
app.get('/register', (req, res) => res.render('register', { title: 'ユーザー登録' }));
app.get('/request-reset', (req, res) => res.render('request-reset', { title: 'パスワードリセット要求' }));
app.get('/reset-password', (req, res) => res.render('reset-password', { title: 'パスワードリセット' }));

// ======================
// ユーザー登録
// ======================
app.post('/api/register', async (req, res) => {
  const { username, password, passwordConfirm } = req.body;
  if (!username || !password || !passwordConfirm) return res.status(400).json({ message: 'ユーザー名とパスワードを入力してください' });
  if (password !== passwordConfirm) return res.status(400).json({ message: 'パスワードが一致しません' });

  const usernameRegex = /^[a-zA-Z0-9]+$/;
  if (!usernameRegex.test(username)) return res.status(400).json({ message: 'ユーザー名は半角英数字のみ使用できます' });
  if (username.length < 4 || username.length > 20) return res.status(400).json({ message: 'ユーザー名は4〜20文字で入力してください' });
  if (password.length < 8) return res.status(400).json({ message: 'パスワードは8文字以上で入力してください' });

  db.get('SELECT * FROM users WHERE username = ?', [username], async (err, row) => {
    if (err) return res.status(500).json({ message: 'DB検索エラー' });
    if (row) return res.status(400).json({ message: 'ユーザー名が既に存在しています' });

    try {
      const hashed = await bcrypt.hash(password, 10);
      db.run('INSERT INTO users (username, password) VALUES (?, ?)', [username, hashed], (err2) => {
        if (err2) return res.status(500).json({ message: 'DB登録エラー' });
        res.json({ message: 'ユーザー登録完了' });
      });
    } catch (error) {
      res.status(500).json({ message: 'サーバーエラー' });
    }
  });
});

// ======================
// ログイン
// ======================
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ message: 'ユーザー名とパスワードを入力してください' });
  if (!/^[a-zA-Z0-9]+$/.test(username)) return res.status(400).json({ message: 'ユーザー名は半角英数字のみ使用できます' });
  if (password.length < 8) return res.status(400).json({ message: 'パスワードは8文字以上で入力してください' });

  db.get('SELECT * FROM users WHERE username = ?', [username], async (err, user) => {
    if (err) return res.status(500).json({ message: 'DBエラー' });
    if (!user) return res.status(400).json({ message: 'ユーザーが存在しません' });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ message: 'パスワードが違います' });

    const token = jwt.sign({ id: user.id, username }, SECRET_KEY, { expiresIn: '1h' });
    res.json({ token });
  });
});

// ======================
// パスワードリセット要求
// ======================
app.post('/api/request-reset', (req, res) => {
  const { username } = req.body;
  if (!username) return res.status(400).json({ message: 'ユーザー名を入力してください' });

  db.get('SELECT * FROM users WHERE username = ?', [username], (err, user) => {
    if (err) return res.status(500).json({ message: 'DBエラー' });
    if (!user) return res.status(400).json({ message: 'ユーザーが存在しません' });

    const token = jwt.sign({ id: user.id }, SECRET_KEY, { expiresIn: '15m' });
    const expires = Date.now() + 15 * 60 * 1000;

    db.run('UPDATE users SET reset_token = ?, reset_expires = ? WHERE id = ?', [token, expires, user.id], function(err) {
      if (err) return res.status(500).json({ message: 'DB更新エラー' });
      console.log(`Password reset link: http://localhost:3000/reset-password?token=${token}`);
      res.json({ message: 'リセットリンクを送信しました（コンソールに表示）' });
    });
  });
});

// ======================
// パスワード更新
// ======================
app.post('/api/reset-password', async (req, res) => {
  const { token, password, passwordConfirm } = req.body;
  if (!token || !password || !passwordConfirm) return res.status(400).json({ message: '必要な情報が不足しています' });
  if (password !== passwordConfirm) return res.status(400).json({ message: 'パスワードが一致しません' });

  jwt.verify(token, SECRET_KEY, (err, decoded) => {
    if (err) return res.status(400).json({ message: 'トークン無効または期限切れ' });

    db.get('SELECT * FROM users WHERE id = ? AND reset_token = ?', [decoded.id, token], async (err, user) => {
      if (err) return res.status(500).json({ message: 'DBエラー' });
      if (!user) return res.status(400).json({ message: 'トークンが無効です' });
      if (Date.now() > user.reset_expires) return res.status(400).json({ message: 'トークンの有効期限が切れています' });

      const hashed = await bcrypt.hash(password, 10);
      db.run(
        'UPDATE users SET password = ?, reset_token = NULL, reset_expires = NULL WHERE id = ?',
        [hashed, user.id],
        function(err) {
          if (err) return res.status(500).json({ message: 'DB更新エラー' });
          res.json({ message: 'パスワードを更新しました' });
        }
      );
    });
  });
});

// ======================
// ToDo CRUD
// ======================
app.get('/api/todos', authenticateToken, (req, res) => {
  db.all('SELECT * FROM todos WHERE user_id = ?', [req.user.id], (err, rows) => {
    if (err) return res.status(500).json({ error: 'DBエラー' });
    res.json(rows);
  });
});

app.post('/api/todos', authenticateToken, (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ error: 'text is required' });

  db.run('INSERT INTO todos (text, completed, user_id) VALUES (?, ?, ?)', [text, 0, req.user.id], function(err) {
    if (err) return res.status(500).json({ error: 'DB登録エラー' });
    res.status(201).json({ id: this.lastID, text, completed: 0 });
  });
});

app.put('/api/todos/:id', authenticateToken, (req, res) => {
  const { id } = req.params;
  const { text, completed } = req.body;

  db.run(
    'UPDATE todos SET text = COALESCE(?, text), completed = COALESCE(?, completed) WHERE id = ? AND user_id = ?',
    [text, completed, id, req.user.id],
    function(err) {
      if (err) return res.status(500).json({ error: 'DB更新エラー' });
      if (this.changes === 0) return res.status(404).json({ error: 'not found' });
      res.json({ id, text, completed });
    }
  );
});

app.delete('/api/todos/:id', authenticateToken, (req, res) => {
  const { id } = req.params;
  db.run('DELETE FROM todos WHERE id = ? AND user_id = ?', [id, req.user.id], function(err) {
    if (err) return res.status(500).json({ error: 'DB削除エラー' });
    if (this.changes === 0) return res.status(404).json({ error: 'not found' });
    res.json({ id });
  });
});

// ======================
// サーバー起動
// ======================
app.listen(port, () => console.log(`✅ Server running at http://localhost:${port}`));
