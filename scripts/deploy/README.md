# Auto-Deployment Setup

This directory contains scripts for automatically deploying Red Cliff Record when changes are pushed to the main branch.

## PM2 Setup (Recommended)

### Prerequisites

1. Install PM2 globally:

   ```bash
   npm install -g pm2
   ```

2. Ensure Git is configured with proper credentials to pull from your repository.

3. Install the Bun version pinned in the root `package.json` under `packageManager`. Run `bun --version` as the deployment user to verify it before starting PM2.

### Initial Build

Before running the deployment setup, you need to build the application:

```bash
bun run build
```

This creates the production build in the `dist/` directory.

### Optional native server

Bun's ahead-of-time compiler targets the build machine. On the Mac mini, test `bun run build:aot` and `bun run test:aot` in a separate checkout first. The smoke test uses temporary settings and a random port. The build also produces `build/rcr` for local CLI use.

To opt in, set `RCR_SERVER_AOT=1` in the deployment checkout's `.env`, run `bun run build`, then restart `red-cliff-record` after the build succeeds. Future monitor builds compile the server after Vite. An explicit native start fails if its binary is missing. For rollback, remove the flag and restart the app to use `server.ts` with the existing Vite build.

### Installation

1. Clone the repository and navigate to it:

   ```bash
   cd /path/to/red-cliff-record
   ```

2. Run the setup script:

   ```bash
   ./scripts/deploy/setup-pm2.sh
   ```

   This will:
   - Start both the application and auto-deployment monitor
   - Save the PM2 configuration
   - Configure PM2 to start on system boot

3. Follow the instructions from `pm2 startup` to enable auto-start on boot.

### Configuration

The `ecosystem.config.cjs` file in the root directory manages:

- **red-cliff-record**: The main application (`bun run start` selects the source or native server)
- **red-cliff-zero-cache**: Bun launches the separate Node.js Zero sync engine, which replicates the entity graph to clients. The app cannot load data without it; database prerequisites (`wal_level`, publication, `ZERO_*` variables) are in the main `README.md` → Zero Sync Engine
- **red-cliff-deploy**: The auto-deployment monitor that checks for updates every 60 seconds

The `prebuild` hook restarts Zero and waits for its local readiness endpoint before the deployment build writes any output. It runs only when the build belongs to this checkout's deployment monitor. Ordinary local and CI builds do not touch PM2. This keeps new clients from connecting to an older Zero server.

The running monitor reads the hook from `package.json` on each `bun run build`, so changes to the hook take effect after a pull without restarting the monitor. A failed restart or readiness check blocks the build. A pending commit in `.zero-cache/pending-deploy-commit` lets retries wait for a slow Zero startup without restarting it again. The hook clears the marker once Zero is ready.

Zero needs at least five ChangeDB connections plus one per view-syncer. The two workers in `.env.example` require at least seven ChangeDB connections, in addition to upstream and CVR database connections. `ZERO_CHANGE_MAX_CONNS` does not limit ChangeDB usage.

The monitor restarts the app after each successful build. After a manual `bun run build` on the host, run `pm2 restart red-cliff-record` to serve the new build.

Three of the moving parts sit outside the auto-deploy loop:

- The monitor holds its loaded copy of `auto-deploy.sh` in memory, so edits to the script (new deploy steps included) take effect only after `pm2 restart red-cliff-deploy`.
- `pm2 restart` only touches processes pm2 already knows about, so apps added to `ecosystem.config.cjs` must be registered with `pm2 start ecosystem.config.cjs`, then persisted with `pm2 save`.
- PM2 keeps an app's registered options through `pm2 restart`, including its file watcher. To apply changed options from `ecosystem.config.cjs`, run `pm2 delete <name>`, `pm2 start ecosystem.config.cjs --only <name>`, then `pm2 save`.

### Logging

Logs live in the `logs/` directory.

**Log Files:**

- `errors.log` — Application errors
- `output.log` — Application stdout
- `combined.log` — Merged stdout and stderr for the app
- `zero-cache-errors.log` — Sync engine errors
- `zero-cache-output.log` — Sync engine stdout
- `zero-cache-combined.log` — Merged logs for the sync engine
- `deploy-error.log` — Deployment script errors
- `deploy-out.log` — Deployment script stdout
- `deploy-combined.log` — Merged logs for deployment script

### Log Rotation

PM2 does **not** rotate logs on its own. Rotation is handled by the `pm2-logrotate` module, which `setup-pm2.sh` installs and configures:

- `max_size`: 10M — rotate a file once it crosses 10MB
- `retain`: 7 — keep the last 7 rotated files per stream
- `compress`: true — gzip rotated files
- `rotateInterval`: daily at midnight

Tune these with `pm2 set pm2-logrotate:<key> <value>`. Verify with `pm2 conf pm2-logrotate`.

Force an immediate rotation for testing:

```bash
pm2 reloadLogs
```

### Managing the Services

- **Check status**: `pm2 status`
- **View all logs**: `pm2 logs`
- **View app logs**: `pm2 logs red-cliff-record`
- **View deploy logs**: `pm2 logs red-cliff-deploy`
- **Restart all**: `pm2 restart all`
- **Stop all**: `pm2 stop all`
- **Real-time monitoring**: `pm2 monit`

## Manual Testing

To test the auto-deployment script manually:

```bash
cd /path/to/red-cliff-record
./scripts/deploy/auto-deploy.sh
```

The script will check for updates every 60 seconds and automatically pull, build, and restart the application when changes are detected on the main branch.

## Troubleshooting

### Application won't start

1. Check if the build exists: `ls -la dist/server/server.js`
2. If missing, run: `bun run build`
3. Check PM2 logs: `pm2 logs red-cliff-record`
4. Verify environment variables are set correctly

### Auto-deployment not working

1. Check deployment logs: `pm2 logs red-cliff-deploy`
2. Verify Git remote is configured: `git remote -v`
3. Test manual deployment: `./scripts/deploy/auto-deploy.sh`
4. Ensure the script has execute permissions: `chmod +x scripts/deploy/auto-deploy.sh`

### PM2 not starting on boot

1. Run: `pm2 startup` and follow the instructions
2. Save PM2 state: `pm2 save`
3. Check if startup script is installed: `pm2 list` should show processes
