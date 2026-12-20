import './style.css'
import { Chess } from 'chess.js'

const $ = (selector) => document.querySelector(selector)

const pieceSymbols = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
}

const pieceValues = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 }

let game = new Chess()
let selectedSquare = null
let selectedLevel = 'easy'
let view = 'play'
let currentPuzzle = null
let puzzleSolved = new Set(JSON.parse(localStorage.getItem('chessSolved') || '[]'))

function seededRandom(seed) {
  let value = seed >>> 0
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value / 4294967296
  }
}

function evaluateBoard(chess) {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? -100000 : 100000
  if (chess.isDraw()) return 0

  let score = 0
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece) continue
      const value = pieceValues[piece.type]
      const file = piece.square ? piece.square.charCodeAt(0) - 97 : 0
      const rank = piece.square ? Number(piece.square[1]) - 1 : 0
      let positional = 0
      if (piece.type === 'p') positional = piece.color === 'w' ? rank * 8 : (7 - rank) * 8
      if (piece.type === 'n') {
        const f = piece.square ? file : 0
        const r = piece.square ? rank : 0
        positional = (3 - Math.abs(f - 3.5) - Math.abs(r - 3.5)) * 10
      }
      score += (piece.color === 'w' ? 1 : -1) * (value + positional)
    }
  }
  return score
}

function minimax(chess, depth, alpha, beta, maximizing) {
  if (depth === 0 || chess.isGameOver()) return evaluateBoard(chess)
  const moves = chess.moves({ verbose: true })
  if (maximizing) {
    let best = -Infinity
    for (const move of moves) {
      chess.move(move)
      best = Math.max(best, minimax(chess, depth - 1, alpha, beta, false))
      chess.undo()
      alpha = Math.max(alpha, best)
      if (beta <= alpha) break
    }
    return best
  }
  let best = Infinity
  for (const move of moves) {
    chess.move(move)
    best = Math.min(best, minimax(chess, depth - 1, alpha, beta, true))
    chess.undo()
    beta = Math.min(beta, best)
    if (beta <= alpha) break
  }
  return best
}

function chooseBotMove(chess) {
  const moves = chess.moves({ verbose: true })
  if (!moves.length) return null

  if (selectedLevel === 'easy') {
    const captureMoves = moves.filter((move) => move.captured)
    if (captureMoves.length && Math.random() < 0.35) {
      return captureMoves[Math.floor(Math.random() * captureMoves.length)]
    }
    return moves[Math.floor(Math.random() * moves.length)]
  }

  const depth = selectedLevel === 'medium' ? 1 : 2
  const botIsWhite = chess.turn() === 'w'
  let bestMove = moves[0]
  let bestScore = botIsWhite ? -Infinity : Infinity

  for (const move of moves) {
    chess.move(move)
    const score = minimax(chess, depth, -Infinity, Infinity, !botIsWhite)
    chess.undo()
    if (botIsWhite ? score > bestScore : score < bestScore) {
      bestScore = score
      bestMove = move
    }
  }

  if (selectedLevel === 'medium' && Math.random() < 0.18) {
    return moves[Math.floor(Math.random() * moves.length)]
  }
  return bestMove
}

function generatePuzzles() {
  const puzzles = []
  for (let i = 1; i <= 200; i++) {
    const rand = seededRandom(i * 7919)
    const chess = new Chess()
    const plies = 10 + Math.floor(rand() * 24)

    for (let ply = 0; ply < plies; ply++) {
      const moves = chess.moves({ verbose: true })
      if (!moves.length) break
      const move = moves[Math.floor(rand() * moves.length)]
      chess.move(move)
    }

    const answer = chooseBotMoveForPuzzle(chess)
    if (!answer) continue
    puzzles.push({
      id: i,
      fen: chess.fen(),
      solution: `${answer.from}${answer.to}${answer.promotion || ''}`,
      level: i <= 70 ? 'Kolay' : i <= 145 ? 'Orta' : 'Zor',
    })
  }
  return puzzles
}

function chooseBotMoveForPuzzle(chess) {
  const moves = chess.moves({ verbose: true })
  if (!moves.length) return null
  let best = moves[0]
  let bestScore = chess.turn() === 'w' ? -Infinity : Infinity
  for (const move of moves) {
    chess.move(move)
    const score = evaluateBoard(chess)
    chess.undo()
    if (chess.turn() === 'w' ? score > bestScore : score < bestScore) {
      bestScore = score
      best = move
    }
  }
  return best
}

const puzzles = generatePuzzles()

