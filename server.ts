import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import express from 'express';
import type {NextFunction, Request, Response} from 'express';
import {createServer as createViteServer} from 'vite';
import {WebSocket, WebSocketServer} from 'ws';

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const ADMIN_SETUP_PASSCODE = process.env.ADMIN_SETUP_PASSCODE?.trim() || '';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, {recursive: true});
}

const DB_PATH = path.join(DATA_DIR, 'ulpathalagama.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL DEFAULT '',
    village_zone TEXT NOT NULL DEFAULT 'Ulpathalagama',
    phone TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL CHECK(role IN ('member', 'admin')),
    admin_seat_title TEXT NOT NULL DEFAULT '',
    admin_seat_key TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS simple_reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL,
    reporter_username TEXT NOT NULL,
    location_text TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    activity TEXT NOT NULL CHECK(activity IN ('seen', 'moving', 'damaging_property')),
    photo_url TEXT DEFAULT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected')),
    reviewed_by_id TEXT DEFAULT NULL,
    reviewed_by_username TEXT DEFAULT NULL,
    review_note TEXT NOT NULL DEFAULT '',
    reviewed_at TEXT DEFAULT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS verified_alerts (
    id TEXT PRIMARY KEY,
    report_id TEXT NOT NULL,
    location_text TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    activity TEXT NOT NULL CHECK(activity IN ('seen', 'moving', 'damaging_property')),
    photo_url TEXT DEFAULT NULL,
    review_note TEXT NOT NULL DEFAULT '',
    verified_by_username TEXT NOT NULL,
    verified_at TEXT NOT NULL
  );
`);

const DESIGNATED_ADMIN_SEATS = [
  {
    seatKey: 'seat_1',
    defaultUsername: 'admin1',
    titleEn: 'Village Coordinator (Admin 1)',
    titleSi: 'ග්‍රාමීය සම්බන්ධීකාරක (පරිපාලක 1)',
  },
  {
    seatKey: 'seat_2',
    defaultUsername: 'admin2',
    titleEn: 'Wildlife Liaison (Admin 2)',
    titleSi: 'වනජීවී සම්බන්ධීකාරක (පරිපාලක 2)',
  },
  {
    seatKey: 'seat_3',
    defaultUsername: 'admin3',
    titleEn: 'Night Patrol Lead (Admin 3)',
    titleSi: 'රාත්‍රී මුර නායක (පරිපාලක 3)',
  },
] as const;

function seedInitialVerifiedAlert() {
  const countRow = db
    .prepare('SELECT COUNT(*) AS count FROM verified_alerts')
    .get() as {count: number};

  if (countRow.count === 0) {
    const t1 = new Date(Date.now() - 40 * 60 * 1000).toISOString();
    const observed = new Date(Date.now() - 50 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO verified_alerts (
        id, report_id, location_text, observed_at, activity, photo_url,
        review_note, verified_by_username, verified_at
      ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
    ).run(
      'alert_seed_1',
      'seed_report_1',
      'Ulpathalagama Wewa Bund Road (near spillway)',
      observed,
      'moving',
      'Please avoid the tank bund road this evening and use the main village road.',
      'Village Committee',
      t1,
    );
  }
}

seedInitialVerifiedAlert();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, hashHex] = storedHash.split(':');
  if (!salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

interface SessionPayload {
  uid: string;
  role: 'member' | 'admin';
  exp: number;
}

function signToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(data)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface AuthenticatedUser {
  id: string;
  username: string;
  fullName: string;
  role: 'member' | 'admin';
  adminSeatTitle: string;
  adminSeatKey: string;
  createdAt: string;
}

interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
}

function getUserById(id: string): AuthenticatedUser | null {
  const row = db
    .prepare(
      `SELECT id, username, full_name, role, admin_seat_title, admin_seat_key, created_at
       FROM users WHERE id = ?`,
    )
    .get(id) as
    | {
        id: string;
        username: string;
        full_name: string;
        role: 'member' | 'admin';
        admin_seat_title: string;
        admin_seat_key: string;
        created_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name || row.username,
    role: row.role,
    adminSeatTitle: row.admin_seat_title,
    adminSeatKey: row.admin_seat_key,
    createdAt: row.created_at,
  };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({error: 'Please sign in first'});
    return;
  }
  const token = header.slice(7).trim();
  const session = verifyToken(token);
  if (!session) {
    res.status(401).json({error: 'Session expired. Please sign in again.'});
    return;
  }
  const user = getUserById(session.uid);
  if (!user) {
    res.status(401).json({error: 'Account not found'});
    return;
  }
  req.user = user;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.user || req.user.role !== 'admin') {
      res.status(403).json({error: 'Admin access required'});
      return;
    }
    next();
  });
}

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9_.-]{3,32}$/.test(username);
}

function saveValidatedPhotoDataUrl(dataUrl: unknown): string | null {
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) return null;
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim(),
  );
  if (!match) {
    throw new Error('Photo must be a JPEG, PNG, or WebP image');
  }
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 2 * 1024 * 1024) {
    throw new Error('Photo must be smaller than 2 MB');
  }
  const filename = `${crypto.randomUUID()}.${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path');
  }
  fs.writeFileSync(targetPath, buffer);
  return `/api/uploads/${filename}`;
}

function mapReportRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    reporterId: String(row.reporter_id),
    reporterUsername: String(row.reporter_username),
    locationText: String(row.location_text),
    observedAt: String(row.observed_at),
    activity: String(row.activity),
    photoUrl: row.photo_url ? String(row.photo_url) : null,
    status: String(row.status),
    reviewedByUsername: row.reviewed_by_username ? String(row.reviewed_by_username) : null,
    reviewNote: String(row.review_note || ''),
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    createdAt: String(row.created_at),
  };
}

function mapAlertRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    reportId: String(row.report_id),
    locationText: String(row.location_text),
    observedAt: String(row.observed_at),
    activity: String(row.activity),
    photoUrl: row.photo_url ? String(row.photo_url) : null,
    reviewNote: String(row.review_note || ''),
    verifiedByUsername: String(row.verified_by_username),
    verifiedAt: String(row.verified_at),
  };
}

function getBootstrapStatus() {
  const admins = db
    .prepare(
      `SELECT id, username, admin_seat_title, admin_seat_key
       FROM users WHERE role = 'admin' ORDER BY created_at ASC`,
    )
    .all() as Array<{
    id: string;
    username: string;
    admin_seat_title: string;
    admin_seat_key: string;
  }>;

  const seats = DESIGNATED_ADMIN_SEATS.map((seat) => {
    const matched = admins.find((a) => a.admin_seat_key === seat.seatKey);
    return {
      seatKey: seat.seatKey,
      titleEn: seat.titleEn,
      titleSi: seat.titleSi,
      claimed: Boolean(matched),
      username: matched ? matched.username : null,
    };
  });

  return {
    requiresSetupPasscode: Boolean(ADMIN_SETUP_PASSCODE),
    activeAdminCount: admins.length,
    minimumRequiredAdmins: 3,
    seats,
  };
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({limit: '3mb'}));

const server = http.createServer(app);
const wss = new WebSocketServer({server, path: '/ws'});

function broadcastWsEvent(type: string, payload: unknown) {
  const message = JSON.stringify({type, payload});
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({type: 'connected'}));
});

app.get('/api/uploads/:filename', (req, res) => {
  const filename = cleanString(req.params.filename, 80);
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(filename)) {
    res.status(404).end();
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).end();
    return;
  }
  res.sendFile(resolved);
});

app.get('/api/alerts', (_req, res) => {
  const alerts = db
    .prepare('SELECT * FROM verified_alerts ORDER BY verified_at DESC LIMIT 40')
    .all()
    .map((r) => mapAlertRow(r as Record<string, unknown>));
  res.json({alerts});
});

app.post('/api/auth/register', (req, res) => {
  const username = cleanString(req.body?.username, 32).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const fullName = cleanString(req.body?.fullName, 80) || username;

  if (!isValidUsername(username)) {
    res.status(400).json({
      error: 'Username must be 3-32 characters (letters, numbers, _, ., -)',
    });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({error: 'Password must be at least 8 characters'});
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    res.status(409).json({error: 'Username is already taken'});
    return;
  }

  const id = `usr_${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, username, password_hash, full_name, village_zone, phone, role, admin_seat_title, admin_seat_key, created_at)
     VALUES (?, ?, ?, ?, 'Ulpathalagama', '', 'member', '', '', ?)`,
  ).run(id, username, hashPassword(password), fullName, now);

  const user = getUserById(id)!;
  const token = signToken({
    uid: user.id,
    role: user.role,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });

  res.status(201).json({token, user});
});

app.post('/api/auth/login', (req, res) => {
  const username = cleanString(req.body?.username, 32).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    res.status(400).json({error: 'Username and password are required'});
    return;
  }

  const row = db
    .prepare('SELECT id, password_hash FROM users WHERE username = ?')
    .get(username) as {id: string; password_hash: string} | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({error: 'Invalid username or password'});
    return;
  }

  const user = getUserById(row.id)!;
  const token = signToken({
    uid: user.id,
    role: user.role,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });

  res.json({token, user});
});

