#!/usr/bin/env bash
# One-time setup of an exe.dev VM to build and serve the sermon pages from /srv/sermones.
# Safe to run again. Expects: this repo cloned at /srv/sermones (via the exe.dev GitHub
# integration remote https://github.int.exe.xyz/zenitramf/sermones.git), the Obsidian vault
# synced to /home/exedev/vaults/Sermons, the Bible database at /srv/verse-copier/bible.sqlite, nginx and
# Node 22.23.4 or later installed, and Shelley running (it has the Canva connection for the slides; sign in at the end).
set -euo pipefail
REPO=/srv/sermones
SKILLS=$REPO/.agents/skills

# The commands
(cd "$REPO" && npm ci --no-fund --no-audit)
chmod +x "$REPO/tools/sermon.ts"
sudo ln -sfn "$REPO/tools/sermon.ts" /usr/local/bin/sermon
sudo rm -f /usr/local/bin/sermon-slides # older setups: it ran Claude Code

# Shelley: the skills (user-level, so they're available in every conversation) and a pointer in AGENTS.md
rm -f "$HOME/.config/shelley/sermon-html" # its name until December 2026
for s in sermon-publish sermon-slides; do ln -sfn "$SKILLS/$s" "$HOME/.config/shelley/$s"; done
AGENTS="$HOME/.config/shelley/AGENTS.md"
if ! grep -q 'sermon-publish' "$AGENTS" 2>/dev/null; then
  # Replace an older version of this section, if any
  # (only up to the next heading: what follows isn't ours)
  sed -i '/^## Sermon pages$/,/^## /{/^## Sermon pages$/d;/^## /!d}' "$AGENTS" 2>/dev/null || true
  cat >>"$AGENTS" <<'EOF'
## Sermon pages
This VM builds and serves the pastor's sermon pages. The site and its tools live in the git
repository /srv/sermones (read /srv/sermones/AGENTS.md before changing anything there).
- Notes -> pulpit web page: `sermon publish <yyyy-MM-dd>` (the sermon-publish skill). Never write a page by hand.
- Notes -> verse and title slides in Canva: the sermon-slides skill, with the `canva` MCP server
  (`shelley mcp list canva`). Never run Claude Code (`claude`) for it.
Commit and push every change to that repo.
EOF
fi

# Shelley: Canva's MCP server, for the slides. It goes through the sermon agent (obsidian-sermon-tools) on this VM, which
# holds the sign-in: Canva doesn't accept Shelley's own address for one.
export SHELLEY_SOCKET="${SHELLEY_SOCKET:-$HOME/.config/shelley/shelley.sock}"
if ! shelley mcp -url "unix://$SHELLEY_SOCKET" list | grep -q '^canva '; then
  shelley mcp -url "unix://$SHELLEY_SOCKET" add canva -d "Canva, signed in to the pastor's account: designs, folders, exports. Used for the weekly sermon slides." http://127.0.0.1:8020/canva/mcp
fi

# Web server: nginx serves the newest build on port 8000 (the exe.dev proxy port)
sermon rebuild
sudo ln -sfn "$REPO/deploy/nginx-sermones.conf" /etc/nginx/sites-enabled/sermones
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl enable --quiet nginx
sudo systemctl restart nginx
echo "Canva: sign in once at https://zen-sermons-sync.exe.xyz/__exe.dev/login?redirect=/agent/canva/connect"
echo "OK: http://localhost:8000/ serves $REPO/.site/current"
