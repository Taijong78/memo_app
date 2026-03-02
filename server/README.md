# Memo App Server (Express + Prisma)

## 1) Environment

```bash
cp .env.example .env
```

Edit `.env` values:
- `DATABASE_URL`: PostgreSQL connection string
- `JWT_SECRET`: random secret string
- `PORT`: default `4000`
- `CLIENT_ORIGIN`: default `http://localhost:3000`

## 2) Install & Prisma

```bash
npm install
npx prisma generate
npx prisma migrate dev --name init
```

## 3) Run

```bash
npm run dev
```

## Auth APIs
- `POST /auth/signup` { email, password }
- `POST /auth/login` { email, password }
- `POST /auth/logout`
- `GET /auth/me` (Authorization: Bearer <token>)