app.get('/api/admin/bootstrap-status', (_req, res) => {
  res.json(getBootstrapStatus());
});

app.post('/api/admin/bootstrap-claim', (req, res) => {
  const setupPasscode =
    typeof req.body?.setupPasscode === 'string' ? req.body.setupPasscode.trim() : '';

  if (ADMIN_SETUP_PASSCODE) {
    const a = Buffer.from(setupPasscode);
    const b = Buffer.from(ADMIN_SETUP_PASSCODE);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(403).json({error: 'Invalid admin setup passcode'});
      return;
    }
  }

  const seatsInput = Array.isArray(req.body?.seats) ? req.body.seats : [];
  if (seatsInput.length === 0) {
    res.status(400).json({error: 'Provide at least one admin seat to activate'});
    return;
  }

  const createdAdmins: AuthenticatedUser[] = [];
  const errors: string[] = [];

  for (const item of seatsInput) {
    const seatKey = cleanString(item?.seatKey, 24);
    const seatDef = DESIGNATED_ADMIN_SEATS.find((s) => s.seatKey === seatKey);
    if (!seatDef) {
      errors.push('Invalid admin seat');
      continue;
    }

    const alreadyClaimed = db
      .prepare("SELECT id FROM users WHERE role = 'admin' AND admin_seat_key = ?")
      .get(seatKey);
    if (alreadyClaimed) {
      errors.push(`${seatDef.titleEn} is already activated`);
      continue;
    }

    const username = cleanString(item?.username, 32).toLowerCase() || seatDef.defaultUsername;
    const password = typeof item?.password === 'string' ? item.password : '';

    if (!isValidUsername(username)) {
      errors.push(`Invalid username for ${seatDef.titleEn}`);
      continue;
    }
    if (password.length < 8 || password.length > 128) {
      errors.push(`Password for ${seatDef.titleEn} must be at least 8 characters`);
      continue;
    }

    const taken = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (taken) {
      errors.push(`Username '${username}' is already taken`);
      continue;
    }

    const id = `adm_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (id, username, password_hash, full_name, village_zone, phone, role, admin_seat_title, admin_seat_key, created_at)
       VALUES (?, ?, ?, ?, 'Ulpathalagama', '', 'admin', ?, ?, ?)`,
    ).run(id, username, hashPassword(password), seatDef.titleEn, seatDef.titleEn, seatDef.seatKey, now);

    const created = getUserById(id);
    if (created) createdAdmins.push(created);
  }

  if (createdAdmins.length === 0) {
    res.status(400).json({error: errors[0] || 'Could not activate admin accounts'});
    return;
  }

  const primaryAdmin = createdAdmins[0];
  const token = signToken({
    uid: primaryAdmin.id,
    role: primaryAdmin.role,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });

  res.status(201).json({
    token,
    user: primaryAdmin,
    bootstrapStatus: getBootstrapStatus(),
  });
});

