require('dotenv').config();

const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const app = express();
const port = process.env.PORT || 3000;
const secret = process.env.JWT_SECRET || 'inkwell-local-secret-change-me';
const connectionString = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const demoPost = {
  id: 1,
  title: 'The quiet power of a well-made homepage',
  excerpt: 'A homepage is not a billboard. It is the first small promise your product makes to a person.',
  content: 'The best homepages do not try to say everything at once. They create a clear first step, then leave enough room for curiosity.',
  category: 'Design',
  author: { id: 1, name: 'Maya Chen' },
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  comment_count: 0,
};

if (!connectionString) console.warn('POSTGRES_URL is not configured. Set it before starting the app.');

const pool = new Pool({
  connectionString,
  ssl: connectionString && !connectionString.includes('localhost') ? { rejectUnauthorized: false } : false,
});

const databaseReady = initializeDatabase();

async function initializeDatabase() {
  if (!connectionString) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS posts (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      excerpt TEXT NOT NULL,
      content TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Ideas',
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS comments (
      id SERIAL PRIMARY KEY,
      body TEXT NOT NULL,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM posts');
  if (!rows[0].count) {
    const password = await bcrypt.hash('demo1234', 10);
    const user = await pool.query(
      'INSERT INTO users (name, email, password) VALUES ($1, $2, $3) ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id',
      ['Maya Chen', 'maya@example.com', password]
    );
    await pool.query(
      'INSERT INTO posts (title, excerpt, content, category, author_id) VALUES ($1, $2, $3, $4, $5)',
      [
        'The quiet power of a well-made homepage',
        'A homepage is not a billboard. It is the first small promise your product makes to a person.',
        'The best homepages do not try to say everything at once. They create a clear first step, then leave enough room for curiosity.\n\nStart with the one feeling you want a visitor to carry into the rest of the product. Make that feeling visible in the words, the rhythm, and the details.\n\nGood content design is often an exercise in generous editing: remove the noise, keep the signal, and let the reader move with confidence.',
        'Design',
        user.rows[0].id,
      ]
    );
  }
}

app.use(express.json());
app.use(async (req, res, next) => {
  try { await databaseReady; next(); } catch (error) { next(error); }
});

function tokenFor(user) { return jwt.sign({ id: user.id, name: user.name, email: user.email }, secret, { expiresIn: '7d' }); }
function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  try { req.user = jwt.verify(token, secret); next(); } catch { res.status(401).json({ error: 'Your session has expired.' }); }
}
function route(handler) { return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next); }
function cleanPost(row) { return row ? { ...row, author: { id: row.author_id, name: row.author_name }, author_id: undefined } : null; }

app.post('/api/auth/register', route(async (req, res) => {
  const name = (req.body.name || '').trim();
  const email = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';
  if (!name || !email || password.length < 6) return res.status(400).json({ error: 'Name, email, and a 6+ character password are required.' });
  try {
    const { rows } = await pool.query('INSERT INTO users (name, email, password) VALUES ($1, $2, $3) RETURNING id, name, email', [name, email, await bcrypt.hash(password, 10)]);
    res.status(201).json({ user: rows[0], token: tokenFor(rows[0]) });
  } catch (error) { if (error.code === '23505') return res.status(409).json({ error: 'That email is already registered.' }); throw error; }
}));

app.post('/api/auth/login', route(async (req, res) => {
  const { rows } = await pool.query('SELECT id, name, email, password FROM users WHERE email = $1', [(req.body.email || '').trim().toLowerCase()]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(req.body.password || '', user.password))) return res.status(401).json({ error: 'Email or password is incorrect.' });
  delete user.password;
  res.json({ user, token: tokenFor(user) });
}));

app.get('/api/me', auth, (req, res) => res.json({ user: req.user }));

app.get('/api/posts', route(async (req, res) => {
  if (!connectionString) return res.json({ posts: [demoPost] });
  const search = (req.query.search || '').trim();
  const category = (req.query.category || '').trim();
  const values = [];
  const filters = [];
  if (search) { values.push(`%${search}%`); filters.push(`(p.title ILIKE $${values.length} OR p.excerpt ILIKE $${values.length} OR p.content ILIKE $${values.length})`); }
  if (category) { values.push(category); filters.push(`p.category = $${values.length}`); }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const { rows } = await pool.query(`SELECT p.*, u.name AS author_name, COUNT(c.id)::int AS comment_count FROM posts p JOIN users u ON u.id = p.author_id LEFT JOIN comments c ON c.post_id = p.id ${where} GROUP BY p.id, u.name ORDER BY p.created_at DESC`, values);
  res.json({ posts: rows.map(cleanPost) });
}));

