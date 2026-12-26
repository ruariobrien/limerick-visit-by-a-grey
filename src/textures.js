import * as THREE from 'three';

function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeCanvas(size) {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    return canvas;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(size, size);
  throw new Error('Canvas textures need a browser canvas or OffscreenCanvas.');
}

function rgba(colour, alpha = 1) {
  return `rgba(${colour[0]},${colour[1]},${colour[2]},${alpha})`;
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function grey(value) {
  const byte = clampByte(value);
  return `rgb(${byte},${byte},${byte})`;
}

function noiseBase(context, size, colour, amount, random) {
  const image = context.createImageData(size, size);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const grain = (random() - 0.5) * amount;
    data[i] = clampByte(colour[0] + grain);
    data[i + 1] = clampByte(colour[1] + grain);
    data[i + 2] = clampByte(colour[2] + grain);
    data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
}

function polygon(context, points, fill, stroke = null, lineWidth = 1) {
  context.beginPath();
  context.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) context.lineTo(points[i][0], points[i][1]);
  context.closePath();
  if (fill) {
    context.fillStyle = fill;
    context.fill();
  }
  if (stroke) {
    context.strokeStyle = stroke;
    context.lineWidth = lineWidth;
    context.stroke();
  }
}

function wrappedRect(context, size, x, y, width, height) {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      const left = x + dx;
      const top = y + dy;
      if (left + width <= 0 || left >= size || top + height <= 0 || top >= size) continue;
      context.fillRect(left, top, width, height);
    }
  }
}

function wrappedPolygon(context, size, points, fill, stroke = null, lineWidth = 1) {
  const margin = stroke === null ? 0 : lineWidth;
  const minX = Math.min(...points.map(point => point[0])) - margin;
  const maxX = Math.max(...points.map(point => point[0])) + margin;
  const minY = Math.min(...points.map(point => point[1])) - margin;
  const maxY = Math.max(...points.map(point => point[1])) + margin;
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      if (maxX + dx <= 0 || minX + dx >= size || maxY + dy <= 0 || minY + dy >= size) continue;
      polygon(context, points.map(point => [point[0] + dx, point[1] + dy]), fill, stroke, lineWidth);
    }
  }
}

function wrappedPath(context, size, points, stroke, lineWidth = 1) {
  const minX = Math.min(...points.map(point => point[0])) - lineWidth;
  const maxX = Math.max(...points.map(point => point[0])) + lineWidth;
  const minY = Math.min(...points.map(point => point[1])) - lineWidth;
  const maxY = Math.max(...points.map(point => point[1])) + lineWidth;
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      if (maxX + dx <= 0 || minX + dx >= size || maxY + dy <= 0 || minY + dy >= size) continue;
      context.beginPath();
      context.moveTo(points[0][0] + dx, points[0][1] + dy);
      for (let i = 1; i < points.length; i++) {
        context.lineTo(points[i][0] + dx, points[i][1] + dy);
      }
      context.strokeStyle = stroke;
      context.lineWidth = lineWidth;
      context.stroke();
    }
  }
}

function wrappedRadial(context, size, x, y, rx, ry, inner, outer) {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      const centreX = x + dx;
      const centreY = y + dy;
      if (centreX + rx <= 0 || centreX - rx >= size || centreY + ry <= 0 || centreY - ry >= size) continue;
      context.save();
      context.translate(centreX, centreY);
      context.scale(1, ry / rx);
      const gradient = context.createRadialGradient(0, 0, 0, 0, 0, rx);
      gradient.addColorStop(0, inner);
      gradient.addColorStop(1, outer);
      context.fillStyle = gradient;
      context.fillRect(-rx, -rx, rx * 2, rx * 2);
      context.restore();
    }
  }
}

