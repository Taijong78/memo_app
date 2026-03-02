require('dotenv').config();

const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');
const { signToken, requireAuth } = require('./auth');

const prisma = new PrismaClient();
const app = express();

const port = Number(process.env.PORT || 4000);
const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:3000';

app.use(
  cors({
    origin: clientOrigin,
    credentials: false,
  })
);
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

const sendServerError = (res, error, fallbackMessage) => {
  const code = error?.code;
  const rawMessage = String(error?.message || '');

  if (code === 'P2021') {
    return res.status(500).json({
      message:
        'DB 테이블이 없습니다. 서버 폴더에서 Prisma 마이그레이션(npx prisma migrate dev)을 먼저 실행해 주세요.',
    });
  }

  if (code === 'P1001') {
    return res.status(500).json({
      message:
        '데이터베이스에 연결할 수 없습니다. PostgreSQL 실행 상태와 DATABASE_URL을 확인해 주세요.',
    });
  }

  if (code === 'P1000') {
    return res.status(500).json({
      message:
        '데이터베이스 인증에 실패했습니다. DATABASE_URL의 계정/비밀번호를 확인해 주세요.',
    });
  }

  if (rawMessage.includes("Can't reach database server")) {
    return res.status(500).json({
      message:
        '데이터베이스에 연결할 수 없습니다. PostgreSQL이 실행 중인지 확인해 주세요.',
    });
  }

  return res.status(500).json({ message: fallbackMessage });
};

const validateSignup = (email, password) => {
  if (!email || !password) {
    return '이메일과 비밀번호를 입력하세요.';
  }
  if (!email.includes('@')) {
    return '올바른 이메일 형식이 아닙니다.';
  }
  if (password.length < 8) {
    return '비밀번호는 8자 이상이어야 합니다.';
  }
  if (!/[A-Z]/.test(password)) {
    return '비밀번호에 영문 대문자를 1자 이상 포함하세요.';
  }
  if (!/[a-z]/.test(password)) {
    return '비밀번호에 영문 소문자를 1자 이상 포함하세요.';
  }
  if (!/[0-9]/.test(password)) {
    return '비밀번호에 숫자를 1자 이상 포함하세요.';
  }
  if (!/[!@#$%^&*(),.?":{}|<>_\-+=~`[\]\\;/]/.test(password)) {
    return '비밀번호에 특수문자를 1자 이상 포함하세요.';
  }
  return '';
};

const toMemoResponse = (memo) => ({
  id: memo.id,
  title: memo.title,
  content: memo.content,
  createdAt: memo.createdAt,
  updatedAt: memo.updatedAt,
});

app.post('/auth/signup', async (req, res) => {
  try {
    const { email, password } = req.body;
    const validationError = validateSignup(email, password);
    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      return res.status(409).json({ message: '이미 가입된 이메일입니다.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
      },
      select: {
        id: true,
        email: true,
        createdAt: true,
      },
    });

    const token = signToken(user.id);
    return res.status(201).json({ token, user });
  } catch (error) {
    console.error('signup error', error);
    return sendServerError(res, error, '회원가입 중 오류가 발생했습니다.');
  }
});

app.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: '이메일과 비밀번호를 입력하세요.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      return res.status(404).json({ message: '가입되지 않은 이메일입니다.' });
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      return res.status(401).json({ message: '비밀번호가 올바르지 않습니다.' });
    }

    const token = signToken(user.id);
    return res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    console.error('login error', error);
    return sendServerError(res, error, '로그인 중 오류가 발생했습니다.');
  }
});

app.post('/auth/logout', (_req, res) => {
  return res.json({ message: '로그아웃되었습니다.' });
});

app.get('/auth/me', requireAuth, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { id: true, email: true, createdAt: true },
    });

    if (!user) {
      return res.status(404).json({ message: '사용자를 찾을 수 없습니다.' });
    }

    return res.json({ user });
  } catch (error) {
    console.error('me error', error);
    return sendServerError(res, error, '사용자 조회 중 오류가 발생했습니다.');
  }
});

app.get('/memos', requireAuth, async (req, res) => {
  try {
    const memos = await prisma.memo.findMany({
      where: { userId: req.userId },
      orderBy: { createdAt: 'desc' },
    });
    return res.json({ memos: memos.map(toMemoResponse) });
  } catch (error) {
    console.error('get memos error', error);
    return sendServerError(res, error, '메모 조회 중 오류가 발생했습니다.');
  }
});

app.post('/memos', requireAuth, async (req, res) => {
  try {
    const content = String(req.body.content || '').trim();
    if (!content) {
      return res.status(400).json({ message: '메모 내용을 입력하세요.' });
    }

    const memo = await prisma.memo.create({
      data: {
        title: content.slice(0, 20),
        content,
        userId: req.userId,
      },
    });
    return res.status(201).json({ memo: toMemoResponse(memo) });
  } catch (error) {
    console.error('create memo error', error);
    return sendServerError(res, error, '메모 생성 중 오류가 발생했습니다.');
  }
});

app.patch('/memos/:id', requireAuth, async (req, res) => {
  try {
    const memoId = Number(req.params.id);
    if (!Number.isInteger(memoId)) {
      return res.status(400).json({ message: '유효하지 않은 메모 ID입니다.' });
    }

    const title = String(req.body.title || '').trim();
    const content = String(req.body.content || '').trim();

    const existing = await prisma.memo.findFirst({
      where: { id: memoId, userId: req.userId },
    });
    if (!existing) {
      return res.status(404).json({ message: '메모를 찾을 수 없습니다.' });
    }

    const memo = await prisma.memo.update({
      where: { id: memoId },
      data: { title, content },
    });
    return res.json({ memo: toMemoResponse(memo) });
  } catch (error) {
    console.error('update memo error', error);
    return sendServerError(res, error, '메모 수정 중 오류가 발생했습니다.');
  }
});

app.delete('/memos/:id', requireAuth, async (req, res) => {
  try {
    const memoId = Number(req.params.id);
    if (!Number.isInteger(memoId)) {
      return res.status(400).json({ message: '유효하지 않은 메모 ID입니다.' });
    }

    const existing = await prisma.memo.findFirst({
      where: { id: memoId, userId: req.userId },
    });
    if (!existing) {
      return res.status(404).json({ message: '메모를 찾을 수 없습니다.' });
    }

    await prisma.memo.delete({ where: { id: memoId } });
    return res.json({ ok: true });
  } catch (error) {
    console.error('delete memo error', error);
    return sendServerError(res, error, '메모 삭제 중 오류가 발생했습니다.');
  }
});

app.use((err, _req, res, _next) => {
  console.error('unhandled error', err);
  res.status(500).json({ message: '서버 오류가 발생했습니다.' });
});

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
