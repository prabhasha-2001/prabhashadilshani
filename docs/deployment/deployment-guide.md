# Deployment Guide — Prabhashadilshani

## 1. Environments

| Environment | Database | Media | Purpose |
|-------------|----------|-------|---------|
| Local | SQLite (default) or MySQL | `backend/uploads/` | development |
| CI | SQLite | temp directories | automated tests |
| Production | Managed MySQL 8 | persistent disk | live |

## 2. Required Environment Variables

Copy `.env.example` and set at minimum:

```
FLASK_ENV=production
SECRET_KEY=<long random value>
JWT_SECRET_KEY=<another long random value>
# Either a full URL (URL-encode special chars in password) or safe DB_* components:
DB_DRIVER=mysql+pymysql
DB_HOST=<host>
DB_PORT=3306
DB_NAME=<db>
DB_USER=<user>
DB_PASSWORD=<password>
CORS_ORIGINS=https://your-frontend-domain
FRONTEND_URL=https://your-frontend-domain
ADMIN_EMAIL=<owner email>
ADMIN_PASSWORD=<strong initial password>
ANALYTICS_SALT=<random value>
```

If `DATABASE_URL` is set, it takes precedence; otherwise the app builds the URL from `DB_*` via
SQLAlchemy `URL.create()` (safe for passwords containing `@`, `:`, `/`, etc.). If neither is set,
SQLite is used for local development.

Optional integrations: `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `GITHUB_TOKEN`, `N8N_*`, `SMTP_*`.

Docker Compose additionally reads `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD` and
`MYSQL_ROOT_PASSWORD` (mapped to backend `DB_*` components).

**Never commit `.env`.** Rotate the seeded admin password immediately after first login.
Set `SEED_ON_START=false` after the first successful deployment.

## 3. Docker Compose (self-hosted, Windows PowerShell)

```powershell
Copy-Item .env.example .env
# edit .env: secrets, MYSQL_* passwords (special chars supported), CORS_ORIGINS, FRONTEND_URL
docker compose up -d --build
docker compose ps
docker compose logs -f backend
```

The backend container waits for MySQL readiness (retrying `SELECT 1`), applies `flask db upgrade`,
and seeds verified portfolio data when `SEED_ON_START=true` (idempotent). Startup fails fast with
clear logs if DB/migrations/seed fail. Manual equivalents:

```bash
docker compose exec backend flask --app wsgi.py db upgrade
docker compose exec backend flask --app wsgi.py seed
docker compose exec backend flask --app wsgi.py backup create
```

Services:

Compose project/network: `prabhashadilshani` / `prabhashadilshani-net`.

| Service | Image / build | Container | Port | Persistent volume |
|---------|---------------|-----------|------|-------------------|
| `db` | `mysql:8.0` | `prabhashadilshani-db` | internal 3306 | `prabhashadilshani_mysql_data` → `/var/lib/mysql` |
| `backend` | `prabhashadilshani-backend` (`docker/backend.Dockerfile`, Gunicorn) | `prabhashadilshani-backend` | 5000 | `prabhashadilshani_data` → `/data` |
| `frontend` | `prabhashadilshani-frontend` (`docker/frontend.Dockerfile`, Nginx) | `prabhashadilshani-frontend` | 8080 | none (static image) |

URLs: frontend `http://localhost:8080`, backend `http://localhost:5000`,
Swagger UI `http://localhost:5000/api/docs`.

### Persistent storage

Uploads, backups, knowledge documents and the retrieval index live under `/data` in the
backend container and are backed by the `prabhashadilshani_data` volume (MySQL data uses
`prabhashadilshani_mysql_data`):

```
UPLOAD_DIR=/data/uploads
BACKUP_DIR=/data/backups
KNOWLEDGE_DIR=/data/knowledge
FAISS_INDEX_DIR=/data/index
```

`S3_*` settings are reserved for a future storage adapter; the current release stores
media on local disk only. On hosts with ephemeral disks, mount a persistent disk or copy
`prabhashadilshani_data` off the host regularly.

Keep the `prabhashadilshani_data` volume. `docker compose restart` and
`docker compose up -d --build` preserve it, while `docker compose down -v` destroys it.
Never mount `/data/uploads` from a temporary directory.

GitHub stores application source only. Runtime uploads, database files, backups and
`.env` are ignored by Git and must never be committed. A static GitHub Pages deployment
cannot receive uploads. If the hosting provider has no persistent disk, deploy a backend
with a persistent volume or add an S3-compatible storage adapter using the existing
`S3_*` configuration and serve images from its public URL/CDN. Until that adapter exists,
the local-disk backend with a mounted persistent disk is required.

## 4. Render Deployment

### 4.1 MySQL
1. Create a Render MySQL instance.
2. Copy the internal connection URL.
3. Set `DATABASE_URL=mysql+pymysql://...` on the backend service.

