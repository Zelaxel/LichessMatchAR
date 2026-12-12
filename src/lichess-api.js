const HOST = 'https://lichess.org';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const SILENCIO_MAX = 30000; // sin datos durante este tiempo = conexión muerta
 
/** Lee el token de LICHESS_TOKEN (Node) o de config.js (navegador). */
export async function load_token() {
  const env = globalThis.process?.env?.LICHESS_TOKEN;
  if (env) return env.trim();
  try {
    const { LICHESS_TOKEN } = await import('./config.js');
    if (LICHESS_TOKEN) return LICHESS_TOKEN.trim();
  } catch { /* no hay config.js */ }
  throw new Error('Falta el token: define LICHESS_TOKEN o crea config.js');
}
 
// ---------- Posición (solo aplica jugadas; la legalidad la decide Lichess) ----------
function parse_fen(fen) {
  const [placement, turn] = fen.split(' ');
  const squares = {};
  placement.split('/').forEach((row, r) => {
    let file = 0;
    for (const c of row) {
      if (c >= '1' && c <= '8') file += Number(c);
      else squares['abcdefgh'[file++] + (8 - r)] = c;
    }
  });
  return { squares, turn: turn === 'b' ? 'black' : 'white' };
}
 
const color_of = (p) => (p === p.toUpperCase() ? 'white' : 'black');
 
/** Aplica una jugada UCI y devuelve su descripción normalizada. */
function apply_move(pos, uci) {
  const s = pos.squares;
  const from = uci.slice(0, 2);
  let to = uci.slice(2, 4);
  const promotion = uci[4] || null;
  const piece = s[from];
  const color = color_of(piece);
  let captured = null;
  let rook = null;
 
  const target = s[to];
  const own_rook = target?.toLowerCase() === 'r' && color_of(target) === color;
  const castling = piece.toLowerCase() === 'k' &&
    (own_rook || Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2);
 
  if (castling) {
    // Lichess puede notar el enroque como e1g1 o como "rey a torre" (e1h1)
    const short = to[0] > from[0];
    const rank = from[1];
    rook = { from: (short ? 'h' : 'a') + rank, to: (short ? 'f' : 'd') + rank };
    to = (short ? 'g' : 'c') + rank;
    const r = s[rook.from];
    delete s[rook.from];
    s[rook.to] = r;
  } else if (target) {
    captured = to;
  } else if (piece.toLowerCase() === 'p' && from[0] !== to[0]) {
    captured = to[0] + from[1]; // al paso
    delete s[captured];
  }
 
  delete s[from];
  s[to] = promotion ? (color === 'white' ? promotion.toUpperCase() : promotion) : piece;
  pos.turn = color === 'white' ? 'black' : 'white';
  return { from, to, promotion, uci: from + to + (promotion || ''), color, captured, rook };
}
 
// ---------- Cliente ----------
export class LichessBoard {
    /**
     * Callbacks (todos opcionales):
     *  on_game_start(color, fen_inicial, id)
     *  on_move(movimiento, lista_completa)   jugadas que NO enviaste con send_move
     *  on_game_end({status, winner, resultado})
     *  on_move_rejected(uci, motivo)
     *  on_sync(posicion, lista_completa)     tras una jugada deshecha (takeback)
     *  on_draw_offer()
     *  on_status(texto)   on_error(error)
     */
  constructor({ token, ...callbacks }) {
    if (!token) throw new Error('Falta el token');
    this.token = token;
    this.cb = callbacks;
    this.game = null;
    this.known = new Map();          // partidas activas compatibles
    this.queue = Promise.resolve();  // una sola petición a la vez
    this.blocked_until = 0;          // pausa tras un 429
    this.running = null;
  }
 
  start() {
    if (this.running) return;
    this.running = new AbortController();
    this.#stream('/api/stream/event', this.running.signal, (e) => this.#on_event(e));
  }
 
  stop() {
    this.running?.abort();
    this.game?.abort.abort();
    this.running = this.game = null;
    this.known.clear();
  }
 
  /** Copia de la posición: { e1: 'K', e2: 'P', ... } (mayúsculas = blancas). */
  position() { return { ...this.game?.pos.squares }; }
  moves() { return [...(this.game?.moves ?? [])]; }
  turn() { return this.game?.pos.turn ?? null; }
  color() { return this.game?.color ?? null; }
 
