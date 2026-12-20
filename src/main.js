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
let selectedLevel = 'beginner'
let view = 'play'
let currentPuzzle = null
let puzzlePage = 0
let botMoveTimer = null
let puzzleSolved = new Set(JSON.parse(localStorage.getItem('chessSolved') || '[]'))

const botLevels = [
  { id: 'beginner', name: 'Kolay', elo: 300, depth: 0, randomness: 0.72 },
  { id: 'intermediate', name: 'Orta', elo: 450, depth: 1, randomness: 0.48 },
  { id: 'master1', name: 'Usta 1', elo: 600, depth: 1, randomness: 0.3 },
  { id: 'master2', name: 'Usta 2', elo: 800, depth: 2, randomness: 0.22 },
  { id: 'master3', name: 'Usta 3', elo: 1000, depth: 2, randomness: 0.1 },
  { id: 'expert', name: 'Uzman', elo: 1300, depth: 2, randomness: 0.03 },
]

const tacticThemes = [
  ['Şah çekme', 'Rakip şahı tehdit ederek onu savunmaya zorla.'],
  ['Çatal', 'Tek hamlede iki veya daha fazla taşı aynı anda tehdit et.'],
  ['Açmaz', 'Rakip taşı oynarsa arkasındaki daha değerli taşın açığa çıkmasını sağla.'],
  ['Şiş', 'Öndeki değerli taşı kaçırıp arkasındaki taşı kazan.'],
  ['Açmaz şah', 'Bir taşı çekerek arkadaki taşla şah tehdidi oluştur.'],
  ['Saptırma', 'Savunma görevindeki taşı bulunduğu kareden uzaklaştır.'],
  ['Savunucuyu kaldırma', 'Bir taşı alarak rakip taşın korumasını ortadan kaldır.'],
  ['Ara hamle', 'Beklenen alışverişten önce güçlü bir tehdit veya şah araya sok.'],
  ['Çifte saldırı', 'Aynı hamlede iki farklı hedefe baskı kur.'],
  ['Mat tehdidi', 'Rakibi mat tehdidine karşı savunma yapmaya mecbur bırak.'],
  ['Arka yatay matı', 'Şahın kaçış karelerini kullanarak son yataydan mat et.'],
  ['Taş tuzağı', 'Rakibin taşının kaçış karelerini kısıtlayıp onu kazan.'],
  ['Açma', 'Bir taşın hareketiyle arkadaki taşın saldırı hattını aç.'],
  ['Fedalı saldırı', 'Uzun vadeli mat veya taş kazanımı için materyal feda et.'],
  ['Geçer piyon', 'Rakip savunmayı dağıtıp geçer piyonu ilerlet.'],
  ['Mat ağı', 'Rakip şahın kaçış karelerini kapatarak matı hazırla.'],
]

const tacticVariations = [
  'Tek hamlede fırsatı bul',
  'Savunmayı aş',
  'Taş üstünlüğünü kazan',
  'Şahı sıkıştır',
  'Zorlayıcı devam yolunu seç',
  'Rakip tehdidini karşıla',
  'Kombinasyonu tamamla',
]
const recognizedPuzzleThemes = ['Taş kazanma', 'Şah çekme', 'Çatal', 'Açmaz şah', 'Açmaz', 'Şiş', 'Mat ağı']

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

function chooseBotMove(chess, { analysis = false } = {}) {
  const moves = chess.moves({ verbose: true })
  if (!moves.length) return null

  const level = botLevels.find((item) => item.id === selectedLevel) || botLevels[0]
  if (!analysis && Math.random() < level.randomness) return moves[Math.floor(Math.random() * moves.length)]
  const botIsWhite = chess.turn() === 'w'
  let bestMove = moves[0]
  let bestScore = botIsWhite ? -Infinity : Infinity

  for (const move of moves) {
    chess.move(move)
    const score = level.depth === 0
      ? evaluateBoard(chess)
      : minimax(chess, level.depth, -Infinity, Infinity, !botIsWhite)
    chess.undo()
    if (botIsWhite ? score > bestScore : score < bestScore) {
      bestScore = score
      bestMove = move
    }
  }

  return bestMove
}

