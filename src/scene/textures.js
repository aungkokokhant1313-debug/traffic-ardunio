import * as THREE from 'three';

/**
 * Procedural HTML5 Canvas texture generators so the simulation runs
 * offline with crisp, realistic surface detail and zero broken asset URLs.
 */

export function createAsphaltTexture(repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#2d3138';
  ctx.fillRect(0, 0, 256, 256);

  // Fine mineral aggregate speckle
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 34 + Math.floor(Math.random() * 26);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 5})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  // Subtle tire wear sheen streaks
  ctx.fillStyle = 'rgba(18, 20, 24, 0.08)';
  for (let i = 0; i < 16; i++) {
    ctx.fillRect(Math.random() * 256, 0, 3 + Math.random() * 6, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createSidewalkTexture(repeatX = 4, repeatY = 4) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#aeb5be';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle concrete noise
  for (let i = 0; i < 2500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 160 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Paver expansion joints
  ctx.strokeStyle = 'rgba(72, 80, 92, 0.38)';
  ctx.lineWidth = 2;
  const step = 64;
  for (let p = 0; p <= 256; p += step) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(256, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createGrassTexture(repeatX = 12, repeatY = 12) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#4c7344';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const g = 98 + Math.floor(Math.random() * 38);
    const r = Math.floor(g * 0.64);
    const b = Math.floor(g * 0.56);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(x, y, 2, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBuildingFacadeTexture({
  baseColor = '#d8dee9',
  glassColor = '#2b4a6f',
  glassHighlight = '#5d8ab8',
  cols = 6,
  rows = 8,
  mullionColor = '#475569'
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 512);

  const cellW = 512 / cols;
  const cellH = 512 / rows;
  const padX = cellW * 0.14;
  const padY = cellH * 0.18;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cellW + padX;
      const y = r * cellH + padY;
      const w = cellW - padX * 2;
      const h = cellH - padY * 2;

      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, glassHighlight);
      grad.addColorStop(0.45, glassColor);
      grad.addColorStop(1, '#1a2f4a');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // Subtle interior blind / warm room variation
      if ((r * 7 + c * 13) % 5 === 0) {
        ctx.fillStyle = 'rgba(255, 241, 200, 0.22)';
        ctx.fillRect(x + 2, y + h * 0.45, w - 4, h * 0.5);
      }

      // Window frame
      ctx.strokeStyle = mullionColor;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x, y, w, h);
    }

    // Horizontal floor spandrel line
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.fillRect(0, r * cellH, 512, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createSignTexture(text, {
  bg = '#ffffff',
  fg = '#dc2626',
  borderColor = '#dc2626',
  icon = null,
  width = 512,
  height = 128
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, width - 8, height - 8);

  let textCenterX = width / 2;
  if (icon === 'cross') {
    const cx = 66;
    const cy = height / 2;
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(cx - 12, cy - 32, 24, 64);
    ctx.fillRect(cx - 32, cy - 12, 64, 24);
    textCenterX = width / 2 + 28;
  } else if (icon === 'badge') {
    const cx = 64;
    const cy = height / 2;
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 30);
    ctx.lineTo(cx + 24, cy - 18);
    ctx.lineTo(cx + 20, cy + 16);
    ctx.lineTo(cx, cy + 32);
    ctx.lineTo(cx - 20, cy + 16);
    ctx.lineTo(cx - 24, cy - 18);
    ctx.closePath();
    ctx.fill();
    textCenterX = width / 2 + 26;
  }

  ctx.fillStyle = fg;
  ctx.font = 'bold 46px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, textCenterX, height / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createHelipadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 256, 256);

  // Outer yellow circle
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(128, 128, 102, 0, Math.PI * 2);
  ctx.stroke();

  // White inner cross/H
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 130px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('H', 128, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createEmergencyRoofTexture(type) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (type === 'ambulance') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 512);

    // High-vis red roof stripes
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, 22, 512);
    ctx.fillRect(234, 0, 22, 512);

    // Prominent Red Cross on roof for overhead clarity
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(104, 175, 48, 160);
    ctx.fillRect(48, 231, 160, 48);
  } else {
    // Police car roof
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 512);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 90);
    ctx.fillRect(0, 422, 256, 90);

    ctx.fillStyle = '#1e3a8a';
    ctx.font = 'bold 58px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('POLICE', 128, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
