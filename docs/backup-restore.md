# Database backups

A GitHub Actions job (`.github/workflows/db-backup.yml`) backs up the Supabase database every night at 02:17 Baku time.
Each run also restores the backup into a throwaway database and checks that every table has the same number of rows as the live one, so a green run means the backup is usable.
Backups are encrypted and kept for 30 days under **Actions → Database backup → (a run) → Artifacts**.
The job also keeps the free Supabase project from pausing.

## Setup (once)

Repository → Settings → Secrets and variables → Actions → **New repository secret**:

| Name | Value |
|---|---|
| `SUPABASE_DB_URL` | Supabase dashboard → **Connect** → **Session pooler** connection string, with the database password filled in |
| `BACKUP_PASSPHRASE` | A long password you choose. **Also keep it somewhere safe outside GitHub**: without it the backups cannot be opened. |

If you don't know the database password: Supabase → Project Settings → Database → Reset database password. The app does not use it, so resetting is safe.

## Restore

1. Download the artifact (a `.zip` containing `agropilot-db-….tar.gz.gpg`) and unzip it.
2. Decrypt and unpack:
   ```sh
   gpg -d agropilot-db-XXXX.tar.gz.gpg | tar -xz   # asks for BACKUP_PASSPHRASE; creates backup/
   ```
3. Load it into an **empty** Supabase project (a new project, or one after a reset):
   ```sh
   cd backup
   psql --single-transaction --variable ON_ERROR_STOP=1 \
     --file roles.sql --file schema.sql \
     --command 'SET session_replication_role = replica' \
     --file data.sql --dbname "<new project's Session pooler connection string>"
   ```
4. Point Vercel's `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` at the new project and redeploy.
   User logins (passwords) are part of the backup, so people sign in as before.
