const express = require("express");
const db = require("./db");
const { requireAuth } = require("./auth");
const { publicUser } = require("./authRoutes");

const router = express.Router();

function otherPartyId(conn, myId) {
  return conn.user_a_id === myId ? conn.user_b_id : conn.user_a_id;
}

function connectionRow(aId, bId) {
  const a = Math.min(aId, bId);
  const b = Math.max(aId, bId);
  return { a, b };
}

/* ---------- Location (self) ---------- */

// A user pushes their own current position here. Nothing is stored, and
// anyone who had been able to see this user immediately stops seeing fresh
// data, the moment sharing is turned off.
router.post("/location", requireAuth, (req, res) => {
  const me = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
  if (!me.sharing_enabled) {
    return res.status(403).json({ error: "Turn on location sharing first." });
  }

  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  const accuracy = req.body.accuracy != null ? Number(req.body.accuracy) : null;

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return res.status(400).json({ error: "Invalid latitude." });
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return res.status(400).json({ error: "Invalid longitude." });
  }

  db.prepare(
    `INSERT INTO locations (user_id, lat, lng, accuracy, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       lat = excluded.lat, lng = excluded.lng, accuracy = excluded.accuracy,
       updated_at = datetime('now')`
  ).run(req.user.id, lat, lng, accuracy);

  res.json({ message: "Location updated." });
});

// Turn sharing on/off. Turning it off deletes the stored location outright,
// so no stale fix lingers for connections to see.
router.post("/sharing", requireAuth, (req, res) => {
  const enabled = !!req.body.enabled;
  db.prepare("UPDATE users SET sharing_enabled = ? WHERE id = ?").run(enabled ? 1 : 0, req.user.id);
  if (!enabled) {
    db.prepare("DELETE FROM locations WHERE user_id = ?").run(req.user.id);
  }
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
  res.json({ user: publicUser(row) });
});

/* ---------- Invites ---------- */

router.post("/invites", requireAuth, (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "A valid email is required." });
  }
  if (email === req.user.email) {
    return res.status(400).json({ error: "You cannot invite yourself." });
  }

  const target = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (target) {
    const { a, b } = connectionRow(req.user.id, target.id);
    const existing = db
      .prepare("SELECT id FROM connections WHERE user_a_id = ? AND user_b_id = ?")
      .get(a, b);
    if (existing) return res.status(409).json({ error: "You are already connected with this person." });
  }

  const token = db.newToken();
  const info = db
    .prepare(
      "INSERT INTO invites (token, owner_user_id, invitee_email) VALUES (?, ?, ?)"
    )
    .run(token, req.user.id, email);

  res.status(201).json({
    invite: { id: info.lastInsertRowid, token, invitee_email: email, status: "pending" },
  });
});

router.get("/invites/sent", requireAuth, (req, res) => {
  const invites = db
    .prepare(
      "SELECT id, token, invitee_email, status, created_at FROM invites WHERE owner_user_id = ? ORDER BY created_at DESC"
    )
    .all(req.user.id);
  res.json({ invites });
});

router.delete("/invites/:id", requireAuth, (req, res) => {
  const invite = db.prepare("SELECT * FROM invites WHERE id = ?").get(req.params.id);
  if (!invite || invite.owner_user_id !== req.user.id) {
    return res.status(404).json({ error: "Invite not found." });
  }
  db.prepare("UPDATE invites SET status = 'revoked' WHERE id = ?").run(invite.id);
  res.json({ message: "Invite revoked." });
});

// Public preview of an invite (no auth) so the accept page can show who sent it.
router.get("/invites/:token", (req, res) => {
  const invite = db
    .prepare(
      `SELECT invites.*, users.name AS owner_name FROM invites
       JOIN users ON users.id = invites.owner_user_id
       WHERE token = ?`
    )
    .get(req.params.token);
  if (!invite) return res.status(404).json({ error: "This invite link is not valid." });
  res.json({
    invite: {
      token: invite.token,
      owner_name: invite.owner_name,
      invitee_email: invite.invitee_email,
      status: invite.status,
    },
  });
});

router.post("/invites/:token/accept", requireAuth, (req, res) => {
  const invite = db.prepare("SELECT * FROM invites WHERE token = ?").get(req.params.token);
  if (!invite) return res.status(404).json({ error: "This invite link is not valid." });
  if (invite.status !== "pending") {
    return res.status(400).json({ error: "This invite has already been used or revoked." });
  }
  if (invite.invitee_email !== req.user.email) {
    return res.status(403).json({
      error: `This invite was sent to ${invite.invitee_email}. Please log in with that email to accept it.`,
    });
  }
  if (invite.owner_user_id === req.user.id) {
    return res.status(400).json({ error: "You cannot accept your own invite." });
  }

  const { a, b } = connectionRow(invite.owner_user_id, req.user.id);
  const create = db.transaction(() => {
    db.prepare("UPDATE invites SET status = 'accepted' WHERE id = ?").run(invite.id);
    db.prepare(
      "INSERT OR IGNORE INTO connections (user_a_id, user_b_id) VALUES (?, ?)"
    ).run(a, b);
  });
  create();

  res.json({ message: "Connection accepted." });
});

/* ---------- Connections ---------- */

router.get("/connections", requireAuth, (req, res) => {
  const rows = db
    .prepare("SELECT * FROM connections WHERE user_a_id = ? OR user_b_id = ?")
    .all(req.user.id, req.user.id);

  const connections = rows.map((c) => {
    const otherId = otherPartyId(c, req.user.id);
    const other = db.prepare("SELECT * FROM users WHERE id = ?").get(otherId);
    const loc =
      other.sharing_enabled
        ? db.prepare("SELECT lat, lng, accuracy, updated_at FROM locations WHERE user_id = ?").get(otherId)
        : null;
    return {
      connection_id: c.id,
      user: { id: other.id, name: other.name, email: other.email },
      sharing_enabled: !!other.sharing_enabled,
      location: loc || null,
    };
  });

  res.json({ connections });
});

router.delete("/connections/:id", requireAuth, (req, res) => {
  const conn = db.prepare("SELECT * FROM connections WHERE id = ?").get(req.params.id);
  if (!conn || (conn.user_a_id !== req.user.id && conn.user_b_id !== req.user.id)) {
    return res.status(404).json({ error: "Connection not found." });
  }
  db.prepare("DELETE FROM connections WHERE id = ?").run(conn.id);
  res.json({ message: "Connection removed." });
});

module.exports = router;