function textureSet(size, painter, seed = 0x51f15eed) {
  const colourCanvas = makeCanvas(size);
  const bumpCanvas = makeCanvas(size);
  const roughnessCanvas = makeCanvas(size);
  const colour = colourCanvas.getContext('2d');
  const bump = bumpCanvas.getContext('2d');
  const roughness = roughnessCanvas.getContext('2d');
  painter({ colour, bump, roughness, size, random: randomGenerator(seed) });

  const map = new THREE.CanvasTexture(colourCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughnessCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  bumpMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  for (const texture of [map, bumpMap, roughnessMap]) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }
  return { map, bumpMap, roughnessMap };
}

function drawDirt(context, size, random, strength = 0.08) {
  for (let i = 0; i < 34; i++) {
    const x = random() * size;
    const y = random() * size;
    const radius = size * (0.015 + random() * 0.09);
    const alpha = strength * random();
    wrappedRadial(context, size, x, y, radius, radius,
      `rgba(40,40,40,${alpha})`, 'rgba(40,40,40,0)');
  }
}

function drawWindow(contexts, x, y, width, height, style, random) {
  const { colour, bump, roughness } = contexts;
  const left = x - width / 2;
  const top = y - height / 2;
  const frame = style === 'modern' ? 7 : style === 'render' ? 6 : 8;
  const frameColour = style === 'modern' ? '#626b70' : style === 'render' ? '#e8e5dc' : '#f1eee2';

  if (style === 'brick' || style === 'limestone') {
    const sillColour = style === 'brick' ? '#c5bda9' : '#c8c8bd';
    colour.fillStyle = sillColour;
    colour.fillRect(left - 9, top + height + 3, width + 18, 11);
    bump.fillStyle = '#d0d0d0';
    bump.fillRect(left - 9, top + height + 3, width + 18, 11);
    roughness.fillStyle = '#dedede';
    roughness.fillRect(left - 9, top + height + 3, width + 18, 11);
  }
  if (style === 'brick') {
    colour.fillStyle = '#b96c50';
    colour.fillRect(left - 7, top - 13, width + 14, 12);
    colour.strokeStyle = 'rgba(238,190,150,0.45)';
    colour.lineWidth = 2;
    for (let bx = left - 7; bx < left + width + 7; bx += 24) {
      colour.beginPath();
      colour.moveTo(bx, top - 13);
      colour.lineTo(bx, top - 1);
      colour.stroke();
    }
    bump.fillStyle = '#b0b0b0';
    bump.fillRect(left - 7, top - 13, width + 14, 12);
    roughness.fillStyle = '#d8d8d8';
    roughness.fillRect(left - 7, top - 13, width + 14, 12);
  }

  colour.fillStyle = '#202a31';
  colour.fillRect(left - frame, top - frame, width + frame * 2, height + frame * 2);
  const glass = colour.createLinearGradient(0, top, 0, top + height);
  glass.addColorStop(0, style === 'modern' ? '#9db5c1' : '#8da7b5');
  glass.addColorStop(0.42, '#526b79');
  glass.addColorStop(1, '#23333e');
  colour.fillStyle = glass;
  colour.fillRect(left, top, width, height);

  if (style !== 'modern' && random() < 0.28) {
    const curtain = random() < 0.5 ? 'rgba(222,211,188,0.72)' : 'rgba(191,157,151,0.62)';
    colour.fillStyle = curtain;
    const curtainWidth = width * (0.16 + random() * 0.12);
    colour.fillRect(left, top, curtainWidth, height);
    colour.fillRect(left + width - curtainWidth, top, curtainWidth, height);
    colour.strokeStyle = 'rgba(245,238,218,0.35)';
    colour.lineWidth = 2;
    for (let cx = left + 5; cx < left + curtainWidth; cx += 9) {
      colour.beginPath();
      colour.moveTo(cx, top);
      colour.lineTo(cx, top + height);
      colour.stroke();
    }
  }

  colour.strokeStyle = frameColour;
  colour.lineWidth = frame;
  colour.strokeRect(left, top, width, height);
  colour.lineWidth = Math.max(2, frame * 0.42);
  colour.beginPath();
  colour.moveTo(x, top);
  colour.lineTo(x, top + height);
  colour.moveTo(left, y);
  colour.lineTo(left + width, y);
  if (style === 'brick') {
    colour.moveTo(left + width / 4, top);
    colour.lineTo(left + width / 4, top + height);
    colour.moveTo(left + width * 3 / 4, top);
    colour.lineTo(left + width * 3 / 4, top + height);
    colour.moveTo(left, top + height / 4);
    colour.lineTo(left + width, top + height / 4);
    colour.moveTo(left, top + height * 3 / 4);
    colour.lineTo(left + width, top + height * 3 / 4);
  }
  colour.stroke();

  bump.fillStyle = '#686868';
  bump.fillRect(left, top, width, height);
  bump.strokeStyle = '#d8d8d8';
  bump.lineWidth = frame;
  bump.strokeRect(left, top, width, height);
  bump.lineWidth = Math.max(2, frame * 0.42);
  bump.beginPath();
  bump.moveTo(x, top);
  bump.lineTo(x, top + height);
  bump.moveTo(left, y);
  bump.lineTo(left + width, y);
  bump.stroke();

  const glassRoughness = roughness.createLinearGradient(0, top, 0, top + height);
  glassRoughness.addColorStop(0, '#303030');
  glassRoughness.addColorStop(1, '#181818');
  roughness.fillStyle = glassRoughness;
  roughness.fillRect(left, top, width, height);
  roughness.strokeStyle = '#a0a0a0';
  roughness.lineWidth = frame;
  roughness.strokeRect(left, top, width, height);
  roughness.lineWidth = Math.max(2, frame * 0.42);
  roughness.beginPath();
  roughness.moveTo(x, top);
  roughness.lineTo(x, top + height);
  roughness.moveTo(left, y);
  roughness.lineTo(left + width, y);
  roughness.stroke();
}