function renderApp() {
  $('#app').innerHTML = `
    <header class="topbar">
      <button class="brand" data-view="play" aria-label="Ana sayfa">
        <span class="brand-mark">♞</span>
        <span>NIGHT<span>CHESS</span></span>
      </button>
      <nav>
        <button class="nav-link ${view === 'play' ? 'active' : ''}" data-view="play">Oyna</button>
        <button class="nav-link ${view === 'puzzles' ? 'active' : ''}" data-view="puzzles">Bulmacalar</button>
      </nav>
      <button class="icon-btn" id="themeBtn" aria-label="Temayı değiştir">☾</button>
    </header>
    <main>
      ${view === 'play' ? playTemplate() : puzzlesTemplate()}
    </main>
  `
  bindApp()
  if (view === 'play') renderBoard()
}

function playTemplate() {
  return `
    <section class="play-layout">
      <div class="board-column">
        <div class="player-card opponent">
          <div class="avatar bot-avatar">♞</div>
          <div><strong id="botName">Chess Bot</strong><small id="botLevel">${levelLabel(selectedLevel)}</small></div>
          <span class="clock" id="botClock">10:00</span>
        </div>
        <div class="board-shell"><div id="board" class="board" aria-label="Satranç tahtası"></div></div>
        <div class="player-card">
          <div class="avatar">S</div>
          <div><strong>Sen</strong><small>Beyazlar</small></div>
          <span class="clock" id="playerClock">10:00</span>
        </div>
      </div>
      <aside class="game-panel">
        <h2>Oyun ayarları</h2>
        <label>Zorluk</label>
        <div class="level-picker">
          <button class="${selectedLevel === 'easy' ? 'selected' : ''}" data-level="easy">Kolay</button>
          <button class="${selectedLevel === 'medium' ? 'selected' : ''}" data-level="medium">Orta</button>
          <button class="${selectedLevel === 'hard' ? 'selected' : ''}" data-level="hard">Zor</button>
        </div>
        <button class="primary-btn" id="newGameBtn">Yeni Oyun</button>
        <div class="moves-head"><span>Hamleler</span><button id="undoBtn">Geri al</button></div>
        <div id="moveList" class="move-list"></div>
        <div class="status" id="gameStatus">Hamleni yap</div>
      </aside>
    </section>
  `
}

function puzzlesTemplate() {
  return `
    <section class="puzzles-layout">
      ${currentPuzzle ? puzzleTemplate() : `
        <div class="puzzles-heading">
          <div>
            <span class="eyebrow">EĞİTİM MODU</span>
            <h1>Satranç Bulmacaları</h1>
          </div>
          <div class="progress-card"><strong>${puzzleSolved.size}</strong><span>/ 200 çözüldü</span></div>
        </div>
        <div class="puzzle-grid">
          ${puzzles.map((puzzle) => `
            <button class="puzzle-card ${puzzleSolved.has(puzzle.id) ? 'solved' : ''}" data-puzzle="${puzzle.id}">
              <span class="puzzle-number">${String(puzzle.id).padStart(3, '0')}</span>
              <span class="puzzle-level ${puzzle.level.toLowerCase()}">${puzzle.level}</span>
              ${puzzleSolved.has(puzzle.id) ? '<span class="check">✓</span>' : '<span class="play-arrow">→</span>'}
            </button>
          `).join('')}
        </div>
      `}
    </section>
  `
}

function puzzleTemplate() {
  return `
    <div class="puzzle-page">
      <button class="back-btn" id="backPuzzles">← Tüm bulmacalar</button>
      <div class="puzzle-main">
        <div class="board-column puzzle-board">
          <div class="board-shell"><div id="board" class="board" aria-label="Bulmaca tahtası"></div></div>
        </div>
        <aside class="puzzle-info">
          <span class="eyebrow">BULMACA ${String(currentPuzzle.id).padStart(3, '0')}</span>
          <h2>${currentPuzzle.level} seviye</h2>
          <p>En iyi hamleyi yap. Sıra <strong>${game.turn() === 'w' ? 'beyazlarda' : 'siyahta'}.</strong></p>
          <div id="puzzleStatus" class="status">Hamleni seç</div>
          <button class="primary-btn" id="puzzleHint">İpucu göster</button>
        </aside>
      </div>
    </div>
  `
}

function levelLabel(level) {
  return level === 'easy' ? 'Kolay Bot' : level === 'medium' ? 'Orta Bot' : 'Zor Bot'
}

