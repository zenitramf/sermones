#!/usr/bin/env bash
# One-time setup of an exe.dev VM to build and serve the sermon pages from /srv/sermones.
# Safe to run again. Expects: this repo cloned at /srv/sermones (via the exe.dev GitHub
# integration remote https://github.int.exe.xyz/zenitramf/sermones.git), the Obsidian vault
# synced to /home/exedev/vaults/Sermons, nginx + ImageMagick installed (exeuntu has both), and,
# for the Canva slides, Claude Code (`claude`) signed in to a claude.ai account with Canva connected.
set -euo pipefail
REPO=/srv/sermones
SKILLS=$REPO/.agents/skills

# The commands
chmod +x "$SKILLS/sermon-html/scripts/sermon.py" "$SKILLS/sermon-slides/scripts/sermon-slides.py"
sudo ln -sfn "$SKILLS/sermon-html/scripts/sermon.py" /usr/local/bin/sermon
sudo ln -sfn "$SKILLS/sermon-slides/scripts/sermon-slides.py" /usr/local/bin/sermon-slides

# Shelley: the skills (user-level, so they're available in every conversation) and a pointer in AGENTS.md
for s in sermon-html sermon-slides; do ln -sfn "$SKILLS/$s" "$HOME/.config/shelley/$s"; done
AGENTS="$HOME/.config/shelley/AGENTS.md"
if ! grep -q 'sermon-slides' "$AGENTS" 2>/dev/null; then
  # Replace an older version of this section, if any
  sed -i '/^## Sermon pages$/,$d' "$AGENTS" 2>/dev/null || true
  cat >>"$AGENTS" <<'EOF'
## Sermon pages
This VM builds and serves the pastor's sermon pages. The site and its tools live in the git
repository /srv/sermones (read /srv/sermones/AGENTS.md before changing anything there).
- Notes -> pulpit web page: the sermon-html skill.
- Notes -> verse and title slides in Canva: the sermon-slides skill (runs Claude Code, which has
  the Canva connector).
Commit and push every change to that repo.
EOF
fi

# Web server: nginx serves the repository on port 8000 (the exe.dev proxy port)
sudo ln -sfn "$REPO/deploy/nginx-sermones.conf" /etc/nginx/sites-enabled/sermones
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl enable --quiet nginx
sudo systemctl restart nginx
echo "OK: http://localhost:8000/ serves $REPO"
