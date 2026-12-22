/* global document, devicePixelRatio */
// Iconos y «fotos» de las páginas de ejemplo. Las fotos se inventan aquí con un azar
// fijo: no tienen derechos de nadie y cada medida ve exactamente los mismos píxeles.

const ICONS = {
  buscar: '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/>',
  casa: '<path d="m3 11 9-8 9 8M5 10v10h14V10"/>',
  ajustes:
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M5 19l3-3M16 8l3-3"/>',
  campana: '<path d="M6 17v-6a6 6 0 0 1 12 0v6l2 2H4zM10 22h4"/>',
  persona: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.500 3.500-7 8-7s8 2.500 8 7"/>',
  carpeta: '<path d="M3 6h6l2 2h10v11H3z"/>',
  archivo: '<path d="M6 3h8l5 5v13H6zM14 3v5h5"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  borrar: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  editar: '<path d="M4 20h4L20 8l-4-4L4 16z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  estrella:
    '<path d="m12 3 2.700 5.800 6.300.8-4.600 4.400 1.200 6.300-5.600-3.100-5.600 3.100 1.200-6.300L3 9.600l6.300-.8z"/>',
  carro:
    '<path d="M2 4h4l2 11h10l2-8H7"/><circle cx="10" cy="19" r="1.500"/><circle cx="17" cy="19" r="1.500"/>',
  corazon: '<path d="M12 20S4 14.500 4 9a4 4 0 0 1 8-1.500A4 4 0 0 1 20 9c0 5.500-8 11-8 11z"/>',
  descargar: '<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>',
  jugar: '<path d="m7 4 13 8-13 8z"/>',
  rama: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10M18 10c0 5-8 3-11 7"/>',
  abajo: '<path d="m6 9 6 6 6-6"/>',
  derecha: '<path d="m9 6 6 6-6 6"/>',
  izquierda: '<path d="m15 6-6 6 6 6"/>',
  puntos:
    '<g fill="currentColor"><circle cx="5" cy="12" r="1.200"/><circle cx="12" cy="12" r="1.200"/><circle cx="19" cy="12" r="1.200"/></g>',
  enviar: '<path d="m3 11 18-8-8 18-2-8z"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  tarjeta: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>',
  marca: '<path d="m5 13 4 4L19 7"/>',
  equis: '<path d="M6 6l12 12M18 6 6 18"/>',
  calendario: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  clip: '<path d="m20 11-8 8a5 5 0 0 1-7-7l8-8a3.500 3.500 0 0 1 5 5l-8 8a2 2 0 0 1-3-3l7-7"/>',
  escudo: '<path d="M12 3 4 6v6c0 5 3.500 8 8 9 4.500-1 8-4 8-9V6z"/>',
  rayo: '<path d="M13 2 5 14h6l-1 8 8-12h-6z"/>',
  subir: '<path d="M12 20V7M7 11l5-5 5 5"/>',
  bajar: '<path d="M12 4v13M7 13l5 5 5-5"/>',
};
for (const el of document.querySelectorAll('[data-icono]')) {
  const size = el.dataset.lado ?? 20;
  el.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block">${ICONS[el.dataset.icono]}</svg>`;
}

