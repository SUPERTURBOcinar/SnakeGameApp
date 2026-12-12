const express = require('express');
const http = require('http');
const fs = require('fs');
const { Server } = require('socket.io');
const path = require('path');
const {
  BASE_RADIUS,
  BASE_SCORE,
  calcRadius,
  calcTargetTrailLength,
  canBoost,
  isOutOfBounds,
  checkBodyCollision,
  buildLeaderboard
} = require('./public/js/gameRules');
const {
  resolveSiteUrl,
  buildRobotsTxt,
  buildSitemapXml,
  injectSiteUrl
} = require('./lib/seo');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const indexHtmlTemplate = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');

app.get('/robots.txt', (req, res) => {
  const siteUrl = resolveSiteUrl(req, process.env.APP_URL);
  res.type('text/plain; charset=utf-8').send(buildRobotsTxt(siteUrl));
});

app.get('/sitemap.xml', (req, res) => {
  const siteUrl = resolveSiteUrl(req, process.env.APP_URL);
  res.type('application/xml; charset=utf-8').send(buildSitemapXml(siteUrl));
});

app.get(['/', '/index.html'], (req, res) => {
  const siteUrl = resolveSiteUrl(req, process.env.APP_URL);
  res.type('text/html; charset=utf-8').send(injectSiteUrl(indexHtmlTemplate, siteUrl));
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('/favicon.ico', (req, res) => res.sendFile(path.join(__dirname, 'favicon.ico')));

const MAP_WIDTH = 4000;
const MAP_HEIGHT = 4000;
const MAX_FOOD = 520;

let players = {};
let foods = [];

function getRandomColor() {
  const colors = ['#22c55e', '#ef4444', '#f97316', '#06b6d4', '#a855f7', '#eab308', '#ec4899'];
  return colors[Math.floor(Math.random() * colors.length)];
}

function spawnFood() {
  const isSpecial = Math.random() < 0.12;
  return {
    id: Math.random().toString(36).substr(2, 9),
    x: Math.random() * (MAP_WIDTH - 80) + 40,
    y: Math.random() * (MAP_HEIGHT - 80) + 40,
    color: getRandomColor(),
    size: isSpecial ? Math.random() * 4 + 9 : Math.random() * 2.5 + 5,
    value: isSpecial ? 5 : 1
  };
}

for (let i = 0; i < MAX_FOOD; i++) foods.push(spawnFood());

io.on('connection', (socket) => {
  socket.on('join-game', (data) => {
    const safeData = data && typeof data === 'object' ? data : {};
    const name = String(safeData.name || '').trim().slice(0, 14) || 'Misafir Yılan';
    const color = safeData.color || '#ff9500';
    const startX = Math.random() * (MAP_WIDTH - 800) + 400;
    const startY = Math.random() * (MAP_HEIGHT - 800) + 400;
    const initialLen = calcTargetTrailLength(BASE_SCORE);

    players[socket.id] = {
      id: socket.id,
      name: name,
      x: startX,
      y: startY,
      angle: 0,
      speed: 3.6,
      normalSpeed: 3.6,
      boostSpeed: 6.6,
      isBoosting: false,
      radius: BASE_RADIUS,
      score: BASE_SCORE,
      color: color,
      isBot: false,
      trail: Array.from({ length: initialLen }, () => ({ x: startX, y: startY }))
    };
  });

  socket.on('player-update', (data) => {
    const player = players[socket.id];
    if (!player || !data || typeof data !== 'object') return;
    if (typeof data.angle === 'number' && Number.isFinite(data.angle)) {
      player.angle = data.angle;
    }
    player.isBoosting = !!(data.isBoosting && canBoost(player.score));
    player.speed = player.isBoosting ? player.boostSpeed : player.normalSpeed;
  });

  socket.on('disconnect', () => { delete players[socket.id]; });
});

function killPlayer(deadPlayerId, killerId) {
  const deadPlayer = players[deadPlayerId];
  const killer = players[killerId];
  if (!deadPlayer) return;

  if (deadPlayer.trail) {
    deadPlayer.trail.forEach((point, index) => {
      if (index % 3 === 0) {
        foods.push({
          id: Math.random().toString(36).substr(2, 9),
          x: point.x + (Math.random() * 24 - 12),
          y: point.y + (Math.random() * 24 - 12),
          color: deadPlayer.color === 'rainbow' ? getRandomColor() : deadPlayer.color,
          size: Math.random() * 3.5 + 7,
          value: 2
        });
      }
    });
  }

  if (killer) io.emit('player-killed', { killer: killer.name, victim: deadPlayer.name });
  io.to(deadPlayerId).emit('game-over', { killer: killer ? killer.name : null });
  delete players[deadPlayerId];
}

setInterval(() => {
  for (let id in players) {
    let player = players[id];
    if (!player) continue;

    player.x += Math.cos(player.angle) * player.speed;
    player.y += Math.sin(player.angle) * player.speed;

    if (isOutOfBounds(player.x, player.y, MAP_WIDTH, MAP_HEIGHT)) {
      killPlayer(id, null);
      continue;
    }

    player.trail.unshift({ x: player.x, y: player.y });
    const targetTrailLength = calcTargetTrailLength(player.score);
    while (player.trail.length > targetTrailLength) player.trail.pop();
    player.radius = calcRadius(player.score);

    if (player.isBoosting && canBoost(player.score)) {
      player.score -= 0.14;
      if (!canBoost(player.score)) {
        player.isBoosting = false;
        player.speed = player.normalSpeed;
      }
      if (Math.random() < 0.6) {
        const lastPart = player.trail[player.trail.length - 1];
        foods.push({
          id: Math.random().toString(36).substr(2, 9),
          x: lastPart ? lastPart.x : player.x,
          y: lastPart ? lastPart.y : player.y,
          color: player.color === 'rainbow' ? getRandomColor() : player.color,
          size: 5,
          value: 1
        });
      }
    } else if (player.isBoosting && !canBoost(player.score)) {
      player.isBoosting = false;
      player.speed = player.normalSpeed;
    }

    for (let i = foods.length - 1; i >= 0; i--) {
      let food = foods[i];
      if (Math.hypot(player.x - food.x, player.y - food.y) < player.radius + food.size) {
        player.score += food.value;
        foods.splice(i, 1);
        if (foods.length < MAX_FOOD) foods.push(spawnFood());
      }
    }

    for (let otherId in players) {
      if (id !== otherId) {
        let otherPlayer = players[otherId];
        if (otherPlayer && checkBodyCollision(player.x, player.y, player.radius, otherPlayer.trail, otherPlayer.radius)) {
          killPlayer(id, otherId);
          break;
        }
      }
    }
  }

  const leaderboard = buildLeaderboard(players, 10);

  io.emit('game-tick', { players, foods, leaderboard, mapSize: { width: MAP_WIDTH, height: MAP_HEIGHT } });
}, 1000 / 30);

const PORT = process.env.PORT || 3000;

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Sunucu ${PORT} portunda başarıyla çalışıyor.`);
});