  // ----- Acciones -----
  async send_move(origen, destino, coronacion = null, { offer_draw = false } = {}) {
    const g = this.game;
    let uci = `${origen}${destino}${coronacion ?? ''}`.toLowerCase();
    const reject = (motivo) => {
      this.#emit('on_move_rejected', uci, motivo);
      return { ok: false, error: motivo };
    };
    if (!g?.ready || g.ended) return reject('No hay partida en curso');
    if (g.pending) return reject('Aún se está enviando la jugada anterior');
    if (g.pos.turn !== g.color) return reject('No es tu turno');
 
    const from = uci.slice(0, 2);
    const piece = g.pos.squares[from];
    if (!piece || color_of(piece) !== g.color) return reject('No hay una pieza tuya en el origen');
    if (piece.toLowerCase() === 'p' && /[18]/.test(uci[3]) && !coronacion)
      return reject('Falta la pieza de coronación: q, r, b o n');
 
    // Normaliza el enroque para reconocer luego el eco del stream
    try { uci = apply_move({ squares: { ...g.pos.squares } }, uci).uci; }
    catch { return reject('Jugada mal formada'); }
 
    const pending = { uci, index: g.moves.length, seen: false };
    const echo = new Promise((res) => (pending.resolve = res));
    g.pending = pending;
 
    const query = offer_draw ? '?offeringDraw=true' : '';
    const r = await this.#post(`/api/board/game/${g.id}/move/${uci}${query}`,
      () => !g.ended && g.moves.length === pending.index);
 
    // Se espera a que el stream confirme, para que position() esté al día
    if (r.ok && !pending.seen) await Promise.race([echo, sleep(5000)]);
 