function bindApp() {
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => {
      view = button.dataset.view
      if (view === 'play') game = new Chess()
      currentPuzzle = null
      renderApp()
    })
  })

  document.querySelectorAll('[data-level]').forEach((button) => {
    button.addEventListener('click', () => {
      selectedLevel = button.dataset.level
      renderApp()
    })
  })

  $('#themeBtn')?.addEventListener('click', () => {
    document.body.classList.toggle('light')
  })

  $('#newGameBtn')?.addEventListener('click', () => {
    game = new Chess()
    selectedSquare = null
    renderApp()
  })

  $('#undoBtn')?.addEventListener('click', () => {
    game.undo()
    if (game.turn() === 'b') game.undo()
    renderBoard()
  })

  document.querySelectorAll('[data-puzzle]').forEach((button) => {
    button.addEventListener('click', () => {
      const puzzle = puzzles.find((item) => item.id === Number(button.dataset.puzzle))
      currentPuzzle = puzzle
      game = new Chess(puzzle.fen)
      selectedSquare = null
      renderApp()
      renderBoard()
    })
  })

  $('#backPuzzles')?.addEventListener('click', () => {
    currentPuzzle = null
    game = new Chess()
    renderApp()
  })

  $('#puzzleHint')?.addEventListener('click', () => {
    const move = currentPuzzle.solution
    $('#puzzleStatus').textContent = `İpucu: ${move.slice(0, 2)} karesinden başla`
  })
}

function renderBoard() {
  const boardElement = $('#board')
  if (!boardElement) return
  boardElement.innerHTML = ''

  const board = game.board()
  for (let visualRow = 0; visualRow < 8; visualRow++) {
    for (let visualCol = 0; visualCol < 8; visualCol++) {
      const row = visualRow
      const col = visualCol
      const square = `${String.fromCharCode(97 + col)}${8 - row}`
      const piece = board[row][col]
      const squareButton = document.createElement('button')
      squareButton.className = `square ${(row + col) % 2 === 0 ? 'light-square' : 'dark-square'}`
      squareButton.dataset.square = square
      squareButton.setAttribute('aria-label', square)
      if (selectedSquare === square) squareButton.classList.add('selected')
      if (piece) {
        const pieceSpan = document.createElement('span')
        pieceSpan.className = `piece ${piece.color === 'w' ? 'white-piece' : 'black-piece'}`
        pieceSpan.textContent = pieceSymbols[piece.color][piece.type]
        squareButton.appendChild(pieceSpan)
      }
      squareButton.addEventListener('click', () => onSquareClick(square))
      boardElement.appendChild(squareButton)
    }
  }

  updateMoveList()
  updateStatus()
}

function onSquareClick(square) {
  if (game.isGameOver()) return

  if (selectedSquare) {
    const moveAttempt = { from: selectedSquare, to: square, promotion: 'q' }
    try {
      const move = game.move(moveAttempt)
      if (move) {
        selectedSquare = null
        renderBoard()

        if (currentPuzzle) {
          checkPuzzleMove(move)
        } else if (game.turn() === 'b') {
          setStatus('Bot düşünüyor...')
          setTimeout(makeBotMove, 450)
        }
        return
      }
    } catch {
      // Invalid move: select a different piece below.
    }
  }

  const piece = game.get(square)
  if (piece && (!currentPuzzle || piece.color === game.turn()) && piece.color === game.turn()) {
    selectedSquare = square
  } else {
    selectedSquare = null
  }
  renderBoard()
}

function makeBotMove() {
  if (game.isGameOver()) {
    updateStatus()
    return
  }
  const move = chooseBotMove(game)
  if (move) game.move(move)
  renderBoard()
}

function checkPuzzleMove(move) {
  const moveKey = `${move.from}${move.to}${move.promotion || ''}`
  const status = $('#puzzleStatus')
  if (moveKey === currentPuzzle.solution) {
    puzzleSolved.add(currentPuzzle.id)
    localStorage.setItem('chessSolved', JSON.stringify([...puzzleSolved]))
    status.textContent = '✓ Doğru hamle!'
    status.className = 'status success'
  } else {
    status.textContent = 'Yanlış hamle, yeniden dene'
    status.className = 'status error'
  }
}

function updateMoveList() {
  const moveList = $('#moveList')
  if (!moveList) return
  const history = game.history()
  let html = ''
  for (let i = 0; i < history.length; i += 2) {
    html += `<div><span>${i / 2 + 1}.</span><strong>${history[i] || ''}</strong><strong>${history[i + 1] || ''}</strong></div>`
  }
  moveList.innerHTML = html || '<span class="empty-moves">Henüz hamle yok</span>'
  moveList.scrollTop = moveList.scrollHeight
}

function setStatus(text) {
  const status = $('#gameStatus')
  if (status) status.textContent = text
  const puzzleStatus = $('#puzzleStatus')
  if (puzzleStatus) puzzleStatus.textContent = text
}

function updateStatus() {
  let text = 'Hamleni yap'
  if (game.isCheckmate()) text = `${game.turn() === 'w' ? 'Siyah' : 'Beyaz'} kazandı`
  else if (game.isDraw()) text = 'Berabere'
  else if (game.isCheck()) text = 'Şah!'
  else if (!currentPuzzle) text = game.turn() === 'w' ? 'Senin sıran' : 'Bot düşünüyor'
  setStatus(text)
}

renderApp()
