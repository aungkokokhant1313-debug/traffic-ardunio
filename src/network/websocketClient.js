const DIR_ALIASES = {
  n: 'north',
  north: 'north',
  s: 'south',
  south: 'south',
  e: 'east',
  east: 'east',
  w: 'west',
  west: 'west'
};

const STATE_ALIASES = {
  r: 'red',
  red: 'red',
  y: 'yellow',
  yellow: 'yellow',
  amber: 'yellow',
  g: 'green',
  green: 'green'
};

function normalizeDir(key) {
  return DIR_ALIASES[String(key || '').trim().toLowerCase()] || null;
}

function normalizeState(val) {
  return STATE_ALIASES[String(val || '').trim().toLowerCase()] || null;
}

/**
 * WebSocket interface prepared for external Python/Arduino adaptive traffic light controllers.
 *
 * Supported incoming JSON message formats:
 *  1) Single direction:  {"direction": "north", "state": "green"}
 *  2) Signal map:        {"signals": {"north": "green", "south": "green", "east": "red", "west": "red"}}
 *  3) Direct keys:       {"north": "green", "south": "green", "east": "red", "west": "red"}
 *  4) Phase shortcut:    {"phase": "NS_GREEN" | "EW_GREEN" | "ALL_RED"}
 *  5) Mode switch:       {"mode": "auto" | "manual"}
 *  6) Playback control:  {"command": "start" | "pause" | "reset"}
 *
 * Also supports lightweight plain-text Arduino bridge strings such as:
 *  "N:GREEN,S:GREEN,E:RED,W:RED" or "NS_GREEN"
 */
export class ArduinoWebSocketClient {
  constructor({ signalController, onPlaybackCommand, onAmbulanceCommand, onStatusChange, onLog }) {
    this.signalController = signalController;
    this.onPlaybackCommand = onPlaybackCommand;
    this.onAmbulanceCommand = onAmbulanceCommand;
    this.onStatusChange = onStatusChange;
    this.onLog = onLog;

    this.socket = null;
    this.url = 'ws://localhost:8765';
    this.autoReconnect = true;
    this.shouldStayConnected = false;
    this.reconnectTimer = null;
    this.status = 'disconnected';
  }

  setStatus(status, message) {
    this.status = status;
    if (this.onStatusChange) this.onStatusChange(status);
    if (message && this.onLog) this.onLog(message);
  }

  connect(url) {
    if (url) this.url = url.trim();
    this.clearReconnectTimer();
    this.shouldStayConnected = true;

    if (this.socket) {
      this.socket.onclose = null;
      this.socket.onerror = null;
      this.socket.close();
      this.socket = null;
    }

    if (!this.url.startsWith('ws://') && !this.url.startsWith('wss://')) {
      this.setStatus('error', 'Invalid URL: must start with ws:// or wss://');
      this.shouldStayConnected = false;
      return;
    }

    this.setStatus('connecting', `Connecting to ${this.url}...`);

    try {
      const ws = new WebSocket(this.url);
      this.socket = ws;

      ws.onopen = () => {
        this.setStatus('connected', `Connected to ${this.url}`);
        this.sendAck('connected');
      };

      ws.onmessage = (event) => {
        this.handleMessage(event.data);
      };

      ws.onerror = () => {
        this.setStatus('error', `Connection error on ${this.url}`);
      };

      ws.onclose = () => {
        this.socket = null;
        if (this.shouldStayConnected && this.autoReconnect) {
          this.setStatus('disconnected', 'Disconnected — retrying in 3s...');
          this.reconnectTimer = setTimeout(() => {
            if (this.shouldStayConnected) this.connect(this.url);
          }, 3000);
        } else {
          this.setStatus('disconnected', 'Disconnected.');
        }
      };
    } catch (err) {
      this.setStatus('error', `Failed to open WebSocket: ${err.message}`);
    }
  }

  disconnect() {
    this.shouldStayConnected = false;
    this.clearReconnectTimer();
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.setStatus('disconnected', 'Disconnected by user.');
  }

  setAutoReconnect(enabled) {
    this.autoReconnect = Boolean(enabled);
    if (!this.autoReconnect) this.clearReconnectTimer();
  }

  clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  sendAck(eventType = 'ack') {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    const snap = this.signalController.getSnapshot();
    const payload = {
      type: eventType,
      timestamp: Date.now(),
      mode: snap.mode,
      signals: snap.states
    };
    try {
      this.socket.send(JSON.stringify(payload));
    } catch {
      // Ignore send errors on closing socket
    }
  }

  handleMessage(rawData) {
    const text = String(rawData || '').trim();
    if (!text) return;

    // Try JSON first
    try {
      const data = JSON.parse(text);
      const handled = this.applyJsonCommand(data);
      if (handled) {
        if (this.onLog) this.onLog(`Applied: ${text}`);
        this.sendAck('ack');
        return;
      }
      if (this.onLog) this.onLog(`Ignored unknown JSON: ${text}`);
      return;
    } catch {
      // Fallback to compact Arduino text format (e.g. "N:GREEN,S:GREEN,E:RED,W:RED" or "NS_GREEN")
      const handled = this.applyTextCommand(text);
      if (handled) {
        if (this.onLog) this.onLog(`Applied text cmd: ${text}`);
        this.sendAck('ack');
      } else if (this.onLog) {
        this.onLog(`Unrecognized payload: ${text}`);
      }
    }
  }

  applyJsonCommand(data) {
    if (!data || typeof data !== 'object') return false;
    let applied = false;

    if (typeof data.mode === 'string') {
      const m = data.mode.toLowerCase();
      if (m === 'auto' || m === 'manual') {
        this.signalController.setMode(m);
        applied = true;
      }
    }

    if (typeof data.phase === 'string') {
      if (this.signalController.setPhasePreset(data.phase)) {
        applied = true;
      }
    }

    if (data.direction && data.state) {
      const d = normalizeDir(data.direction);
      const s = normalizeState(data.state);
      if (d && s) {
        this.signalController.setDirection(d, s);
        applied = true;
      }
    }

    // Batch object under data.signals or directly on data
    const candidateMap = data.signals && typeof data.signals === 'object' ? data.signals : data;
    const normalizedBatch = {};
    let batchCount = 0;
    Object.entries(candidateMap).forEach(([k, v]) => {
      const d = normalizeDir(k);
      const s = normalizeState(v);
      if (d && s) {
        normalizedBatch[d] = s;
        batchCount++;
      }
    });
    if (batchCount > 0) {
      this.signalController.setMultiple(normalizedBatch);
      applied = true;
    }

    if (typeof data.command === 'string' && this.onPlaybackCommand) {
      const cmd = data.command.toLowerCase();
      if (cmd === 'start' || cmd === 'pause' || cmd === 'reset') {
        this.onPlaybackCommand(cmd);
        applied = true;
      }
    }

    if (typeof data.spawn === 'string' && this.onAmbulanceCommand) {
      if (data.spawn.toLowerCase() === 'ambulance') {
        const dir = normalizeDir(data.direction) || 'north';
        this.onAmbulanceCommand({ action: 'spawn', direction: dir });
        applied = true;
      }
    }

    if (data.remove === 'ambulance' && this.onAmbulanceCommand) {
      this.onAmbulanceCommand({ action: 'remove' });
      applied = true;
    }

    if (typeof data.emergencyMode === 'string' && this.onAmbulanceCommand) {
      const m = data.emergencyMode.toLowerCase();
      if (m === 'normal' || m === 'emergency') {
        this.onAmbulanceCommand({ action: 'mode', mode: m });
        applied = true;
      }
    }

    return applied;
  }

  applyTextCommand(text) {
    const upper = text.toUpperCase();
    if (upper === 'NS_GREEN' || upper === 'EW_GREEN' || upper === 'ALL_RED') {
      return this.signalController.setPhasePreset(upper);
    }
    if (upper === 'AUTO' || upper === 'MANUAL') {
      this.signalController.setMode(upper.toLowerCase());
      return true;
    }

    const parts = text.split(/[,;\s]+/);
    const batch = {};
    let count = 0;
    parts.forEach((part) => {
      const [k, v] = part.split(/[:=]/);
      const d = normalizeDir(k);
      const s = normalizeState(v);
      if (d && s) {
        batch[d] = s;
        count++;
      }
    });
    if (count > 0) {
      return this.signalController.setMultiple(batch);
    }
    return false;
  }
}