app.post('/api/reports', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const locationText = cleanString(req.body?.locationText, 200);
  const observedAt = cleanString(req.body?.observedAt, 64) || new Date().toISOString();
  const activity = cleanString(req.body?.activity, 32);

  if (locationText.length < 2) {
    res.status(400).json({error: 'Location is required'});
    return;
  }
  if (!['seen', 'moving', 'damaging_property'].includes(activity)) {
    res.status(400).json({error: 'Please select elephant activity'});
    return;
  }

  let photoUrl: string | null = null;
  try {
    photoUrl = saveValidatedPhotoDataUrl(req.body?.photoDataUrl);
  } catch (err) {
    res.status(400).json({error: err instanceof Error ? err.message : 'Invalid photo upload'});
    return;
  }

  const id = `rep_${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO simple_reports (
      id, reporter_id, reporter_username, location_text, observed_at,
      activity, photo_url, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
  ).run(id, user.id, user.username, locationText, observedAt, activity, photoUrl, now);

  const created = db.prepare('SELECT * FROM simple_reports WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;

  broadcastWsEvent('admin:pending_report', {id});
  res.status(201).json({report: mapReportRow(created)});
});

app.get('/api/my-reports', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const rows = db
    .prepare(
      `SELECT * FROM simple_reports
       WHERE reporter_id = ?
       ORDER BY created_at DESC
       LIMIT 30`,
    )
    .all(user.id)
    .map((r) => mapReportRow(r as Record<string, unknown>));
  res.json({reports: rows});
});

app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
  const pendingReports = db
    .prepare(
      `SELECT * FROM simple_reports
       WHERE status = 'pending'
       ORDER BY created_at DESC
       LIMIT 100`,
    )
    .all()
    .map((r) => mapReportRow(r as Record<string, unknown>));

  const recentReviewed = db
    .prepare(
      `SELECT * FROM simple_reports
       WHERE status != 'pending'
       ORDER BY reviewed_at DESC
       LIMIT 25`,
    )
    .all()
    .map((r) => mapReportRow(r as Record<string, unknown>));

  const admins = db
    .prepare(
      `SELECT id, username, full_name, role, admin_seat_title, admin_seat_key, created_at
       FROM users WHERE role = 'admin'
       ORDER BY created_at ASC`,
    )
    .all()
    .map((row) => {
      const r = row as Record<string, unknown>;
      return {
        id: String(r.id),
        username: String(r.username),
        fullName: String(r.full_name || r.username),
        role: 'admin' as const,
        adminSeatTitle: String(r.admin_seat_title || 'Admin'),
        adminSeatKey: String(r.admin_seat_key || ''),
        createdAt: String(r.created_at),
      };
    });

  res.json({
    pendingReports,
    recentReviewed,
    admins,
    bootstrapStatus: getBootstrapStatus(),
  });
});

app.post('/api/admin/reports/:id/approve', requireAdmin, (req: AuthedRequest, res) => {
  const admin = req.user!;
  const reportId = cleanString(req.params.id, 64);
  const reviewNote = cleanString(req.body?.reviewNote, 240);

  const report = db
    .prepare('SELECT * FROM simple_reports WHERE id = ?')
    .get(reportId) as Record<string, unknown> | undefined;

  if (!report) {
    res.status(404).json({error: 'Report not found'});
    return;
  }
  if (report.status !== 'pending') {
    res.status(409).json({error: 'Report already reviewed'});
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE simple_reports
     SET status = 'approved', reviewed_by_id = ?, reviewed_by_username = ?, review_note = ?, reviewed_at = ?
     WHERE id = ?`,
  ).run(admin.id, admin.username, reviewNote, now, reportId);

  const alertId = `alert_${crypto.randomUUID()}`;
  db.prepare(
    `INSERT INTO verified_alerts (
      id, report_id, location_text, observed_at, activity, photo_url,
      review_note, verified_by_username, verified_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    alertId,
    reportId,
    String(report.location_text),
    String(report.observed_at),
    String(report.activity),
    report.photo_url ? String(report.photo_url) : null,
    reviewNote,
    admin.username,
    now,
  );

  const alertRow = db
    .prepare('SELECT * FROM verified_alerts WHERE id = ?')
    .get(alertId) as Record<string, unknown>;
  const alertPayload = mapAlertRow(alertRow);

  broadcastWsEvent('alert:verified', {alert: alertPayload});
  res.json({alert: alertPayload});
});

app.post('/api/admin/reports/:id/reject', requireAdmin, (req: AuthedRequest, res) => {
  const admin = req.user!;
  const reportId = cleanString(req.params.id, 64);
  const reviewNote = cleanString(req.body?.reviewNote, 240) || 'Not verified';

  const report = db
    .prepare('SELECT * FROM simple_reports WHERE id = ?')
    .get(reportId) as Record<string, unknown> | undefined;

  if (!report) {
    res.status(404).json({error: 'Report not found'});
    return;
  }
  if (report.status !== 'pending') {
    res.status(409).json({error: 'Report already reviewed'});
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE simple_reports
     SET status = 'rejected', reviewed_by_id = ?, reviewed_by_username = ?, review_note = ?, reviewed_at = ?
     WHERE id = ?`,
  ).run(admin.id, admin.username, reviewNote, now, reportId);

  res.json({ok: true});
});

app.post('/api/admin/admins', requireAdmin, (req, res) => {
  const username = cleanString(req.body?.username, 32).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const seatTitle = cleanString(req.body?.adminSeatTitle, 64) || 'Village Admin';

  if (!isValidUsername(username)) {
    res.status(400).json({error: 'Invalid username format'});
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({error: 'Password must be at least 8 characters'});
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    res.status(409).json({error: 'Username is already taken'});
    return;
  }

  const id = `adm_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, username, password_hash, full_name, village_zone, phone, role, admin_seat_title, admin_seat_key, created_at)
     VALUES (?, ?, ?, ?, 'Ulpathalagama', '', 'admin', ?, '', ?)`,
  ).run(id, username, hashPassword(password), seatTitle, seatTitle, now);

  res.status(201).json({admin: getUserById(id)});
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ulpathalagama Elephant Alert running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