function paintFacade(style) {
  const settings = {
    brick: { base: [157, 78, 55], rough: 214, seed: 0x1234abcd },
    limestone: { base: [157, 158, 151], rough: 222, seed: 0x2234abcd },
    render: { base: [239, 236, 225], rough: 188, seed: 0x3234abcd },
    modern: { base: [151, 157, 159], rough: 174, seed: 0x4234abcd }
  }[style] || { base: [157, 78, 55], rough: 214, seed: 0x1234abcd };
  const actualStyle = ['brick', 'limestone', 'render', 'modern'].includes(style) ? style : 'brick';

  return textureSet(1024, ({ colour, bump, roughness, size, random }) => {
    noiseBase(colour, size, settings.base, actualStyle === 'render' ? 9 : 18, random);
    noiseBase(bump, size, [128, 128, 128], 18, random);
    noiseBase(roughness, size, [settings.rough, settings.rough, settings.rough], 16, random);

    if (actualStyle === 'brick') {
      colour.fillStyle = '#b8a892';
      colour.fillRect(0, 0, size, size);
      bump.fillStyle = '#707070';
      bump.fillRect(0, 0, size, size);
      roughness.fillStyle = '#ededed';
      roughness.fillRect(0, 0, size, size);
      // At 80 px/m these are 0.4 x 0.1 m bricks. Both dimensions
      // divide the canvas, and there is an even number of offset rows.
      const brickWidth = 32;
      const brickHeight = 8;
      const rows = size / brickHeight;
      const columns = size / brickWidth;
      for (let row = 0; row < rows; row++) {
        const y = row * brickHeight;
        const offset = row % 2 ? brickWidth / 2 : 0;
        for (let column = 0; column < columns; column++) {
          const x = offset + column * brickWidth;
          const variation = (random() - 0.5) * 30;
          const brick = [clampByte(166 + variation), clampByte(78 + variation * 0.45), clampByte(53 + variation * 0.25)];
          const bumpValue = grey(145 + random() * 35);
          const roughnessValue = grey(202 + random() * 30);
          colour.fillStyle = rgba(brick);
          wrappedRect(colour, size, x + 1, y + 1, brickWidth - 2, brickHeight - 2);
          bump.fillStyle = bumpValue;
          wrappedRect(bump, size, x + 1, y + 1, brickWidth - 2, brickHeight - 2);
          roughness.fillStyle = roughnessValue;
          wrappedRect(roughness, size, x + 1, y + 1, brickWidth - 2, brickHeight - 2);
        }
      }
    } else if (actualStyle === 'limestone') {
      colour.fillStyle = '#858780';
      colour.fillRect(0, 0, size, size);
      bump.fillStyle = '#686868';
      bump.fillRect(0, 0, size, size);
      roughness.fillStyle = '#eeeeee';
      roughness.fillRect(0, 0, size, size);
      // 0.4 x 0.2 m blocks, with narrow joints and stronger variation.
      const blockWidth = 32;
      const blockHeight = 16;
      const rows = size / blockHeight;
      const columns = size / blockWidth;
      for (let row = 0; row < rows; row++) {
        const y = row * blockHeight;
        const offset = row % 2 ? blockWidth / 2 : 0;
        for (let column = 0; column < columns; column++) {
          const x = offset + column * blockWidth;
          const variation = (random() - 0.5) * 48;
          const stone = [clampByte(157 + variation), clampByte(158 + variation), clampByte(151 + variation)];
          const bumpValue = grey(155 + random() * 40);
          colour.fillStyle = rgba(stone);
          wrappedRect(colour, size, x + 1, y + 1, blockWidth - 2, blockHeight - 2);
          bump.fillStyle = bumpValue;
          wrappedRect(bump, size, x + 1, y + 1, blockWidth - 2, blockHeight - 2);
        }
      }
    } else if (actualStyle === 'modern') {
      colour.strokeStyle = 'rgba(70,70,70,0.35)';
      colour.lineWidth = 3;
      bump.strokeStyle = '#909090';
      bump.lineWidth = 3;
      for (let p = 0; p <= size; p += 128) {
        colour.beginPath();
        colour.moveTo(p, 0);
        colour.lineTo(p, size);
        colour.moveTo(0, p);
        colour.lineTo(size, p);
        colour.stroke();
        bump.beginPath();
        bump.moveTo(p, 0);
        bump.lineTo(p, size);
        bump.moveTo(0, p);
        bump.lineTo(size, p);
        bump.stroke();
      }
    } else {
      colour.save();
      colour.globalAlpha = 0.12;
      colour.strokeStyle = '#b9b5a8';
      colour.lineWidth = 2;
      for (let i = 0; i < 90; i++) {
        const y = random() * size;
        // Keep the curve periodic in both directions, including at its ends.
        for (const offset of [-size, 0, size]) {
          colour.beginPath();
          colour.moveTo(0, y + offset);
          colour.bezierCurveTo(size * 0.3, y + 8 + offset, size * 0.7, y - 8 + offset, size, y + offset);
          colour.stroke();
        }
      }
      colour.restore();
    }

    const bay = size / 4;
    const storey = size / 4;
    for (let row = 0; row < 4; row++) {
      for (let column = 0; column < 4; column++) {
        const x = column * bay + bay / 2;
        const y = size - (row + 1) * storey + storey / 2;
        let width = bay * 0.42;
        let height = storey * 0.64;
        if (actualStyle === 'limestone') {
          width = bay * 0.30;
          height = storey * 0.48;
        } else if (actualStyle === 'render') {
          width = bay * 0.38;
          height = storey * 0.56;
        } else if (actualStyle === 'modern') {
          width = bay * 0.68;
          height = storey * 0.72;
        }
        drawWindow({ colour, bump, roughness }, x, y, width, height, actualStyle, random);
      }
    }
    drawDirt(colour, size, random, actualStyle === 'render' ? 0.045 : 0.075);
  }, settings.seed);
}

