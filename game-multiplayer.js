class Game {
    constructor() {
        this.canvas = document.getElementById('gameCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.resizeCanvas();
        
        this.MAP_WIDTH = 12000;
        this.MAP_HEIGHT = 12000;
        
        this.camera = { x: 0, y: 0, zoom: 1.0 };
        this.mouse = { x: 0, y: 0 };
        this.isGameRunning = false;
        this.playerNickname = 'Player';
        this.playerColor = '#33ccff';
        this.lastPlayerMass = 0;
        
        this.socket = null;
        this.playerId = null;
        this.gameState = {
            players: [],
            balls: [],
            foods: [],
            bigFoods: [],
            spikes: []
        };
        
        this.setupEventListeners();
        this.setupUI();
        this.setupSettings();
        this.setupSocketIO();
        
        this.lastTime = 0;
        this.gameLoop = this.gameLoop.bind(this);
        requestAnimationFrame(this.gameLoop);
        
        this.isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        this.controlMode = localStorage.getItem('controlMode') || 'auto';
        this.setupOrientation();
        this.updateControlMode();
    }
    
    setupOrientation() {
        const orientationTip = document.getElementById('orientation-tip');
        const gameContainer = document.getElementById('game-container');
        
        const checkOrientation = () => {
            const isPortrait = window.innerHeight > window.innerWidth;
            
            if (this.isMobile && isPortrait) {
                orientationTip.style.display = 'flex';
                gameContainer.style.display = 'none';
            } else {
                orientationTip.style.display = 'none';
                gameContainer.style.display = 'block';
                this.resizeCanvas();
            }
        };
        
        checkOrientation();
        window.addEventListener('resize', checkOrientation);
        window.addEventListener('orientationchange', checkOrientation);
        
        if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock('landscape').catch(() => {});
        }
    }
    
    setupSettings() {
        const settingsBtn = document.getElementById('settings-btn');
        const settingsPanel = document.getElementById('settings-panel');
        const closeSettings = document.getElementById('close-settings');
        const controlOptions = document.querySelectorAll('.control-option');
        
        settingsBtn.style.display = 'flex';
        
        settingsBtn.addEventListener('click', () => {
            settingsPanel.style.display = 'flex';
        });
        
        closeSettings.addEventListener('click', () => {
            settingsPanel.style.display = 'none';
        });
        
        controlOptions.forEach(option => {
            option.addEventListener('click', () => {
                controlOptions.forEach(o => o.classList.remove('active'));
                option.classList.add('active');
                this.controlMode = option.dataset.control;
                localStorage.setItem('controlMode', this.controlMode);
                this.updateControlMode();
            });
        });
        
        controlOptions.forEach(option => {
            if (option.dataset.control === this.controlMode) {
                option.classList.add('active');
            } else {
                option.classList.remove('active');
            }
        });
    }
    
    updateControlMode() {
        const mobileControls = document.getElementById('mobile-controls');
        const hintText = document.getElementById('control-hint-text');
        
        let actualMode = this.controlMode;
        if (actualMode === 'auto') {
            actualMode = this.isMobile ? 'joystick' : 'mouse';
        }
        
        if (actualMode === 'joystick') {
            mobileControls.style.display = 'block';
            this.setupMobileControls();
            hintText.textContent = '🎮 虚拟摇杆控制方向';
        } else {
            mobileControls.style.display = 'none';
            hintText.textContent = '🖱️ 鼠标/触摸控制方向';
        }
        
        if (actualMode === 'mouse') {
            this.setupTouchControls();
        }
    }
    
    setupTouchControls() {
        const canvas = document.getElementById('gameCanvas');
        
        canvas.removeEventListener('touchstart', this.touchStartHandler);
        canvas.removeEventListener('touchmove', this.touchMoveHandler);
        
        this.touchStartHandler = (e) => {
            if (!this.isGameRunning) return;
            e.preventDefault();
            
            const touch = e.touches[0];
            const rect = canvas.getBoundingClientRect();
            this.mouse.x = touch.clientX - rect.left;
            this.mouse.y = touch.clientY - rect.top;
        };
        
        this.touchMoveHandler = (e) => {
            if (!this.isGameRunning) return;
            e.preventDefault();
            
            const touch = e.touches[0];
            const rect = canvas.getBoundingClientRect();
            this.mouse.x = touch.clientX - rect.left;
            this.mouse.y = touch.clientY - rect.top;
        };
        
        canvas.addEventListener('touchstart', this.touchStartHandler, { passive: false });
        canvas.addEventListener('touchmove', this.touchMoveHandler, { passive: false });
    }
    
    setupMobileControls() {
        const joystickZone = document.getElementById('joystick-zone');
        const joystickStick = document.getElementById('joystick-stick');
        const splitBtn = document.getElementById('split-btn');
        
        let joystickActive = false;
        let joystickCenter = { x: 0, y: 0 };
        let joystickMaxDistance = 45;
        
        const updateJoystickCenter = () => {
            const rect = joystickZone.getBoundingClientRect();
            joystickCenter = {
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2
            };
        };
        
        const handleTouchStart = (e) => {
            e.preventDefault();
            joystickActive = true;
            updateJoystickCenter();
            handleTouchMove(e);
        };
        
        const handleTouchMove = (e) => {
            if (!joystickActive) return;
            e.preventDefault();
            
            const touch = e.touches[0];
            const dx = touch.clientX - joystickCenter.x;
            const dy = touch.clientY - joystickCenter.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            let stickX = dx;
            let stickY = dy;
            
            if (distance > joystickMaxDistance) {
                const ratio = joystickMaxDistance / distance;
                stickX = dx * ratio;
                stickY = dy * ratio;
            }
            
            joystickStick.style.transform = `translate(${stickX}px, ${stickY}px)`;
            
            if (this.isGameRunning) {
                const playerBall = this.gameState.balls.find(b => b.id === this.playerId && b.alive);
                if (playerBall) {
                    const screenX = playerBall.x - this.camera.x;
                    const screenY = playerBall.y - this.camera.y;
                    this.mouse.x = screenX + stickX * 3;
                    this.mouse.y = screenY + stickY * 3;
                }
            }
        };
        
        const handleTouchEnd = (e) => {
            e.preventDefault();
            joystickActive = false;
            joystickStick.style.transform = 'translate(0px, 0px)';
        };
        
        joystickZone.addEventListener('touchstart', handleTouchStart, { passive: false });
        joystickZone.addEventListener('touchmove', handleTouchMove, { passive: false });
        joystickZone.addEventListener('touchend', handleTouchEnd, { passive: false });
        joystickZone.addEventListener('touchcancel', handleTouchEnd, { passive: false });
        
        let splitTriggered = false;
        splitBtn.addEventListener('touchstart', (e) => {
            e.preventDefault();
            if (this.isGameRunning && !splitTriggered) {
                splitTriggered = true;
                this.playerSplit();
            }
        }, { passive: false });
        
        splitBtn.addEventListener('touchend', () => {
            splitTriggered = false;
        });
        
        let mouseDragging = false;
        joystickZone.addEventListener('mousedown', (e) => {
            mouseDragging = true;
            updateJoystickCenter();
            handleMouseMove(e);
        });
        
        const handleMouseMove = (e) => {
            if (!mouseDragging) return;
            
            const dx = e.clientX - joystickCenter.x;
            const dy = e.clientY - joystickCenter.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            let stickX = dx;
            let stickY = dy;
            
            if (distance > joystickMaxDistance) {
                const ratio = joystickMaxDistance / distance;
                stickX = dx * ratio;
                stickY = dy * ratio;
            }
            
            joystickStick.style.transform = `translate(${stickX}px, ${stickY}px)`;
            
            if (this.isGameRunning) {
                const playerBall = this.gameState.balls.find(b => b.id === this.playerId && b.alive);
                if (playerBall) {
                    const screenX = playerBall.x - this.camera.x;
                    const screenY = playerBall.y - this.camera.y;
                    this.mouse.x = screenX + stickX * 3;
                    this.mouse.y = screenY + stickY * 3;
                }
            }
        };
        
        joystickZone.addEventListener('mousemove', handleMouseMove);
        
        joystickZone.addEventListener('mouseup', () => {
            mouseDragging = false;
            joystickStick.style.transform = 'translate(0px, 0px)';
        });
        
        joystickZone.addEventListener('mouseleave', () => {
            mouseDragging = false;
            joystickStick.style.transform = 'translate(0px, 0px)';
        });
        
        splitBtn.addEventListener('click', () => {
            if (this.isGameRunning) {
                this.playerSplit();
            }
        });
    }
    
    resizeCanvas() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
    }
    
    setupEventListeners() {
        window.addEventListener('resize', () => this.resizeCanvas());
        
        this.canvas.addEventListener('mousemove', (e) => {
            const rect = this.canvas.getBoundingClientRect();
            this.mouse.x = e.clientX - rect.left;
            this.mouse.y = e.clientY - rect.top;
        });
        
        document.addEventListener('keydown', (e) => {
            if (e.code === 'Space' && this.isGameRunning) {
                this.playerSplit();
            }
        });
    }
    
    setupUI() {
        const startBtn = document.getElementById('start-btn');
        const respawnBtn = document.getElementById('respawn-btn');
        const nicknameInput = document.getElementById('nickname');
        const colorInput = document.getElementById('color');
        
        if (startBtn) {
            startBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.playerNickname = nicknameInput.value || 'Player';
                this.playerColor = colorInput.value;
                this.joinGame();
            });
        }
        
        if (respawnBtn) {
            respawnBtn.addEventListener('click', () => {
                this.joinGame();
            });
        }
    }
    
    setupSocketIO() {
        const serverUrl = window.location.origin;
        this.socket = io(serverUrl);
        
        this.socket.on('connect', () => {
            console.log('已连接到服务器');
        });
        
        this.socket.on('disconnect', () => {
            console.log('与服务器断开连接');
        });
        
        this.socket.on('join-success', (data) => {
            this.playerId = data.playerId;
            this.gameState = data.gameState;
            this.startGame();
        });
        
        this.socket.on('join-error', (data) => {
            alert(data.message);
        });
        
        this.socket.on('player-joined', (data) => {
            console.log('玩家加入:', data.player.nickname);
        });
        
        this.socket.on('player-left', (data) => {
            console.log('玩家离开:', data.nickname);
        });
        
        this.socket.on('game-state', (state) => {
            this.gameState = state;
        });
        
        this.socket.on('ball-update', (update) => {
            const ball = this.gameState.balls.find(b => b.id === update.id);
            if (ball) {
                ball.x = update.x;
                ball.y = update.y;
                ball.velocity = update.velocity;
            }
        });
    }
    
    joinGame() {
        if (!this.socket || !this.socket.connected) {
            alert('无法连接到服务器，请稍后再试');
            return;
        }
        
        this.socket.emit('join-game', {
            nickname: this.playerNickname,
            color: this.playerColor
        });
    }
    
    playerSplit() {
        if (this.socket && this.isGameRunning) {
            this.socket.emit('player-split');
        }
    }
    
    startGame() {
        document.getElementById('start-screen').style.display = 'none';
        document.getElementById('game-over-screen').style.display = 'none';
        document.getElementById('game-ui').style.display = 'block';
        this.isGameRunning = true;
    }
    
    gameOver() {
        this.isGameRunning = false;
        document.getElementById('game-over-screen').style.display = 'block';
        document.getElementById('game-ui').style.display = 'none';
        document.getElementById('final-score').textContent = Math.floor(this.lastPlayerMass);
    }
    
    getRandomColor() {
        const colors = [
            '#ff6b6b', '#4ecdc4', '#45b7d1', '#f9ca24',
            '#6c5ce7', '#a29bfe', '#fd79a8', '#00b894',
            '#e17055', '#74b9ff', '#fdcb6e', '#e84393'
        ];
        return colors[Math.floor(Math.random() * colors.length)];
    }
    
    gameLoop(timestamp) {
        const deltaTime = timestamp - this.lastTime;
        this.lastTime = timestamp;
        
        this.update();
        this.render();
        
        requestAnimationFrame(this.gameLoop);
    }
    
    update() {
        if (!this.isGameRunning) return;
        
        this.sendPlayerInput();
        this.updateCamera();
        this.updateLeaderboard();
        
        const playerBalls = this.gameState.balls.filter(b => b.id === this.playerId && b.alive);
        if (playerBalls.length > 0) {
            this.lastPlayerMass = playerBalls.reduce((sum, ball) => sum + ball.mass, 0);
        } else {
            this.gameOver();
        }
    }
    
    sendPlayerInput() {
        if (!this.socket || !this.playerId) return;
        
        const playerBall = this.gameState.balls.find(b => b.id === this.playerId && b.alive);
        if (!playerBall) return;
        
        const screenX = playerBall.x - this.camera.x;
        const screenY = playerBall.y - this.camera.y;
        
        const dx = this.mouse.x - screenX;
        const dy = this.mouse.y - screenY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance > 5) {
            const speed = this.calculateSpeed(playerBall.mass);
            const velocity = {
                x: (dx / distance) * speed,
                y: (dy / distance) * speed
            };
            
            this.socket.emit('player-input', {
                x: playerBall.x + velocity.x,
                y: playerBall.y + velocity.y,
                velocity: velocity
            });
        }
    }
    
    calculateSpeed(mass) {
        return Math.max(1.8, 4.8 * Math.pow(0.98, mass / 50));
    }
    
    updateCamera() {
        const playerBalls = this.gameState.balls.filter(b => b.id === this.playerId && b.alive);
        if (playerBalls.length === 0) return;
        
        let minX = Infinity, minY = Infinity;
        let maxX = -Infinity, maxY = -Infinity;
        
        playerBalls.forEach(ball => {
            const radius = Math.sqrt(ball.mass) * 3.5;
            minX = Math.min(minX, ball.x - radius);
            minY = Math.min(minY, ball.y - radius);
            maxX = Math.max(maxX, ball.x + radius);
            maxY = Math.max(maxY, ball.y + radius);
        });
        
        const totalMass = playerBalls.reduce((sum, ball) => sum + ball.mass, 0);
        const centerX = playerBalls.reduce((sum, ball) => sum + ball.x * ball.mass, 0) / totalMass;
        const centerY = playerBalls.reduce((sum, ball) => sum + ball.y * ball.mass, 0) / totalMass;
        
        const maxBall = playerBalls.reduce((max, ball) => ball.mass > max.mass ? ball : max);
        const maxRadius = Math.sqrt(maxBall.mass) * 3.5;
        
        const baseRadius = 50;
        let baseZoom = 1.0;
        if (maxRadius > baseRadius) {
            const padding = 150;
            const requiredView = (maxRadius * 2 + padding) * 2.5;
            const minZoom = Math.min(1.0, Math.min(this.canvas.width, this.canvas.height) / requiredView);
            baseZoom = Math.max(minZoom, Math.pow(baseRadius / maxRadius, 0.4));
        }
        
        const ballsWidth = maxX - minX;
        const ballsHeight = maxY - minY;
        const padding = 200;
        const requiredZoomX = this.canvas.width / (ballsWidth + padding * 2);
        const requiredZoomY = this.canvas.height / (ballsHeight + padding * 2);
        const requiredZoom = Math.min(requiredZoomX, requiredZoomY, 1.0);
        
        let targetZoom = Math.min(baseZoom, requiredZoom);
        targetZoom = Math.max(0.15, Math.min(1.0, targetZoom));
        
        this.camera.zoom = this.camera.zoom || 1.0;
        this.camera.zoom += (targetZoom - this.camera.zoom) * 0.03;
        
        const viewWidth = this.canvas.width / this.camera.zoom;
        const viewHeight = this.canvas.height / this.camera.zoom;
        
        let targetX = centerX - viewWidth / 2;
        let targetY = centerY - viewHeight / 2;
        
        const softBorderX = this.MAP_WIDTH * 0.3;
        const softBorderY = this.MAP_HEIGHT * 0.3;
        
        if (targetX < -softBorderX) {
            targetX = -softBorderX + (targetX + softBorderX) * 0.3;
        }
        if (targetY < -softBorderY) {
            targetY = -softBorderY + (targetY + softBorderY) * 0.3;
        }
        if (targetX > this.MAP_WIDTH - viewWidth + softBorderX) {
            targetX = this.MAP_WIDTH - viewWidth + softBorderX + (targetX - (this.MAP_WIDTH - viewWidth + softBorderX)) * 0.3;
        }
        if (targetY > this.MAP_HEIGHT - viewHeight + softBorderY) {
            targetY = this.MAP_HEIGHT - viewHeight + softBorderY + (targetY - (this.MAP_HEIGHT - viewHeight + softBorderY)) * 0.3;
        }
        
        this.camera.x += (targetX - this.camera.x) * 0.08;
        this.camera.y += (targetY - this.camera.y) * 0.08;
    }
    
    updateLeaderboard() {
        const playerBalls = this.gameState.balls.filter(b => b.id === this.playerId && b.alive);
        const playerTotalMass = playerBalls.reduce((sum, ball) => sum + ball.mass, 0);
        const playerName = playerBalls.length > 0 ? playerBalls[0].name : 'Player';
        
        const ballMasses = new Map();
        this.gameState.balls.forEach(ball => {
            if (!ball.alive) return;
            const key = ball.id;
            if (!ballMasses.has(key)) {
                ballMasses.set(key, { name: ball.name, mass: 0, isPlayer: ball.id === this.playerId });
            }
            ballMasses.get(key).mass += ball.mass;
        });
        
        const leaderboardData = Array.from(ballMasses.values());
        const sorted = leaderboardData.sort((a, b) => b.mass - a.mass);
        const top3 = sorted.slice(0, 3);
        
        const list = document.getElementById('leaderboard-list');
        list.innerHTML = '';
        
        top3.forEach(entry => {
            const li = document.createElement('li');
            const nameStyle = entry.isPlayer ? 'color: #33ccff; font-weight: bold;' : '';
            li.innerHTML = `
                <span style="${nameStyle}">${entry.name}</span>
                <span>${Math.floor(entry.mass)}</span>
            `;
            list.appendChild(li);
        });
        
        const playerRank = sorted.findIndex(entry => entry.isPlayer) + 1;
        const totalPlayers = sorted.length;
        
        if (playerRank > 0) {
            const myRankDiv = document.createElement('div');
            myRankDiv.className = 'my-rank';
            const rankStyle = playerRank <= 3 
                ? 'color: #ffd700; font-weight: bold; text-shadow: 0 0 5px rgba(255, 215, 0, 0.5);' 
                : 'color: #33ccff; font-weight: bold;';
            myRankDiv.innerHTML = `<span style="${rankStyle}">我的排名: ${playerRank} / ${totalPlayers}</span>`;
            myRankDiv.style.marginTop = '10px';
            myRankDiv.style.paddingTop = '8px';
            myRankDiv.style.borderTop = '1px solid rgba(255,255,255,0.2)';
            myRankDiv.style.textAlign = 'center';
            list.appendChild(myRankDiv);
        }
        
        document.getElementById('score').textContent = Math.floor(playerTotalMass);
    }
    
    render() {
        this.ctx.fillStyle = '#0f0f23';
        this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        
        this.ctx.save();
        
        const zoom = this.camera.zoom || 1.0;
        this.ctx.scale(zoom, zoom);
        
        const offsetX = (this.canvas.width / zoom - this.canvas.width) / 2;
        const offsetY = (this.canvas.height / zoom - this.canvas.height) / 2;
        this.ctx.translate(-this.camera.x + offsetX, -this.camera.y + offsetY);
        
        this.ctx.strokeStyle = '#1a1a3e';
        this.ctx.lineWidth = 2 / zoom;
        const gridSize = 100;
        
        for (let x = 0; x <= this.MAP_WIDTH; x += gridSize) {
            this.ctx.beginPath();
            this.ctx.moveTo(x, 0);
            this.ctx.lineTo(x, this.MAP_HEIGHT);
            this.ctx.stroke();
        }
        
        for (let y = 0; y <= this.MAP_HEIGHT; y += gridSize) {
            this.ctx.beginPath();
            this.ctx.moveTo(0, y);
            this.ctx.lineTo(this.MAP_WIDTH, y);
            this.ctx.stroke();
        }
        
        this.ctx.strokeStyle = '#333';
        this.ctx.lineWidth = 5 / zoom;
        this.ctx.strokeRect(0, 0, this.MAP_WIDTH, this.MAP_HEIGHT);
        
        this.gameState.spikes.forEach(spike => this.renderSpike(spike, zoom));
        this.gameState.foods.forEach(food => this.renderFood(food, zoom));
        this.gameState.bigFoods.forEach(food => this.renderBigFood(food, zoom));
        this.gameState.balls.forEach(ball => {
            if (ball.alive) {
                this.renderBall(ball, zoom);
            }
        });
        
        this.ctx.restore();
        this.renderMinimap();
    }
    
    renderBall(ball, zoom) {
        const radius = Math.sqrt(ball.mass) * 3.5;
        
        const gradient = this.ctx.createRadialGradient(
            ball.x - radius * 0.3,
            ball.y - radius * 0.3,
            radius * 0.1,
            ball.x,
            ball.y,
            radius
        );
        gradient.addColorStop(0, this.lightenColor(ball.color, 40));
        gradient.addColorStop(0.3, ball.color);
        gradient.addColorStop(1, this.darkenColor(ball.color, 20));
        
        this.ctx.beginPath();
        this.ctx.arc(ball.x, ball.y, radius, 0, Math.PI * 2);
        this.ctx.fillStyle = gradient;
        this.ctx.fill();
        
        this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
        this.ctx.lineWidth = 3 / zoom;
        this.ctx.stroke();
        
        this.ctx.beginPath();
        this.ctx.arc(
            ball.x - radius * 0.3,
            ball.y - radius * 0.3,
            radius * 0.15,
            0,
            Math.PI * 2
        );
        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        this.ctx.fill();
        
        this.ctx.fillStyle = 'white';
        this.ctx.font = `bold ${Math.max(10, radius * 0.35)}px Arial`;
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
        this.ctx.lineWidth = 2 / zoom;
        this.ctx.strokeText(ball.name, ball.x, ball.y);
        this.ctx.fillText(ball.name, ball.x, ball.y);
    }
    
    renderFood(food, zoom) {
        this.ctx.beginPath();
        this.ctx.arc(food.x, food.y, food.radius, 0, Math.PI * 2);
        this.ctx.fillStyle = food.color;
        this.ctx.fill();
    }
    
    renderBigFood(food, zoom) {
        const scale = 1 + Math.sin(food.pulse) * 0.15;
        const displayRadius = food.radius * scale;
        
        this.ctx.beginPath();
        this.ctx.arc(food.x, food.y, displayRadius * 1.3, 0, Math.PI * 2);
        this.ctx.fillStyle = 'rgba(255, 159, 67, 0.3)';
        this.ctx.fill();
        
        this.ctx.beginPath();
        this.ctx.arc(food.x, food.y, displayRadius, 0, Math.PI * 2);
        const gradient = this.ctx.createRadialGradient(
            food.x - displayRadius * 0.3,
            food.y - displayRadius * 0.3,
            displayRadius * 0.1,
            food.x,
            food.y,
            displayRadius
        );
        gradient.addColorStop(0, '#ffcd76');
        gradient.addColorStop(0.5, '#ff9f43');
        gradient.addColorStop(1, '#e67e22');
        this.ctx.fillStyle = gradient;
        this.ctx.fill();
        
        this.ctx.beginPath();
        this.ctx.arc(food.x - displayRadius * 0.3, food.y - displayRadius * 0.3, displayRadius * 0.2, 0, Math.PI * 2);
        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        this.ctx.fill();
    }
    
    renderSpike(spike, zoom) {
        this.ctx.save();
        this.ctx.translate(spike.x, spike.y);
        this.ctx.rotate(spike.rotation);
        
        this.ctx.beginPath();
        for (let i = 0; i < 24; i++) {
            const angle = (i / 24) * Math.PI * 2;
            const r = i % 2 === 0 ? spike.radius : spike.radius * 0.7;
            const x = Math.cos(angle) * r;
            const y = Math.sin(angle) * r;
            if (i === 0) {
                this.ctx.moveTo(x, y);
            } else {
                this.ctx.lineTo(x, y);
            }
        }
        this.ctx.closePath();
        
        const gradient = this.ctx.createRadialGradient(0, 0, 0, 0, 0, spike.radius);
        gradient.addColorStop(0, '#55efc4');
        gradient.addColorStop(0.5, '#00b894');
        gradient.addColorStop(1, '#00a085');
        this.ctx.fillStyle = gradient;
        this.ctx.fill();
        
        this.ctx.strokeStyle = '#016936';
        this.ctx.lineWidth = 2;
        this.ctx.stroke();
        
        this.ctx.beginPath();
        this.ctx.arc(0, 0, spike.radius * 0.4, 0, Math.PI * 2);
        this.ctx.fillStyle = '#016936';
        this.ctx.fill();
        
        this.ctx.restore();
    }
    
    renderMinimap() {
        const isMobile = window.innerWidth <= 768;
        const minimapSize = isMobile ? 80 : 150;
        const margin = isMobile ? 5 : 10;
        const x = margin;
        const y = margin;
        
        this.ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
        this.ctx.fillRect(x, y, minimapSize, minimapSize);
        
        this.ctx.strokeStyle = '#6a6a8a';
        this.ctx.lineWidth = 2;
        this.ctx.strokeRect(x, y, minimapSize, minimapSize);
        
        const scaleX = minimapSize / this.MAP_WIDTH;
        const scaleY = minimapSize / this.MAP_HEIGHT;
        
        const ballMasses = new Map();
        this.gameState.balls.forEach(ball => {
            if (!ball.alive) return;
            const key = ball.id;
            if (!ballMasses.has(key)) {
                ballMasses.set(key, { x: ball.x, y: ball.y, mass: 0, color: ball.color, isPlayer: ball.id === this.playerId });
            }
            ballMasses.get(key).mass += ball.mass;
            const existing = ballMasses.get(key);
            existing.x = ball.x;
            existing.y = ball.y;
        });
        
        const allBalls = Array.from(ballMasses.values());
        const sortedBalls = allBalls.sort((a, b) => b.mass - a.mass);
        
        const topThree = sortedBalls.filter(b => !b.isPlayer).slice(0, 3);
        const playerBalls = sortedBalls.filter(b => b.isPlayer);
        
        const enemySize = isMobile ? 2 : 4;
        const playerOuterSize = isMobile ? 5 : 10;
        const playerInnerSize = isMobile ? 3 : 7;
        const playerCenterSize = isMobile ? 1.5 : 3;
        
        topThree.forEach((ball, index) => {
            const ballX = x + ball.x * scaleX;
            const ballY = y + ball.y * scaleY;
            
            this.ctx.fillStyle = ball.color;
            this.ctx.beginPath();
            this.ctx.arc(ballX, ballY, enemySize, 0, Math.PI * 2);
            this.ctx.fill();
            
            if (!isMobile) {
                this.ctx.fillStyle = 'white';
                this.ctx.font = 'bold 8px Arial';
                this.ctx.textAlign = 'center';
                this.ctx.textBaseline = 'middle';
                this.ctx.fillText((index + 1).toString(), ballX, ballY);
            }
        });
        
        playerBalls.forEach(ball => {
            const ballX = x + ball.x * scaleX;
            const ballY = y + ball.y * scaleY;
            
            this.ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
            this.ctx.beginPath();
            this.ctx.arc(ballX, ballY, playerOuterSize, 0, Math.PI * 2);
            this.ctx.fill();
            
            this.ctx.fillStyle = '#00ff00';
            this.ctx.beginPath();
            this.ctx.arc(ballX, ballY, playerInnerSize, 0, Math.PI * 2);
            this.ctx.fill();
            
            this.ctx.fillStyle = 'white';
            this.ctx.beginPath();
            this.ctx.arc(ballX, ballY, playerCenterSize, 0, Math.PI * 2);
            this.ctx.fill();
        });
        
        const viewX = x + this.camera.x * scaleX;
        const viewY = y + this.camera.y * scaleY;
        const viewWidth = this.canvas.width * scaleX / (this.camera.zoom || 1);
        const viewHeight = this.canvas.height * scaleY / (this.camera.zoom || 1);
        
        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        this.ctx.lineWidth = 1;
        this.ctx.strokeRect(viewX, viewY, viewWidth, viewHeight);
        
        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        this.ctx.font = '10px Arial';
        this.ctx.textAlign = 'left';
        this.ctx.fillText('小地图', x + 5, y - 5);
    }
    
    lightenColor(color, percent) {
        const num = parseInt(color.replace('#', ''), 16);
        const amt = Math.round(2.55 * percent);
        const R = Math.min(255, (num >> 16) + amt);
        const G = Math.min(255, ((num >> 8) & 0x00FF) + amt);
        const B = Math.min(255, (num & 0x0000FF) + amt);
        return `#${(0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1)}`;
    }
    
    darkenColor(color, percent) {
        const num = parseInt(color.replace('#', ''), 16);
        const amt = Math.round(2.55 * percent);
        const R = Math.max(0, (num >> 16) - amt);
        const G = Math.max(0, ((num >> 8) & 0x00FF) - amt);
        const B = Math.max(0, (num & 0x0000FF) - amt);
        return `#${(0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1)}`;
    }
}

const game = new Game();
