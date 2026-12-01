#!/usr/bin/env bash
# One-time setup of an exe.dev VM to build and serve the sermon pages from /srv/sermones.
# Safe to run again. Expects: this repo cloned at /srv/sermones (via the exe.dev GitHub
# integration remote https://github.int.exe.xyz/zenitramf/sermones.git), the Obsidian vault
# synced to /home/exedev/vaults/Sermons, and nginx + ImageMagick installed (exeuntu has both).
set -euo pipefail
REPO=/srv/sermones
SKILL=$REPO/.agents/skills/sermon-html

# The sermon command
chmod +x "$SKILL/scripts/sermon.py"
sudo ln -sfn "$SKILL/scripts/sermon.py" /usr/local/bin/sermon

# Shelley: the skill (user-level, so it's available in every conversation) and a pointer in AGENTS.md
ln -sfn "$SKILL" "$HOME/.config/shelley/sermon-html"
AGENTS="$HOME/.config/shelley/AGENTS.md"
grep -q 'srv/sermones' "$AGENTS" 2>/dev/null || cat >>"$AGENTS" <<'EOF'

## Sermon pages
This VM builds and serves the pastor's sermon pages. The site and its tools live in the git
repository /srv/sermones (read /srv/sermones/AGENTS.md before changing anything there). To turn a
sermon's notes into a page, use the sermon-html skill. Commit and push every change to that repo.
EOF

# Web server: nginx serves the repository on port 8000 (the exe.dev proxy port)
sudo ln -sfn "$REPO/deploy/nginx-sermones.conf" /etc/nginx/sites-enabled/sermones
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl enable --quiet nginx
sudo systemctl restart nginx
echo "OK: http://localhost:8000/ serves $REPO"