export function facadeTexture(style) {
  return paintFacade(style);
}

export function roofTexture() {
  return textureSet(512, ({ colour, bump, roughness, size, random }) => {
    noiseBase(colour, size, [60, 70, 78], 22, random);
    noiseBase(bump, size, [128, 128, 128], 22, random);
    noiseBase(roughness, size, [180, 180, 180], 20, random);
    const tileWidth = 32;
    const tileHeight = 32;
    const rows = size / tileHeight;
    const columns = size / tileWidth;
    for (let row = 0; row < rows; row++) {
      const y = row * tileHeight;
      const offset = row % 2 ? tileWidth / 2 : 0;
      for (let column = 0; column < columns; column++) {
        const x = offset + column * tileWidth;
        const variation = (random() - 0.5) * 30;
        const slate = [clampByte(60 + variation), clampByte(70 + variation), clampByte(78 + variation)];
        const bumpValue = grey(145 + random() * 40);
        const roughnessValue = grey(150 + random() * 50);
        const points = [[x + 1, y + 1], [x + tileWidth - 2, y + 1], [x + tileWidth - 4, y + tileHeight - 2], [x + 2, y + tileHeight - 2]];
        wrappedPolygon(colour, size, points, rgba(slate), 'rgba(25,32,37,0.65)', 2);
        wrappedPolygon(bump, size, points, bumpValue, '#606060', 2);
        wrappedPolygon(roughness, size, points, roughnessValue);
      }
    }
    drawDirt(colour, size, random, 0.11);
  }, 0x61f00d);
}