function identifyTactic(chess, move) {
  if (move.san.includes('#')) return 'Mat ağı'
  if (move.captured) return 'Taş kazanma'

  const enemyColor = move.color === 'w' ? 'b' : 'w'
  const enemyKing = chess.board().flat().find((piece) => piece?.color === enemyColor && piece.type === 'k')
  const attackersBefore = new Set(enemyKing ? chess.attackers(enemyKing.square, move.color) : [])
  chess.move(move)
  const attackedValuablePieces = chess.board().flat().filter((piece) =>
    piece && piece.color === enemyColor && piece.type !== 'p' && piece.type !== 'k'
      && chess.attackers(piece.square, move.color).includes(move.to),
  )
  const fork = attackedValuablePieces.length >= 2
  let discoveredCheck = false
  if (enemyKing && chess.isCheck()) {
    discoveredCheck = chess.attackers(enemyKing.square, move.color)
      .some((attacker) => attacker !== move.to && !attackersBefore.has(attacker))
  }
  const movedPiece = chess.get(move.to)
  let lineTheme = ''
  if (movedPiece && ['b', 'r', 'q'].includes(movedPiece.type)) {
    const directions = movedPiece.type === 'b'
      ? [[1, 1], [1, -1], [-1, 1], [-1, -1]]
      : movedPiece.type === 'r'
        ? [[1, 0], [-1, 0], [0, 1], [0, -1]]
        : [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]
    const file = move.to.charCodeAt(0) - 97
    const rank = Number(move.to[1]) - 1
    const board = chess.board()
    for (const [fileStep, rankStep] of directions) {
      const ray = []
      for (let distance = 1; distance < 8; distance++) {
        const x = file + fileStep * distance
        const y = rank + rankStep * distance
        if (x < 0 || x > 7 || y < 0 || y > 7) break
        const piece = board[7 - y][x]
        if (piece) {
          ray.push(piece)
          if (ray.length === 2) break
        }
      }
      if (ray.length === 2 && ray[0].color === enemyColor && ray[1].color === enemyColor) {
        const firstValue = pieceValues[ray[0].type]
        const secondValue = pieceValues[ray[1].type]
        if (firstValue < secondValue) lineTheme = 'Açmaz'
        if (firstValue > secondValue && ray[0].type !== 'k') lineTheme = 'Şiş'
        if (lineTheme) break
      }
    }
  }
  chess.undo()

  if (fork) return 'Çatal'
  if (discoveredCheck) return 'Açmaz şah'
  if (lineTheme) return lineTheme
  if (move.san.includes('+')) return 'Şah çekme'
  return 'En iyi hamle'
}

function generatePuzzles(start, count, kind) {
  const puzzles = []
  const knownPositions = new Set()
  let seedIndex = start
  while (puzzles.length < count) {
    const seed = seedIndex++
    const rand = seededRandom(seed * (kind === 'tactic' ? 104729 : 7919))
    const chess = new Chess()
    const plies = 14 + Math.floor(rand() * 32)

    for (let ply = 0; ply < plies; ply++) {
      const moves = chess.moves({ verbose: true })
      if (!moves.length) break
      chess.move(moves[Math.floor(rand() * moves.length)])
    }

    const fen = chess.fen()
    if (knownPositions.has(fen) || chess.isGameOver()) continue
    knownPositions.add(fen)
    const answer = chooseBotMoveForPuzzle(chess, kind === 'tactic' ? start + puzzles.length : 0)
    if (!answer) continue
    const tactic = identifyTactic(chess, answer)
    if (kind === 'tactic' && tactic === 'En iyi hamle') continue
    const id = start + puzzles.length
    const n = puzzles.length + 1
    puzzles.push({
      id,
      fen,
      solution: `${answer.from}${answer.to}${answer.promotion || ''}`,
      level: n <= count * 0.34 ? 'Kolay' : n <= count * 0.68 ? 'Orta' : 'Zor',
      kind,
      tactic,
    })
  }
  return puzzles
}