app.get('/api/dashboard', auth, route(async (req, res) => {
  const userResult = await pool.query('SELECT id, name, email, created_at FROM users WHERE id = $1', [req.user.id]);
  if (!userResult.rows[0]) return res.status(404).json({ error: 'User not found.' });
  const { rows } = await pool.query('SELECT p.*, u.name AS author_name, COUNT(c.id)::int AS comment_count FROM posts p JOIN users u ON u.id = p.author_id LEFT JOIN comments c ON c.post_id = p.id WHERE p.author_id = $1 GROUP BY p.id, u.name ORDER BY p.created_at DESC', [req.user.id]);
  res.json({ user: userResult.rows[0], posts: rows.map(cleanPost) });
}));

app.get('/api/posts/:id', route(async (req, res) => {
  if (!connectionString && String(req.params.id) === String(demoPost.id)) return res.json({ post: demoPost, comments: [] });
  const postResult = await pool.query('SELECT p.*, u.name AS author_name FROM posts p JOIN users u ON u.id = p.author_id WHERE p.id = $1', [req.params.id]);
  const post = cleanPost(postResult.rows[0]);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  const { rows } = await pool.query('SELECT c.*, u.name AS author_name FROM comments c JOIN users u ON u.id = c.author_id WHERE c.post_id = $1 ORDER BY c.created_at ASC', [req.params.id]);
  res.json({ post, comments: rows.map(comment => ({ ...comment, author: { id: comment.author_id, name: comment.author_name } })) });
}));

app.post('/api/posts', auth, route(async (req, res) => {
  const title = (req.body.title || '').trim();
  const content = (req.body.content || '').trim();
  const excerpt = (req.body.excerpt || content.slice(0, 140)).trim();
  const category = (req.body.category || 'Ideas').trim();
  if (!title || !content) return res.status(400).json({ error: 'Title and content are required.' });
  const result = await pool.query('INSERT INTO posts (title, excerpt, content, category, author_id) VALUES ($1, $2, $3, $4, $5) RETURNING id', [title, excerpt, content, category, req.user.id]);
  const { rows } = await pool.query('SELECT p.*, u.name AS author_name FROM posts p JOIN users u ON u.id = p.author_id WHERE p.id = $1', [result.rows[0].id]);
  res.status(201).json({ post: cleanPost(rows[0]) });
}));

app.put('/api/posts/:id', auth, route(async (req, res) => {
  const existing = await pool.query('SELECT * FROM posts WHERE id = $1', [req.params.id]);
  if (!existing.rows[0]) return res.status(404).json({ error: 'Post not found.' });
  if (existing.rows[0].author_id !== req.user.id) return res.status(403).json({ error: 'You can only edit your own posts.' });
  const title = (req.body.title || '').trim();
  const content = (req.body.content || '').trim();
  const excerpt = (req.body.excerpt || content.slice(0, 140)).trim();
  const category = (req.body.category || 'Ideas').trim();
  if (!title || !content) return res.status(400).json({ error: 'Title and content are required.' });
  const result = await pool.query('UPDATE posts SET title = $1, excerpt = $2, content = $3, category = $4, updated_at = CURRENT_TIMESTAMP WHERE id = $5 RETURNING id', [title, excerpt, content, category, req.params.id]);
  const { rows } = await pool.query('SELECT p.*, u.name AS author_name FROM posts p JOIN users u ON u.id = p.author_id WHERE p.id = $1', [result.rows[0].id]);
  res.json({ post: cleanPost(rows[0]) });
}));

app.delete('/api/posts/:id', auth, route(async (req, res) => {
  const result = await pool.query('DELETE FROM posts WHERE id = $1 AND author_id = $2', [req.params.id, req.user.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Post not found or you are not the author.' });
  res.status(204).end();
}));

app.post('/api/posts/:id/comments', auth, route(async (req, res) => {
  const body = (req.body.body || '').trim();
  if (!body) return res.status(400).json({ error: 'Comment cannot be empty.' });
  const post = await pool.query('SELECT id FROM posts WHERE id = $1', [req.params.id]);
  if (!post.rows[0]) return res.status(404).json({ error: 'Post not found.' });
  const result = await pool.query('INSERT INTO comments (body, post_id, author_id) VALUES ($1, $2, $3) RETURNING id', [body, req.params.id, req.user.id]);
  const { rows } = await pool.query('SELECT c.*, u.name AS author_name FROM comments c JOIN users u ON u.id = c.author_id WHERE c.id = $1', [result.rows[0].id]);
  const comment = rows[0];
  res.status(201).json({ comment: { ...comment, author: { id: comment.author_id, name: comment.author_name } } });
}));

app.delete('/api/comments/:id', auth, route(async (req, res) => {
  const result = await pool.query('DELETE FROM comments WHERE id = $1 AND author_id = $2', [req.params.id, req.user.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Comment not found or you are not the author.' });
  res.status(204).end();
}));

app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((error, req, res, next) => { console.error(error); res.status(500).json({ error: 'Internal server error.' }); });

if (require.main === module) app.listen(port, () => console.log(`Inkwell running at http://localhost:${port}`));

module.exports = app;