export function asphaltTexture() {
  return textureSet(512, ({ colour, bump, roughness, size, random }) => {
    noiseBase(colour, size, [48, 51, 52], 30, random);
    noiseBase(bump, size, [128, 128, 128], 70, random);
    noiseBase(roughness, size, [185, 185, 185], 20, random);
    for (let i = 0; i < 1800; i++) {
      const x = random() * size;
      const y = random() * size;
      const value = clampByte(50 + random() * 80);
      const width = 1 + random() * 2;
      const height = 1 + random() * 2;
      colour.fillStyle = `rgba(${value},${value},${value},0.35)`;
      wrappedRect(colour, size, x, y, width, height);
    }
    for (let i = 0; i < 5; i++) {
      const x = random() * size;
      const y = random() * size;
      const rx = 25 + random() * 85;
      const ry = 10 + random() * 40;
      wrappedRadial(colour, size, x, y, rx, ry,
        'rgba(28,37,43,0.42)', 'rgba(28,37,43,0)');
      wrappedRadial(roughness, size, x, y, rx, ry,
        'rgba(70,70,70,0.75)', 'rgba(70,70,70,0)');
    }
    for (let i = 0; i < 9; i++) {
      let x = random() * size;
      let y = random() * size;
      const points = [[x, y]];
      for (let j = 0; j < 5; j++) {
        x += (random() - 0.5) * 35;
        y += 10 + random() * 25;
        points.push([x, y]);
      }
      wrappedPath(colour, size, points, 'rgba(20,23,24,0.45)', 1.5);
    }
  }, 0xa5fa17);
}

export function pavingTexture() {
  return textureSet(512, ({ colour, bump, roughness, size, random }) => {
    noiseBase(colour, size, [125, 126, 121], 20, random);
    noiseBase(bump, size, [128, 128, 128], 20, random);
    noiseBase(roughness, size, [205, 205, 205], 15, random);
    colour.fillStyle = '#777a75';
    colour.fillRect(0, 0, size, size);
    bump.fillStyle = '#666666';
    bump.fillRect(0, 0, size, size);
    const tileWidth = 64;
    const tileHeight = 32;
    const rows = size / tileHeight;
    const columns = size / tileWidth;
    for (let row = 0; row < rows; row++) {
      const y = row * tileHeight;
      const offset = row % 2 ? tileWidth / 2 : 0;
      for (let column = 0; column < columns; column++) {
        const x = offset + column * tileWidth;
        const variation = (random() - 0.5) * 30;
        const stone = [clampByte(137 + variation), clampByte(138 + variation), clampByte(132 + variation)];
        const bumpValue = grey(155 + random() * 40);
        colour.fillStyle = rgba(stone);
        wrappedRect(colour, size, x + 2, y + 2, tileWidth - 4, tileHeight - 4);
        bump.fillStyle = bumpValue;
        wrappedRect(bump, size, x + 2, y + 2, tileWidth - 4, tileHeight - 4);
      }
    }
    drawDirt(colour, size, random, 0.08);
  }, 0x9a71a6);
}

