const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static(path.join(__dirname, 'public')));
app.get('/favicon.ico', (req, res) => res.sendFile(path.join(__dirname, 'favicon.ico')));

const MAP_WIDTH = 4000;
const MAP_HEIGHT = 4000;
const MAX_FOOD = 500;

let players = {};
let foods = [];

function getRandomColor() {
  const colors = ['#00ffcc', '#ff0055', '#0099ff', '#ffcc00', '#a855f7', '#ff6600', '#33ff33'];
  return colors[Math.floor(Math.random() * colors.length)];
}

function spawnFood() {
  const isSpecial = Math.random() < 0.1;
  return {
    id: Math.random().toString(36).substr(2, 9),
    x: Math.random() * (MAP_WIDTH - 40) + 20,
    y: Math.random() * (MAP_HEIGHT - 40) + 20,
    color: getRandomColor(),
    size: isSpecial ? Math.random() * 6 + 8 : Math.random() * 3 + 4,
    value: isSpecial ? 5 : 1
  };
}

for (let i = 0; i < MAX_FOOD; i++) foods.push(spawnFood());

io.on('connection', (socket) => {
  socket.on('join-game', (data) => {
    const name = data.name || 'Misafir Yılan';
    const color = data.color || getRandomColor();
    const startX = Math.random() * (MAP_WIDTH - 600) + 300;
    const startY = Math.random() * (MAP_HEIGHT - 600) + 300;

    players[socket.id] = {
      id: socket.id,
      name: name,
      x: startX, y: startY,
      angle: 0, speed: 3.5, normalSpeed: 3.5, boostSpeed: 6.5, isBoosting: false,
      radius: 12, score: 15, color: color, isBot: false,
      trail: Array(20).fill({ x: startX, y: startY })
    };
  });

  socket.on('player-update', (data) => {
    const player = players[socket.id];
    if (!player) return;
    player.angle = data.angle;
    player.isBoosting = !!(data.isBoosting && player.score >= 20);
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
      if (index % 2 === 0) {
        foods.push({
          id: Math.random().toString(36).substr(2, 9),
          x: point.x + (Math.random() * 25 - 12.5),
          y: point.y + (Math.random() * 25 - 12.5),
          color: deadPlayer.color === 'rainbow' ? getRandomColor() : deadPlayer.color,
          size: Math.random() * 4 + 6, value: 2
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

    player.x += Math.cos(player.angle) * player.speed;
    player.y += Math.sin(player.angle) * player.speed;
    if (player.x <= 0 || player.x >= MAP_WIDTH || player.y <= 0 || player.y >= MAP_HEIGHT) {
      killPlayer(id, null);
      continue;
    }

    player.trail.unshift({ x: player.x, y: player.y });
    const targetTrailLength = Math.floor(player.score * 1.8) + 20;
    while (player.trail.length > targetTrailLength) player.trail.pop();
    player.radius = 12 + Math.min(28, Math.pow(Math.max(0, player.score - 15), 0.44) * 1.15);

    if (player.isBoosting && player.score >= 20) {
      player.score -= 0.14; // Puan daha hızlı eksilir
      if (player.score < 20) {
        player.isBoosting = false;
        player.speed = player.normalSpeed;
      }
      if (Math.random() < 0.6) { // Arkaya daha sık yem bırakır
        const lastPart = player.trail[player.trail.length - 1];
        foods.push({
          id: Math.random().toString(36).substr(2, 9),
          x: lastPart ? lastPart.x : player.x,
          y: lastPart ? lastPart.y : player.y,
          color: player.color === 'rainbow' ? getRandomColor() : player.color,
          size: 4,
          value: 1
        });
      }
    } else if (player.isBoosting && player.score < 20) {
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
        if (otherPlayer.trail) {
          for (let i = 0; i < otherPlayer.trail.length; i++) {
            const hitDist = (player.radius + (otherPlayer.radius || 12)) * 0.5;
            if (Math.hypot(player.x - otherPlayer.trail[i].x, player.y - otherPlayer.trail[i].y) < hitDist) {
              killPlayer(id, otherId);
              break;
            }
          }
        }
      }
    }
  }

  const leaderboard = Object.values(players)
    .map(p => ({ name: p.name, score: Math.floor(p.score) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  io.emit('game-tick', { players, foods, leaderboard, mapSize: { width: MAP_WIDTH, height: MAP_HEIGHT } });
}, 1000 / 30);

const PORT = process.env.PORT || 3000;

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Sunucu ${PORT} portunda başarıyla çalışıyor.`);
});