function generatePuzzleCollections() {
  return { games: 500, tactics: 1500 }
}

function getPuzzlePage(kind, page) {
  const start = kind === 'game' ? 1 + page * 50 : 501 + page * 50
  const collectionSize = kind === 'game' ? puzzleCollections.games : puzzleCollections.tactics
  const count = Math.min(50, collectionSize - page * 50)
  return generatePuzzles(start, count, kind)
}

function generateCombinations() {
  return Array.from({ length: 100 }, (_, index) => {
    const [theme, description] = tacticThemes[index % tacticThemes.length]
    return {
      id: index + 1,
      theme,
      title: `${theme}: ${tacticVariations[Math.floor(index / tacticThemes.length) % tacticVariations.length]}`,
      description,
      variation: tacticVariations[Math.floor(index / tacticThemes.length) % tacticVariations.length],
      puzzleId: 501 + (index % 1500),
    }
  })
}

function chooseBotMoveForPuzzle(chess, preferredIndex = 0) {
  const moves = chess.moves({ verbose: true })
  if (!moves.length) return null
  if (preferredIndex === 0) {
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

  const candidates = new Map()
  const maximizing = chess.turn() === 'w'
  for (const move of moves) {
    chess.move(move)
    const score = evaluateBoard(chess)
    chess.undo()
    const tactic = identifyTactic(chess, move)
    const candidate = candidates.get(tactic)
    const isBetter = !candidate || (maximizing ? score > candidate.score : score < candidate.score)
    if (isBetter) candidates.set(tactic, { move, score })
  }
  if (preferredIndex > 0) {
    for (let offset = 0; offset < recognizedPuzzleThemes.length; offset++) {
      const index = (preferredIndex + offset) % recognizedPuzzleThemes.length
      const selected = candidates.get(recognizedPuzzleThemes[index])
      if (selected) return selected.move
    }
  }
  const best = [...candidates.values()].reduce((current, candidate) =>
    maximizing ? (candidate.score > current.score ? candidate : current) : (candidate.score < current.score ? candidate : current),
  )
  return best.move
}

const puzzleCollections = generatePuzzleCollections()
const combinations = generateCombinations()
const puzzlesById = new Map()

function renderApp() {
  $('#app').innerHTML = `
    <header class="topbar">
      <button class="brand" data-view="play" aria-label="Ana sayfa">
        <span class="brand-mark">♞</span>
        <span>NIGHT<span>CHESS</span></span>
      </button>
      <nav>
        <button class="nav-link ${view === 'play' ? 'active' : ''}" data-view="play">Oyna</button>
        <button class="nav-link ${view === 'games' ? 'active' : ''}" data-view="games">Oyunlar</button>
        <button class="nav-link ${view === 'tactics' ? 'active' : ''}" data-view="tactics">Taktikler</button>
        <button class="nav-link ${view === 'combinations' ? 'active' : ''}" data-view="combinations">Kombinasyonlar</button>
      </nav>
      <button class="icon-btn" id="themeBtn" aria-label="Temayı değiştir">☾</button>
    </header>
    <main>
      ${view === 'play' ? playTemplate() : view === 'combinations' ? combinationsTemplate() : collectionTemplate()}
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
          <div><strong id="botName">${levelLabel(selectedLevel)}</strong><small id="botLevel">${levelRating(selectedLevel)} Elo</small></div>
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
        <label>Bot seviyesi</label>
        <div class="level-picker">
          ${botLevels.map((level) => `
            <button class="${selectedLevel === level.id ? 'selected' : ''}" data-level="${level.id}">
              <span>${level.name}</span><small>${level.elo}</small>
            </button>
          `).join('')}
        </div>
        <button class="primary-btn" id="newGameBtn">Yeni Oyun</button>
        <button class="secondary-btn" id="analyzeBtn">Konumu analiz et</button>
        <div id="analysisResult" class="analysis-result" aria-live="polite">Analiz için düğmeye bas.</div>
        <div class="moves-head"><span>Hamleler</span><button id="undoBtn">Geri al</button></div>
        <div id="moveList" class="move-list"></div>
        <div class="status" id="gameStatus">Hamleni yap</div>
      </aside>
    </section>
  `
}

function collectionTemplate() {
  const isTactics = view === 'tactics'
  const kind = isTactics ? 'tactic' : 'game'
  const selectedCollection = isTactics ? puzzleCollections.tactics : puzzleCollections.games
  const pageSize = 50
  const pageCount = Math.ceil(selectedCollection / pageSize)
  const pageItems = getPuzzlePage(kind, puzzlePage)
  pageItems.forEach((puzzle) => puzzlesById.set(puzzle.id, puzzle))
  return `
    <section class="puzzles-layout">
      ${currentPuzzle ? puzzleTemplate() : `
        <div class="puzzles-heading">
          <div>
            <span class="eyebrow">EĞİTİM MODU</span>
            <h1>${isTactics ? 'Taktik Alıştırmaları' : 'Satranç Oyunları'}</h1>
            <p class="collection-description">${isTactics ? 'Şah, çatal, taş kazanma ve daha fazlasını çalış.' : '200 başlangıç + 300 yeni çalışma pozisyonu.'}</p>
          </div>
          <div class="progress-card"><strong>${puzzleSolved.size}</strong><span>/ 2.000 çözüldü</span></div>
        </div>
        <div class="collection-summary">
          <span>${isTactics ? '1.500 taktik alıştırması' : '500 oyun pozisyonu'}</span>
          <span>${pageItems.length} gösteriliyor · Sayfa ${puzzlePage + 1}/${pageCount}</span>
        </div>
        <div class="puzzle-grid">
          ${pageItems.map((puzzle) => `
            <button class="puzzle-card ${puzzleSolved.has(puzzle.id) ? 'solved' : ''}" data-puzzle="${puzzle.id}">
              <span class="puzzle-number">${String(puzzle.id).padStart(3, '0')}</span>
              <span class="puzzle-level ${puzzle.level.toLowerCase()}">${puzzle.tactic || puzzle.level}</span>
              ${puzzleSolved.has(puzzle.id) ? '<span class="check">✓</span>' : '<span class="play-arrow">→</span>'}
            </button>
          `).join('')}
        </div>
        <div class="pagination">
          <button class="secondary-btn" id="previousPage" ${puzzlePage === 0 ? 'disabled' : ''}>Önceki</button>
          <button class="secondary-btn" id="nextPage" ${puzzlePage >= pageCount - 1 ? 'disabled' : ''}>Sonraki</button>
        </div>
      `}
    </section>
  `
}

function combinationsTemplate() {
  return `
    <section class="puzzles-layout">
      ${currentPuzzle ? puzzleTemplate() : `
        <div class="puzzles-heading">
          <div>
            <span class="eyebrow">SATranç TAKTİKLERİ</span>
            <h1>100 Kombinasyon</h1>
            <p class="collection-description">Şah, çatal, şiş, açmaz ve diğer taktik fikirleri öğren.</p>
          </div>
          <div class="progress-card"><strong>100</strong><span>farklı çalışma</span></div>
        </div>
        <div class="combination-grid">
          ${combinations.map((item) => `
            <article class="combination-card">
              <span class="eyebrow">KOMBİNASYON ${String(item.id).padStart(3, '0')}</span>
              <h2>${item.title}</h2>
              <p>${item.description}</p>
              <div class="combination-footer">
                <span>${item.theme} çalışması</span>
                <button class="text-btn" data-puzzle="${item.puzzleId}">Taktik çalışmasını aç →</button>
              </div>
            </article>
          `).join('')}
        </div>
      `}
    </section>
  `
}

function puzzleTemplate() {
  return `
    <div class="puzzle-page">
      <button class="back-btn" id="backPuzzles">← Geri dön</button>
      <div class="puzzle-main">
        <div class="board-column puzzle-board">
          <div class="board-shell"><div id="board" class="board" aria-label="Bulmaca tahtası"></div></div>
        </div>
        <aside class="puzzle-info">
          <span class="eyebrow">${currentPuzzle.kind === 'tactic' ? 'TAKTİK' : 'OYUN'} ${String(currentPuzzle.id).padStart(3, '0')}</span>
          <h2>${currentPuzzle.tactic || currentPuzzle.level}</h2>
          <p>En iyi hamleyi yap. Sıra <strong>${game.turn() === 'w' ? 'beyazlarda' : 'siyahta'}.</strong></p>
          <div id="puzzleStatus" class="status">Hamleni seç</div>
          <button class="primary-btn" id="puzzleHint">İpucu göster</button>
        </aside>
      </div>
    </div>
  `
}

function levelLabel(level) {
  const selected = botLevels.find((item) => item.id === level) || botLevels[0]
  return `${selected.name} Bot`
}

function levelRating(level) {
  return (botLevels.find((item) => item.id === level) || botLevels[0]).elo
}

function bindApp() {
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => {
      clearTimeout(botMoveTimer)
      botMoveTimer = null
      view = button.dataset.view
      puzzlePage = 0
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
    clearTimeout(botMoveTimer)
    botMoveTimer = null
    game = new Chess()
    selectedSquare = null
    renderApp()
  })

  $('#undoBtn')?.addEventListener('click', () => {
    clearTimeout(botMoveTimer)
    botMoveTimer = null
    game.undo()
    if (game.turn() === 'b') game.undo()
    renderBoard()
  })

  $('#analyzeBtn')?.addEventListener('click', () => {
    const result = $('#analysisResult')
    if (!result) return
    const bestMove = chooseBotMove(game, { analysis: true })
    if (!bestMove) {
      result.textContent = 'Analiz edilecek yasal hamle yok.'
      return
    }
    const san = game.move(bestMove).san
    const score = evaluateBoard(game)
    game.undo()
    const whitePerspective = game.turn() === 'w' ? score : -score
    const advantage = Math.abs(whitePerspective) < 50
      ? 'Denge'
      : `${whitePerspective > 0 ? 'Beyaz' : 'Siyah'} yaklaşık ${Math.abs(Math.round(whitePerspective / 100))} piyon önde`
    result.textContent = `Önerilen hamle: ${san} · ${advantage}`
  })

  $('#previousPage')?.addEventListener('click', () => {
    puzzlePage = Math.max(0, puzzlePage - 1)
    renderApp()
  })

  $('#nextPage')?.addEventListener('click', () => {
    const items = view === 'tactics' ? puzzleCollections.tactics : puzzleCollections.games
    puzzlePage = Math.min(Math.ceil(items / 50) - 1, puzzlePage + 1)
    renderApp()
  })

  document.querySelectorAll('[data-puzzle]').forEach((button) => {
    button.addEventListener('click', () => {
      const puzzleId = Number(button.dataset.puzzle)
      const kind = puzzleId <= 500 ? 'game' : 'tactic'
      const chunk = kind === 'game'
        ? Math.floor((puzzleId - 1) / 50)
        : Math.floor((puzzleId - 501) / 50)
      const puzzle = puzzlesById.get(puzzleId) || getPuzzlePage(kind, chunk).find((item) => item.id === puzzleId)
      if (!puzzle) return
      puzzlesById.set(puzzleId, puzzle)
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
  if (game.isGameOver() || (!currentPuzzle && game.turn() === 'b')) return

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
          clearTimeout(botMoveTimer)
          setStatus('Bot düşünüyor...')
          botMoveTimer = setTimeout(makeBotMove, 450)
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
  botMoveTimer = null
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
    game.undo()
    selectedSquare = null
    renderBoard()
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