    if (r.ok || pending.seen) return { ok: true }; // si el eco llegó, la jugada existe
    if (g.pending === pending) g.pending = null;
    return reject(r.error);
  }
 
  resign() { return this.#action('resign'); }
  abort() { return this.#action('abort'); }          // solo al principio de la partida
  offer_draw() { return this.#action('draw/yes'); }  // también acepta una oferta
  accept_draw() { return this.#action('draw/yes'); }
  decline_draw() { return this.#action('draw/no'); }
 
  async #action(path) {
    if (!this.game || this.game.ended) return { ok: false, error: 'No hay partida en curso' };
    const r = await this.#post(`/api/board/game/${this.game.id}/${path}`);
    if (!r.ok) this.#emit('on_error', new Error(`${path}: ${r.error}`));
    return r;
  }
 
  // ----- HTTP -----
  #post(path, still_valid = () => true) {
    const job = this.queue.then(async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        await sleep(this.blocked_until - Date.now());
        if (!still_valid()) return { ok: false, error: 'La posición cambió; no se reenvía' };
        try {
          const res = await fetch(HOST + path, {
            method: 'POST',
            headers: { Authorization: `Bearer ${this.token}` },
            signal: AbortSignal.timeout(10000),
          });
          if (res.status === 429) { this.#rate_limited(); continue; }
          if (res.ok) return { ok: true };
          const body = await res.json().catch(() => ({}));
          return { ok: false, status: res.status, error: String(body.error ?? `HTTP ${res.status}`) };
        } catch (e) {
          return { ok: false, error: `Error de red: ${e.message}` };
        }
      }
      return { ok: false, status: 429, error: 'Límite de peticiones (429)' };
    });
    this.queue = job.catch(() => {});
    return job;
  }
 
  #rate_limited() {
    this.blocked_until = Date.now() + 60000;
    this.#emit('on_status', 'Lichess devolvió 429: pausa de 60 s');
  }
 
  // Mantiene un stream NDJSON abierto, reconectando hasta que se aborte
  async #stream(path, signal, handle) {
    let delay = 1000;
    while (!signal.aborted) {
      await sleep(this.blocked_until - Date.now(), signal);
      if (signal.aborted) return;
      const conn = new AbortController();
      const cancel = () => conn.abort();
      signal.addEventListener('abort', cancel);
      let timer;
      const watchdog = () => {
        clearTimeout(timer);
        timer = setTimeout(cancel, SILENCIO_MAX);
      };
      const opened = Date.now();
      try {
        watchdog();
        const res = await fetch(HOST + path, {
          headers: { Authorization: `Bearer ${this.token}` },
          signal: conn.signal,
        });
        if (res.status === 429) this.#rate_limited();
        else if ([401, 403, 404].includes(res.status)) {
          this.#emit('on_error', new Error(
            res.status === 404 ? 'Partida no encontrada' : 'Token inválido o sin permiso board:play'));
          return;
        } else if (!res.ok) throw new Error(`HTTP ${res.status}`);
        else {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          while (!signal.aborted) {
            const { value, done } = await reader.read();
            if (done) break;
            watchdog();
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop();
            for (const line of lines) {
              if (!line.trim() || signal.aborted) continue; // línea vacía = keep-alive
              try { handle(JSON.parse(line)); }
              catch (e) { this.#emit('on_error', e); }
            }
          }
        }
      } catch (e) {
        if (!signal.aborted) this.#emit('on_status', `Stream cortado (${e.message})`);
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        conn.abort();
      }
      if (signal.aborted) return;
      if (Date.now() - opened > SILENCIO_MAX) delay = 1000;
      await sleep(delay, signal);
      delay = Math.min(delay * 2, 30000);
    }
  }
 
  // ----- Eventos -----
  #on_event(e) {
    const info = e.game;
    if (e.type === 'gameStart') {
      if (info.compat && !info.compat.board) {
        this.#emit('on_error', new Error(`La partida ${info.gameId} no es compatible con la Board API`));
        return;
      }
      this.known.set(info.gameId, info);
      // Una partida en tiempo real tiene prioridad sobre una por correspondencia
      if (!this.game || (this.game.speed === 'correspondence' && info.speed !== 'correspondence'))
        this.#attach(info);
    } else if (e.type === 'gameFinish') {
      this.known.delete(info.gameId);
      // Respaldo por si el stream de la partida no entregó el final
      const g = this.game;
      if (g?.id === info.gameId)
        setTimeout(() => this.#finish(g, info.status?.name ?? 'unknownFinish', info.winner), 5000);
    }
  }
 
  #attach(info) {
    this.game?.abort.abort();
    const g = {
      id: info.gameId, color: info.color, speed: info.speed, abort: new AbortController(),
      ready: false, ended: false, raw: [], moves: [], pos: parse_fen(START_FEN),
      fen: START_FEN, pending: null, draw: false,
    };
    this.game = g;
    this.#stream(`/api/board/game/stream/${g.id}`, g.abort.signal, (m) => this.#on_game(g, m));
  }
 
  #on_game(g, msg) {
    if (g !== this.game || g.ended) return;
    if (msg.type === 'gameState') return this.#on_state(g, msg, false);
    if (msg.type !== 'gameFull') return;
 
    if (!['standard', 'fromPosition'].includes(msg.variant.key)) {
      this.#emit('on_error', new Error(`Variante no soportada: ${msg.variant.key}`));
      this.known.delete(g.id);
      return this.#next();
    }
    const first = !g.ready; // en una reconexión llega otro gameFull
    if (first) {
      g.fen = msg.initialFen === 'startpos' ? START_FEN : msg.initialFen;
      g.pos = parse_fen(g.fen);
      g.ready = true;
      this.#emit('on_game_start', g.color, g.fen, g.id);
    }
    this.#on_state(g, msg.state, first);
  }
 
  #on_state(g, state, history) {
    const raw = state.moves ? state.moves.split(' ') : [];
 
    if (g.raw.some((m, i) => raw[i] !== m)) { // se ha deshecho alguna jugada
      g.pos = parse_fen(g.fen);
      g.moves = raw.map((m) => apply_move(g.pos, m).uci);
      g.raw = raw;
      g.pending?.resolve();
      g.pending = null;
      if (this.cb.on_sync) this.#emit('on_sync', this.position(), this.moves());
      else { // sin on_sync: se reinicia el tablero y se repiten las jugadas
        this.#emit('on_game_start', g.color, g.fen, g.id);
        const replay = parse_fen(g.fen);
        g.moves.forEach((m, i) =>
          this.#emit('on_move', { ...apply_move(replay, m), history: true }, g.moves.slice(0, i + 1)));
      }
    } else {
      for (let i = g.raw.length; i < raw.length; i++) {
        const move = apply_move(g.pos, raw[i]);
        g.raw.push(raw[i]);
        g.moves.push(move.uci);
        const p = g.pending;
        if (p && p.index === i) {
          g.pending = null;
          if (p.uci === move.uci) { // eco de nuestra jugada: no se duplica
            p.seen = true;
            p.resolve();
            continue;
          }
          p.resolve();
        }
        this.#emit('on_move', { ...move, history }, this.moves());
      }
    }
 
    const offered = Boolean(g.color === 'white' ? state.bdraw : state.wdraw);
    if (offered && !g.draw) this.#emit('on_draw_offer');
    g.draw = offered;
 
    if (!['created', 'started'].includes(state.status)) this.#finish(g, state.status, state.winner);
  }
 
  #finish(g, status, winner = null) {
    if (g !== this.game || g.ended) return;
    g.ended = true;
    g.pending?.resolve();
    let resultado = 'terminada';
    if (winner) resultado = winner === g.color ? 'victoria' : 'derrota';
    else if (status === 'aborted' || status === 'noStart') resultado = 'anulada';
    else if (['draw', 'stalemate', 'outoftime', 'timeout', 'insufficientMaterialClaim'].includes(status))
      resultado = 'tablas';
    this.known.delete(g.id);
    this.#emit('on_game_end', { status, winner, resultado });
    this.#next();
  }
 
  // Suelta la partida actual y pasa a otra que siga abierta, si la hay
  #next() {
    const g = this.game;
    g.ended = true;
    g.abort.abort();
    const info = [...this.known.values()].find((i) => i.gameId !== g.id);
    if (info) this.#attach(info);
  }
 
  #emit(name, ...args) {
    try { this.cb[name]?.(...args); }
    catch (e) { console.error(`Error en ${name}:`, e); }
  }
}
 
function sleep(ms, signal) {
  if (!(ms > 0) || signal?.aborted) return Promise.resolve();
  return new Promise((res) => {
    const done = () => { clearTimeout(t); signal?.removeEventListener('abort', done); res(); };
    const t = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
  });
}
 