function random(seed) {
  let a = seed * 7919 + 13;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SCENES = {
  paisaje(c, w, h, next, [sky, haze, near, far]) {
    const g = c.createLinearGradient(0, 0, 0, h * 0.7);
    g.addColorStop(0, sky);
    g.addColorStop(1, haze);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,244,214,.9)';
    c.beginPath();
    c.arc(w * (0.2 + next() * 0.6), h * 0.28, h * 0.08, 0, 7);
    c.fill();
    for (const [color, base] of [
      [far, 0.52],
      [near, 0.7],
    ]) {
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x <= w; x += w / 24)
        c.lineTo(x, h * (base + 0.09 * Math.sin(x / (w * (0.09 + next() * 0.02))) + next() * 0.05));
      c.lineTo(w, h);
      c.fill();
    }
    for (let i = 0; i < 40; i++) {
      c.fillStyle = `rgba(${(next() * 60) | 0},${(60 + next() * 90) | 0},${(next() * 50) | 0},.55)`;
      c.beginPath();
      c.ellipse(next() * w, h * (0.8 + next() * 0.2), w * 0.03, h * 0.04, 0, 0, 7);
      c.fill();
    }
  },
  retrato(c, w, h, next, [back, skin, hair, clothes]) {
    const g = c.createRadialGradient(w * 0.3, h * 0.2, 0, w / 2, h / 2, w);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.25, back);
    g.addColorStop(1, '#20242c');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const shape = (color, x, y, rx, ry) => {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(w * x, h * y, w * rx, h * ry, 0, 0, 7);
      c.fill();
    };
    shape(clothes, 0.5, 1.02, 0.42, 0.32);
    shape(hair, 0.5, 0.4, 0.24, 0.28);
    shape(skin, 0.5, 0.46, 0.18, 0.23);
    shape(hair, 0.5 + next() * 0.06, 0.25, 0.2, 0.1);
    shape('rgba(0,0,0,.6)', 0.43, 0.45, 0.02, 0.015);
    shape('rgba(0,0,0,.6)', 0.57, 0.45, 0.02, 0.015);
    shape('rgba(160,40,40,.7)', 0.5, 0.57, 0.05, 0.012);
  },
  plato(c, w, h, next, [table, food, sauce, leaf]) {
    c.fillStyle = table;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) {
      c.fillStyle = `rgba(0,0,0,${0.03 + next() * 0.06})`;
      c.fillRect(0, next() * h, w, h * 0.02);
    }
    const disc = (color, x, y, r) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(w * x, h * y, h * r, 0, 7);
      c.fill();
    };
    disc('rgba(0,0,0,.25)', 0.52, 0.56, 0.42);
    disc('#f4f1ea', 0.5, 0.52, 0.42);
    disc('#e2ddd2', 0.5, 0.52, 0.33);
    for (let i = 0; i < 60; i++) {
      const [a, d] = [next() * 7, next() * 0.25];
      disc(
        [food, sauce, leaf][i % 5 === 4 ? 2 : i % 2],
        0.5 + (Math.cos(a) * d * h) / w,
        0.52 + Math.sin(a) * d,
        0.03 + next() * 0.05
      );
    }
  },
  producto(c, w, h, next, [tile, body, detail, sole]) {
    c.fillStyle = tile;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(0,0,0,.12)';
    c.beginPath();
    c.ellipse(w * 0.5, h * 0.8, w * 0.34, h * 0.05, 0, 0, 7);
    c.fill();
    c.fillStyle = body;
    c.beginPath();
    c.moveTo(w * 0.2, h * 0.72);
    c.bezierCurveTo(w * 0.16, h * 0.4, w * 0.3, h * 0.24, w * 0.44, h * 0.3);
    c.bezierCurveTo(w * 0.52, h * 0.5, w * 0.7, h * 0.48, w * 0.82, h * 0.6);
    c.quadraticCurveTo(w * 0.86, h * 0.72, w * 0.8, h * 0.74);
    c.fill();
    c.strokeStyle = detail;
    c.lineWidth = h * 0.025;
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.moveTo(w * (0.42 + i * 0.05), h * (0.36 + i * 0.035));
      c.lineTo(w * (0.36 + i * 0.05), h * (0.44 + i * 0.03));
      c.stroke();
    }
    c.fillStyle = sole;
    c.beginPath();
    c.roundRect(w * 0.19, h * 0.7, w * 0.63, h * 0.08, h * 0.04);
    c.fill();
    c.globalAlpha = 0.25 + next() * 0.1;
    c.fillStyle = '#fff';
    c.beginPath();
    c.ellipse(w * 0.32, h * 0.45, w * 0.05, h * 0.09, 0.4, 0, 7);
    c.fill();
  },
  ciudad(c, w, h, next, [top, bottom, wall, light]) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    for (let x = -0.02; x < 1; ) {
      const [bw, bh] = [0.06 + next() * 0.09, 0.25 + next() * 0.5];
      c.fillStyle = wall;
      c.globalAlpha = 0.65 + next() * 0.35;
      c.fillRect(w * x, h * (1 - bh), w * bw, h * bh);
      c.globalAlpha = 1;
      c.fillStyle = light;
      for (let y = 1 - bh + 0.03; y < 0.97; y += 0.05)
        for (let k = 0.1; k < 0.9; k += 0.25)
          if (next() > 0.45) c.fillRect(w * (x + bw * k), h * y, w * bw * 0.12, h * 0.02);
      x += bw * (0.8 + next() * 0.4);
    }
  },
};
for (const [index, canvas] of [...document.querySelectorAll('canvas[data-foto]')].entries()) {
  const box = canvas.getBoundingClientRect();
  const w = (canvas.width = Math.round(box.width * devicePixelRatio));
  const h = (canvas.height = Math.round(box.height * devicePixelRatio));
  const c = canvas.getContext('2d');
  const next = random(index + 1);
  SCENES[canvas.dataset.foto](c, w, h, next, canvas.dataset.colores.split(' '));
  // El grano de una cámara: ningún píxel es igual que el de al lado.
  const pixels = c.getImageData(0, 0, w, h);
  const grain = Number(canvas.dataset.grano ?? 7);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const n = (next() - 0.5) * grain;
    for (let k = 0; k < 3; k++) pixels.data[i + k] += n;
  }
  c.putImageData(pixels, 0, 0);
}
