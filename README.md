# Inkwell

A full-stack blogging platform for publishing ideas and discussing them with comments.

## Features

- User registration and login with JWT authentication
- Create, edit, and delete your own blog posts
- Browse posts and open a focused reading view
- Authenticated comments with author ownership rules
- REST API backed by SQLite
- Responsive frontend with no separate frontend build step

## Run locally

Use Node.js 18 or newer and provide a PostgreSQL connection string in `POSTGRES_URL`.

```bash
npm install
npm start
```

Open http://localhost:3000.

A demo post is created on first run. Demo login: `maya@example.com` / `demo1234`.

## API routes

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/posts`
- `GET /api/posts?search=design&category=Design`
- `GET /api/posts/:id`
- `GET /api/dashboard` (Bearer token)
- `POST /api/posts` (Bearer token)
- `PUT /api/posts/:id` (Bearer token, owner only)
- `DELETE /api/posts/:id` (Bearer token, owner only)
- `POST /api/posts/:id/comments` (Bearer token)
- `DELETE /api/comments/:id` (Bearer token, owner only)

Set `JWT_SECRET` in production instead of using the local fallback.

## Deploy with Render

This repository includes `render.yaml` for a Node web service. Add a managed PostgreSQL database to the service and set `POSTGRES_URL` before deploying.

## Deploy with Vercel

This repository also includes `vercel.json` and `api/index.js` for Vercel's Node runtime. Import the repository into Vercel, add a Postgres integration or set `POSTGRES_URL`, set `JWT_SECRET`, and deploy.
