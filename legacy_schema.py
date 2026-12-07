"""Upgrade databases created by the standalone tavern before Manager integration."""


def columns(db, table):
    return {row[1] for row in db.execute(f'PRAGMA table_info("{table}")')}


def add_columns(db, table, definitions):
    existing = columns(db, table)
    added = set()
    if existing:
        for definition in definitions:
            name = definition.split()[0]
            if name not in existing:
                db.execute(f'ALTER TABLE "{table}" ADD COLUMN {definition}')
                added.add(name)
    return added


def upgrade(db):
    # Acquire the lock before inspecting the schema so two startups can safely race.
    with db:
        db.execute("BEGIN IMMEDIATE")
        user_fields = add_columns(db, "users", (
            "email TEXT", "real_name TEXT NOT NULL DEFAULT ''", "student_id TEXT NOT NULL DEFAULT ''",
            "is_banned INTEGER NOT NULL DEFAULT 0", "banned_reason TEXT NOT NULL DEFAULT ''",
            "banned_at INTEGER", "created_at INTEGER NOT NULL DEFAULT 0", "updated_at INTEGER NOT NULL DEFAULT 0",
        ))
        add_columns(db, "profiles", ("real_name TEXT NOT NULL DEFAULT ''", "student_id TEXT NOT NULL DEFAULT ''"))
        if "email" in user_fields and columns(db, "registered_members"):
            db.execute("""UPDATE users SET (email,real_name,student_id) = (
                SELECT lower(trim(email)),real_name,student FROM registered_members WHERE student=users.name
            ) WHERE name IN (SELECT student FROM registered_members)""")
            db.execute("""CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
                ON users(lower(email)) WHERE email IS NOT NULL AND email != ''""")
            if columns(db, "profiles"):
                db.execute("""UPDATE profiles SET (real_name,student_id) = (
                    SELECT real_name,student FROM registered_members WHERE student=profiles.name
                ) WHERE name IN (SELECT student FROM registered_members)""")

        quest_fields = add_columns(db, "quests", (
            "capacity INTEGER NOT NULL DEFAULT 1 CHECK(capacity >= 1)",
            "status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','withdrawn'))",
            "created_by_id INTEGER", "created_by_name TEXT NOT NULL DEFAULT ''", "created_at INTEGER NOT NULL DEFAULT 0",
            "updated_by_id INTEGER", "updated_by_name TEXT NOT NULL DEFAULT ''", "updated_at INTEGER NOT NULL DEFAULT 0",
            "withdrawn_by_id INTEGER", "withdrawn_by_name TEXT NOT NULL DEFAULT ''", "withdrawn_at INTEGER",
            "withdrawn_reason TEXT NOT NULL DEFAULT ''",
        ))
        if "capacity" in quest_fields and columns(db, "progress"):
            db.execute("UPDATE quests SET capacity=max(1,(SELECT count(*) FROM progress WHERE quest=quests.id))")

        submission_fields = add_columns(db, "submissions", (
            "submitted_at INTEGER NOT NULL DEFAULT 0",
            "review_status TEXT NOT NULL DEFAULT 'pending' CHECK(review_status IN ('pending','approved','rejected'))",
            "review_note TEXT NOT NULL DEFAULT ''", "reviewed_by_id INTEGER",
            "reviewed_by_name TEXT NOT NULL DEFAULT ''", "reviewed_at INTEGER",
        ))
        if "review_status" in submission_fields and columns(db, "progress"):
            # Before reviews, a completed delivery already paid out its reward.
            db.execute("""UPDATE submissions SET review_status='approved', submitted_at=(
                SELECT updated FROM progress WHERE progress.name=submissions.name AND quest=submissions.quest
            ) WHERE EXISTS (SELECT 1 FROM progress WHERE progress.name=submissions.name
                            AND quest=submissions.quest AND status='done')""")

        add_columns(db, "rewards", ("stock INTEGER NOT NULL DEFAULT 1 CHECK(stock >= 0)",))
        if add_columns(db, "mail_config", ("use_override INTEGER NOT NULL DEFAULT 0",)):
            db.execute("UPDATE mail_config SET use_override=1 WHERE host!='' AND sender!=''")
        for table in ("registration_codes", "password_reset_codes"):
            if "student" in columns(db, table):
                db.execute(f'ALTER TABLE "{table}" RENAME COLUMN student TO username')
