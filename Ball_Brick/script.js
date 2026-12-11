const API_BASE = '/api';
const BRICK_COLUMNS = 7;
const BRICK_ROWS = 5;
const STARTING_LIVES = 3;

const overlay = document.getElementById('overlay');
const loadingText = document.getElementById('loading-text');
const loadingBarFill = document.getElementById('loading-bar-fill');
const titleContainer = document.getElementById('title-container');
const menu = document.getElementById('menu');
const gameHud = document.getElementById('game-hud');
const gameDialog = document.getElementById('game-dialog');
const toast = document.getElementById('toast');
const leaderboardList = document.getElementById('leaderboard-list');
const scoreValue = document.getElementById('score-value');
const livesValue = document.getElementById('lives-value');

let loadingPercentage = 0;
let gameState = 'loading';
let sessionId = null;
let score = 0;
let lives = STARTING_LIVES;
let scene;
let camera;
let renderer;
let ball;
let paddle;
let bricks = [];
let ballVX = 0;
let ballVY = 0;
let paddleTargetX = 0;
let leftPressed = false;
let rightPressed = false;
let viewWidth = 1;
let viewHeight = 1;
let lastFrameTime = 0;
let toastTimer;
let finishingSession = false;
let scoreSync = Promise.resolve();

const brickMaterials = [0xff7c59, 0xffa350, 0xffd36d, 0x80d6c2, 0x83a9ff];

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Server returned ${response.status}`);
  return body;
}

function showToast(message, duration = 3600) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), duration);
}

function showDialog({ kicker = 'ARCADE MODE', title, message, scoreText = '', actions = [] }) {
  document.getElementById('dialog-kicker').textContent = kicker;
  document.getElementById('dialog-title').textContent = title;
  document.getElementById('dialog-message').textContent = message;
  const scoreBox = document.getElementById('dialog-score');
  scoreBox.textContent = scoreText;
  scoreBox.style.display = scoreText ? 'block' : 'none';
  const actionBox = document.getElementById('dialog-actions');
  actionBox.replaceChildren();
  for (const action of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `dialog-button ${action.primary ? 'dialog-primary' : 'dialog-secondary'}`;
    button.textContent = action.label;
    button.addEventListener('click', action.onClick);
    actionBox.append(button);
  }
  gameDialog.style.display = 'flex';
}

function hideDialog() {
  gameDialog.style.display = 'none';
}

async function loadLeaderboard() {
  try {
    const { scores } = await apiRequest('/scores');
    leaderboardList.replaceChildren();
    if (!scores.length) {
      const item = document.createElement('li');
      item.className = 'leaderboard-empty';
      item.textContent = 'No scores yet. Set the first record!';
      leaderboardList.append(item);
      return;
    }
    scores.slice(0, 3).forEach((entry, index) => {
      const item = document.createElement('li');
      const name = document.createElement('span');
      const points = document.createElement('strong');
      name.textContent = `${String(index + 1).padStart(2, '0')}  ${entry.name}`;
      points.textContent = Number(entry.score).toLocaleString();
      item.append(name, points);
      leaderboardList.append(item);
    });
  } catch {
    const item = document.createElement('li');
    item.className = 'leaderboard-empty';
    item.textContent = 'Start the local game server to load scores.';
    leaderboardList.replaceChildren(item);
  }
}

function initScene() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.z = 14;
  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.domElement.setAttribute('aria-hidden', 'true');
  document.body.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const keyLight = new THREE.PointLight(0xffa36d, 110, 40);
  keyLight.position.set(-3, 6, 8);
  scene.add(keyLight);
  const fillLight = new THREE.PointLight(0x7795ff, 65, 35);
  fillLight.position.set(5, -3, 7);
  scene.add(fillLight);

  resizeScene();
  window.addEventListener('resize', resizeScene);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => { leftPressed = false; rightPressed = false; });
  requestAnimationFrame(animate);
}

function resizeScene() {
  if (!renderer || !camera) return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  viewHeight = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  viewWidth = viewHeight * camera.aspect;
  if (paddle) {
    paddle.position.y = -viewHeight / 2 + 1.05;
    if (gameState === 'playing') paddle.position.x = clamp(paddle.position.x, -viewWidth / 2 + 1.1, viewWidth / 2 - 1.1);
  }
}

function createGameObjects() {
  if (!ball) {
    const ballGeometry = new THREE.SphereGeometry(0.19, 24, 24);
    const ballMaterial = new THREE.MeshStandardMaterial({ color: 0xfff0d8, emissive: 0xff7138, emissiveIntensity: 1.4, roughness: 0.28 });
    ball = new THREE.Mesh(ballGeometry, ballMaterial);
    ball.position.set(0, -1, 0.4);
    scene.add(ball);
  }
  if (!paddle) {
    const paddleMaterial = new THREE.MeshStandardMaterial({ color: 0xff9b5b, emissive: 0x7a2e14, emissiveIntensity: 0.45, roughness: 0.35 });
    paddle = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 0.36), paddleMaterial);
    paddle.position.set(0, -4.9, 0);
    scene.add(paddle);
  }
  resizeScene();
  ball.visible = true;
  paddle.visible = true;
}

function setGameObjectsVisible(visible) {
  if (ball) ball.visible = visible;
  if (paddle) paddle.visible = visible;
  bricks.forEach(brick => { brick.visible = visible; });
}

function createBricks() {
  for (const brick of bricks) scene.remove(brick);
  bricks = [];
  const brickWidth = 0.72;
  const brickHeight = 0.34;
  const gapX = 0.11;
  const gapY = 0.17;
  const totalWidth = BRICK_COLUMNS * brickWidth + (BRICK_COLUMNS - 1) * gapX;
  const startX = -totalWidth / 2 + brickWidth / 2;
  const startY = Math.min(viewHeight / 2 - 1.3, 4.9);

  for (let row = 0; row < BRICK_ROWS; row++) {
    for (let column = 0; column < BRICK_COLUMNS; column++) {
      const material = new THREE.MeshStandardMaterial({
        color: brickMaterials[row % brickMaterials.length],
        emissive: brickMaterials[row % brickMaterials.length],
        emissiveIntensity: 0.14,
        roughness: 0.42
      });
      const brick = new THREE.Mesh(new THREE.BoxGeometry(brickWidth, brickHeight, 0.3), material);
      brick.position.set(startX + column * (brickWidth + gapX), startY - row * (brickHeight + gapY), 0);
      brick.userData.width = brickWidth;
      brick.userData.height = brickHeight;
      scene.add(brick);
      bricks.push(brick);
    }
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function serveBall() {
  ball.position.set(paddle.position.x, paddle.position.y + 0.45, 0.5);
  const direction = Math.random() < 0.5 ? -1 : 1;
  ballVX = direction * 0.065;
  ballVY = 0.115;
}

function updateHud() {
  scoreValue.textContent = String(score).padStart(5, '0');
  livesValue.textContent = `${'♥ '.repeat(lives).trim()}${lives < STARTING_LIVES ? ` ${'♡ '.repeat(STARTING_LIVES - lives).trim()}` : ''}`;
}

async function playGame() {
  if (gameState === 'playing' || gameState === 'starting') return;
  hideDialog();
  gameState = 'starting';
  try {
    const session = await apiRequest('/sessions', {
      method: 'POST',
      body: JSON.stringify({ name: 'Player' })
    });
    sessionId = session.id;
    scoreSync = Promise.resolve();
    score = 0;
    lives = STARTING_LIVES;
    createGameObjects();
    createBricks();
    updateHud();
    serveBall();
    gameState = 'playing';
    menu.style.display = 'none';
    gameHud.style.display = 'flex';
  } catch (error) {
    gameState = 'menu';
    showToast(`Could not start a game. Run “npm start” first. ${error.message}`, 6000);
  }
}

function saveScore() {
  if (!sessionId) return;
  const id = sessionId;
  const currentScore = score;
  scoreSync = scoreSync.then(() => apiRequest(`/sessions/${encodeURIComponent(id)}/score`, {
    method: 'PATCH',
    body: JSON.stringify({ score: currentScore })
  })).catch(() => showToast('Score sync failed. The game is still running.', 2800));
  return scoreSync;
}

async function finishSession(result) {
  if (!sessionId || finishingSession) return;
  finishingSession = true;
  const id = sessionId;
  try {
    await scoreSync;
    await apiRequest(`/sessions/${encodeURIComponent(id)}/finish`, {
      method: 'POST',
      body: JSON.stringify({ score, result })
    });
  } catch (error) {
    showToast(`Could not save this session: ${error.message}`, 5000);
  } finally {
    sessionId = null;
    finishingSession = false;
    loadLeaderboard();
  }
}

async function endGame(result) {
  if (gameState !== 'playing') return;
  gameState = 'over';
  gameHud.style.display = 'none';
  await finishSession(result);
  const won = result === 'won';
  showDialog({
    kicker: won ? 'WALL CLEARED' : 'GAME OVER',
    title: won ? 'Beautiful smash!' : 'Good run!',
    message: won ? 'Every brick is down. Your score is on the board.' : 'Your session score has been saved to the arcade board.',
    scoreText: `${score.toLocaleString()} points`,
    actions: [
      { label: 'Play again', primary: true, onClick: playGame },
      { label: 'Main menu', onClick: returnToMenu }
    ]
  });
}

async function returnToMenu() {
  hideDialog();
  if (gameState === 'playing') {
    gameState = 'over';
    gameHud.style.display = 'none';
    await finishSession('abandoned');
  }
  gameState = 'menu';
  menu.style.display = 'flex';
  setGameObjectsVisible(false);
  loadLeaderboard();
}

async function quitGame() {
  if (gameState === 'playing') {
    gameState = 'over';
    gameHud.style.display = 'none';
    await finishSession('abandoned');
    gameState = 'menu';
    menu.style.display = 'flex';
    setGameObjectsVisible(false);
    showToast('Session saved. Back at the main menu.');
    return;
  }
  if (gameState === 'over') return returnToMenu();
  showDialog({
    kicker: 'SEE YOU NEXT TIME',
    title: 'Exit the game?',
    message: 'Browsers do not allow a page to close a tab that you opened yourself. You can close this tab to leave.',
    actions: [
      { label: 'Stay here', primary: true, onClick: hideDialog },
      { label: 'Close tab', onClick: () => { window.close(); showToast('If the tab stayed open, close it from your browser.'); } }
    ]
  });
}

function openOptions() {
  showDialog({
    kicker: 'HOW TO PLAY',
    title: 'Keep it bouncing',
    message: 'Move your paddle with the mouse, touch, or the left and right arrow keys. Break all the bricks and try to beat the high score. Press Escape to return to the menu.',
    actions: [{ label: 'Got it', primary: true, onClick: hideDialog }]
  });
}

function onPointerMove(event) {
  if (gameState !== 'playing') return;
  const normalized = (event.clientX / window.innerWidth) * 2 - 1;
  paddleTargetX = normalized * (viewWidth / 2);
}

function onKeyDown(event) {
  if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') {
    leftPressed = true;
    event.preventDefault();
  }
  if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') {
    rightPressed = true;
    event.preventDefault();
  }
  if (event.key === 'Escape') {
    if (gameDialog.style.display === 'flex') hideDialog();
    else if (gameState === 'playing') quitGame();
    else if (gameState === 'menu') quitGame();
  }
}

function onKeyUp(event) {
  if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') leftPressed = false;
  if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') rightPressed = false;
}

function advanceGame(delta) {
  const maxPaddleX = viewWidth / 2 - 1.05;
  if (leftPressed) paddleTargetX -= 0.16 * delta;
  if (rightPressed) paddleTargetX += 0.16 * delta;
  paddleTargetX = clamp(paddleTargetX, -maxPaddleX, maxPaddleX);
  paddle.position.x += (paddleTargetX - paddle.position.x) * Math.min(1, 0.38 * delta);

  ball.position.x += ballVX * delta;
  ball.position.y += ballVY * delta;
  const radius = 0.19;
  const leftEdge = -viewWidth / 2 + radius;
  const rightEdge = viewWidth / 2 - radius;
  const topEdge = viewHeight / 2 - radius;
  if (ball.position.x < leftEdge) { ball.position.x = leftEdge; ballVX = Math.abs(ballVX); }
  if (ball.position.x > rightEdge) { ball.position.x = rightEdge; ballVX = -Math.abs(ballVX); }
  if (ball.position.y > topEdge) { ball.position.y = topEdge; ballVY = -Math.abs(ballVY); }

  const paddleTop = paddle.position.y + 0.22;
  if (ballVY < 0 && ball.position.y - radius <= paddleTop && ball.position.y > paddle.position.y - 0.2 && Math.abs(ball.position.x - paddle.position.x) < 1.08) {
    const hitOffset = clamp((ball.position.x - paddle.position.x) / 0.95, -1, 1);
    const speed = Math.min(0.18, Math.hypot(ballVX, ballVY) + 0.003);
    const angle = hitOffset * 0.9;
    ballVX = Math.sin(angle) * speed;
    ballVY = Math.cos(angle) * speed;
    ball.position.y = paddleTop + radius;
  }

  for (let index = bricks.length - 1; index >= 0; index--) {
    const brick = bricks[index];
    const overlapsX = Math.abs(ball.position.x - brick.position.x) < brick.userData.width / 2 + radius;
    const overlapsY = Math.abs(ball.position.y - brick.position.y) < brick.userData.height / 2 + radius;
    if (!overlapsX || !overlapsY) continue;
    scene.remove(brick);
    brick.geometry.dispose();
    brick.material.dispose();
    bricks.splice(index, 1);
    ballVY = -ballVY;
    score += 100;
    updateHud();
    saveScore();
    if (bricks.length === 0) endGame('won');
    break;
  }

  if (ball.position.y < -viewHeight / 2 - 0.25) {
    lives--;
    updateHud();
    if (lives <= 0) {
      endGame('lost');
    } else {
      serveBall();
    }
  }
}

function animate(timestamp) {
  requestAnimationFrame(animate);
  const delta = lastFrameTime ? Math.min(2, (timestamp - lastFrameTime) / 16.67) : 1;
  lastFrameTime = timestamp;

  if (gameState === 'playing') {
    advanceGame(delta);
  }
  if (renderer) renderer.render(scene, camera);
}

function startLoading() {
  const interval = setInterval(() => {
    loadingPercentage += 1;
    loadingText.textContent = `Loading... ${loadingPercentage}%`;
    loadingBarFill.style.width = `${loadingPercentage}%`;
    if (loadingPercentage >= 100) {
      clearInterval(interval);
      initScene();
      gameState = 'menu';
      overlay.style.display = 'none';
      titleContainer.style.display = 'flex';
      menu.style.display = 'flex';
      loadLeaderboard();
    }
  }, 20);
}

startLoading();