export function grassTexture() {
  return textureSet(512, ({ colour, bump, roughness, size, random }) => {
    noiseBase(colour, size, [70, 105, 55], 30, random);
    noiseBase(bump, size, [128, 128, 128], 50, random);
    noiseBase(roughness, size, [225, 225, 225], 15, random);
    for (let i = 0; i < 2400; i++) {
      const x = random() * size;
      const y = random() * size;
      const length = 2 + random() * 7;
      const green = clampByte(75 + random() * 60);
      const endX = x + (random() - 0.5) * 3;
      const endY = y - length;
      const colourValue = `rgba(${clampByte(green * 0.65)},${green},${clampByte(green * 0.45)},0.55)`;
      const bumpValue = random() < 0.5 ? '#b0b0b0' : '#808080';
      wrappedPath(colour, size, [[x, y], [endX, endY]], colourValue, 1);
      wrappedPath(bump, size, [[x, y], [x, endY]], bumpValue, 1);
    }
    for (let i = 0; i < 16; i++) {
      const x = random() * size;
      const y = random() * size;
      const radius = 15 + random() * 50;
      wrappedRadial(colour, size, x, y, radius, radius,
        'rgba(107,91,50,0.16)', 'rgba(107,91,50,0)');
    }
  }, 0x6a55);
}

export function stoneTexture() {
  return textureSet(512, ({ colour, bump, roughness, size, random }) => {
    noiseBase(colour, size, [124, 122, 114], 14, random);
    noiseBase(bump, size, [70, 70, 70], 30, random);
    noiseBase(roughness, size, [220, 220, 220], 15, random);
    const rowHeight = 32;
    const rows = size / rowHeight;
    for (let row = 0; row < rows; row++) {
      const y = row * rowHeight;
      const widths = [];
      let total = 0;
      while (total < size) {
        const width = 40 + random() * 60;
        widths.push(width);
        total += width;
      }
      // Scale the random widths to one exact canvas period. The final
      // endpoint is assigned explicitly to avoid a fractional-pixel gap.
      const scale = size / total;
      const offset = row % 2 ? -rowHeight / 2 : 0;
      let x = offset;
      for (let i = 0; i < widths.length; i++) {
        const nextX = i === widths.length - 1 ? offset + size : x + widths[i] * scale;
        const width = nextX - x;
        const jitter = () => (random() - 0.5) * 7;
        const points = [
          [x + 3 + jitter(), y + 4 + jitter()],
          [x + width - 4 + jitter(), y + 3 + jitter()],
          [x + width - 2 + jitter(), y + rowHeight - 5 + jitter()],
          [x + 4 + jitter(), y + rowHeight - 3 + jitter()]
        ];
        const variation = (random() - 0.5) * 24;
        const stone = [clampByte(155 + variation), clampByte(153 + variation), clampByte(143 + variation)];
        const bumpValue = grey(145 + random() * 50);
        const roughnessValue = grey(195 + random() * 40);
        wrappedPolygon(colour, size, points, rgba(stone), 'rgba(92,90,84,0.55)', 2);
        wrappedPolygon(bump, size, points, bumpValue, '#505050', 3);
        wrappedPolygon(roughness, size, points, roughnessValue, '#e0e0e0', 2);
        x = nextX;
      }
    }
    drawDirt(colour, size, random, 0.16);
  }, 0x570e);
}
