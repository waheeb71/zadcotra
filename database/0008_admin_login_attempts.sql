CREATE TABLE admin_login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username_lower TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX admin_login_attempts_username_time ON admin_login_attempts (username_lower, attempted_at);