### 4.2 Backend (Web Service)
- Root directory: `backend`
- Build command: `pip install -r requirements.txt`
- Start command: `gunicorn -w 3 -t 120 -b 0.0.0.0:$PORT wsgi:app`
- Health check path: `/api/v1/health`
- Pre-deploy command: `flask --app wsgi.py db upgrade`
- Seed once via a Render shell, then set `SEED_ON_START=false`: `flask --app wsgi.py seed`
- Add all environment variables, including a strong `SECRET_KEY` and `JWT_SECRET_KEY`.
- Attach a persistent disk mounted at `/var/data` and set:
  ```
  UPLOAD_DIR=/var/data/uploads
  BACKUP_DIR=/var/data/backups
  KNOWLEDGE_DIR=/var/data/knowledge
  FAISS_INDEX_DIR=/var/data/index
  ```

### 4.3 Frontend (Static Site)
- Root directory: `frontend`
- Publish directory: `.`
- Point the frontend at the backend before `config.js` loads:
  ```html
  <script>window.PRABHASHA_API_BASE = "https://<backend>.onrender.com/api/v1";</script>
  ```
  or edit `assets/js/config.js` directly. The avatar renderer rewrites stored
  `/uploads/media/...` URLs to this backend origin, so images work even when the
  frontend is hosted on another domain.
- If images are served from a separate CDN or object-storage host, also set
  `window.PRABHASHA_UPLOADS_BASE` before `config.js` loads. For example:
  ```html
  <script>window.PRABHASHA_UPLOADS_BASE = "https://<cdn-domain>";</script>
  ```
- Add the frontend domain to backend `CORS_ORIGINS`.

## 5. Production Checks

- [ ] HTTPS enforced by host
- [ ] Strong `SECRET_KEY` / `JWT_SECRET_KEY`
- [ ] Seed admin password changed
- [ ] `CORS_ORIGINS` restricted to real domains
- [ ] `FLASK_ENV=production`
- [ ] `DEBUG=false`
- [ ] `SEED_ON_START=false` after first deploy
- [ ] Media/backup storage persistent
- [ ] Database backups scheduled and restore-tested
- [ ] Rate limits reviewed
- [ ] Logs and uptime monitored

## 6. Migrations

```bash
cd backend

# create (development only)
flask --app wsgi.py db migrate -m "describe change"

# apply (all environments)
flask --app wsgi.py db upgrade

# rollback one revision
flask --app wsgi.py db downgrade
```

Docker Compose applies migrations automatically. Run `db upgrade` in CI against a
throwaway database and in every production release.

## 7. Backup & Restore

Application-level JSON backup:

```bash
flask --app wsgi.py backup create
flask --app wsgi.py backup list
```

Files are written to `BACKUP_DIR` (`backend/backups/` locally, `/data/backups` in Docker).
The admin API also exposes `POST /api/v1/admin/backup`.

MySQL logical dump:

```bash
mysqldump -h HOST -u USER -p --single-transaction --routines --triggers DB > prabhashadilshani.sql
mysql -h HOST -u USER -p DB < prabhashadilshani.sql
```

Store dumps encrypted and outside the repository.

Restore checklist:
1. Put the app in maintenance mode or stop writers.
2. Restore the database dump.
3. Restore uploads and backups from persistent storage.
4. Rebuild the knowledge index: `flask --app wsgi.py knowledge rebuild`.
5. Run `flask --app wsgi.py db upgrade` if the schema is older.

## 8. CI/CD

`.github/workflows/ci.yml` runs on pushes and pull requests to `main`:

- installs backend dependencies and runs the SQLite migration
- runs the full Pytest suite
- checks all frontend JavaScript files with `node --check`
- builds the backend and frontend Docker images

Add deployment secrets in the hosting provider, never in the workflow file.

## 9. Rollback

1. Deploy the previous container image or commit.
2. If the schema changed, `flask --app wsgi.py db downgrade` to the matching revision
   (only if that revision is reversible).
3. Restore the database backup when a destructive migration occurred.

## 10. Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| 401 on admin calls | expired access token | refresh via `/api/v1/auth/refresh` |
| 429 on login | rate limit | wait or adjust `RATE_LIMIT_LOGIN` |
| Backend restarts at boot | database unavailable or migration failed | check `docker compose logs db` and `docker compose logs backend` (DB wait/migration errors) |
| `Can't connect to MySQL server on '...@db'` / bad hostname | password with special chars interpolated into URL | use `DB_*` components / Compose `MYSQL_*` (app builds URL via `SQLAlchemy URL.create()`); avoid raw unescaped `DATABASE_URL` with `@:/` in password |
| 502 from Nginx | backend not healthy | check `docker compose logs backend` and `/api/v1/health` |
| Uploads lost after deploy | ephemeral disk | mount persistent disk; keep `prabhashadilshani_data` |
| Avatar missing on a separate static frontend | `/uploads/...` resolved against the frontend origin | set `window.PRABHASHA_API_BASE` (and `window.PRABHASHA_UPLOADS_BASE` for a CDN) before `config.js`; confirm `/uploads/*` reaches the backend |
| AI answers generic | no LLM key | set `GROQ_API_KEY` or `OPENROUTER_API_KEY` |
| AI retrieval is keyword-based | no embedding model | install `requirements-ai.txt` and rebuild index |
| GitHub data stale | cache TTL | `POST /api/v1/admin/github/refresh` |
| CORS blocked | origin not allowlisted | update `CORS_ORIGINS` |
