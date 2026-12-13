/**
 * Pure zero-dependency ISO/IEC 18004 QR Code encoder (Versions 1–6, Error Correction L, Byte mode).
 * Generates scannable deterministic vector SVG modules and SVG path data up to 134 UTF-8 bytes.
 */

interface QrVersionSpec {
  version: number;
  size: number;
  maxBytes: number;
  blocks: number;
  dataPerBlock: number;
  ecPerBlock: number;
  alignCenters: readonly number[];
}

const QR_VERSIONS_L: readonly QrVersionSpec[] = [
  { version: 1, size: 21, maxBytes: 17, blocks: 1, dataPerBlock: 19, ecPerBlock: 7, alignCenters: [] },
  { version: 2, size: 25, maxBytes: 32, blocks: 1, dataPerBlock: 34, ecPerBlock: 10, alignCenters: [6, 18] },
  { version: 3, size: 29, maxBytes: 53, blocks: 1, dataPerBlock: 55, ecPerBlock: 15, alignCenters: [6, 22] },
  { version: 4, size: 33, maxBytes: 78, blocks: 1, dataPerBlock: 80, ecPerBlock: 20, alignCenters: [6, 26] },
  { version: 5, size: 37, maxBytes: 106, blocks: 1, dataPerBlock: 108, ecPerBlock: 26, alignCenters: [6, 30] },
  { version: 6, size: 41, maxBytes: 134, blocks: 2, dataPerBlock: 68, ecPerBlock: 18, alignCenters: [6, 34] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function buildRsGenerator(ecCount: number): number[] {
  let poly = [1];
  for (let i = 0; i < ecCount; i += 1) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly.slice(1);
}

function computeRsEcc(data: number[], ecCount: number): number[] {
  const gen = buildRsGenerator(ecCount);
  const res = new Array<number>(ecCount).fill(0);
  for (const byte of data) {
    const lead = byte ^ res[0];
    res.shift();
    res.push(0);
    if (lead !== 0) {
      for (let i = 0; i < ecCount; i += 1) {
        res[i] ^= gfMul(gen[i], lead);
      }
    }
  }
  return res;
}

function getFormatBitsLevelL(mask: number): number {
  // Error correction level L = 01, plus 3-bit mask index
  const data = (0b01 << 3) | (mask & 0b111);
  let rem = data << 10;
  for (let bit = 14; bit >= 10; bit -= 1) {
    if ((rem >> bit) & 1) {
      rem ^= 0x537 << (bit - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function encodeByteModePayload(bytes: Uint8Array, totalDataCodewords: number): number[] {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  // Mode indicator 0100 (Byte), 8-bit character count for versions 1-9
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) {
    pushBits(b, 8);
  }

  const maxBits = totalDataCodewords * 8;
  const terminatorLen = Math.min(4, maxBits - bits.length);
  pushBits(0, terminatorLen);

  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j += 1) {
      val = (val << 1) | bits[i + j];
    }
    codewords.push(val);
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < totalDataCodewords) {
    codewords.push(padBytes[padIdx % 2]);
    padIdx += 1;
  }

  return codewords;
}

function placeFinder(
  modules: boolean[][],
  isFunction: boolean[][],
  row: number,
  col: number,
): void {
  const size = modules.length;
  for (let dy = -1; dy <= 7; dy += 1) {
    for (let dx = -1; dx <= 7; dx += 1) {
      const y = row + dy;
      const x = col + dx;
      if (y < 0 || y >= size || x < 0 || x >= size) continue;
      const isBorder = dy === -1 || dy === 7 || dx === -1 || dx === 7;
      const isOuterRing = dy === 0 || dy === 6 || dx === 0 || dx === 6;
      const isCenter = dy >= 2 && dy <= 4 && dx >= 2 && dx <= 4;
      modules[y][x] = !isBorder && (isOuterRing || isCenter);
      isFunction[y][x] = true;
    }
  }
}

function placeAlignment(
  modules: boolean[][],
  isFunction: boolean[][],
  centerRow: number,
  centerCol: number,
): void {
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const y = centerRow + dy;
      const x = centerCol + dx;
      if (isFunction[y][x]) return;
    }
  }
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const y = centerRow + dy;
      const x = centerCol + dx;
      const dist = Math.max(Math.abs(dy), Math.abs(dx));
      modules[y][x] = dist === 2 || dist === 0;
      isFunction[y][x] = true;
    }
  }
}

function placeFunctionPatterns(spec: QrVersionSpec): {
  modules: boolean[][];
  isFunction: boolean[][];
} {
  const size = spec.size;
  const modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const isFunction = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

  // Finder patterns & separators
  placeFinder(modules, isFunction, 0, 0);
  placeFinder(modules, isFunction, 0, size - 7);
  placeFinder(modules, isFunction, size - 7, 0);

  // Alignment patterns
  for (const r of spec.alignCenters) {
    for (const c of spec.alignCenters) {
      placeAlignment(modules, isFunction, r, c);
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    const bit = i % 2 === 0;
    if (!isFunction[6][i]) {
      modules[6][i] = bit;
      isFunction[6][i] = true;
    }
    if (!isFunction[i][6]) {
      modules[i][6] = bit;
      isFunction[i][6] = true;
    }
  }

  // Dark module
  modules[size - 8][8] = true;
  isFunction[size - 8][8] = true;

  // Reserve format info cells
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      isFunction[8][i] = true;
      isFunction[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    isFunction[8][size - 1 - i] = true;
  }
  for (let i = 0; i < 7; i += 1) {
    isFunction[size - 1 - i][8] = true;
  }

  return { modules, isFunction };
}

function writeFormatInfo(modules: boolean[][], mask: number): void {
  const size = modules.length;
  const format = getFormatBitsLevelL(mask);

  for (let i = 0; i < 15; i += 1) {
    const bit = ((format >> i) & 1) === 1;
    // Vertical copy
    if (i < 6) modules[i][8] = bit;
    else if (i < 8) modules[i + 1][8] = bit;
    else modules[size - 15 + i][8] = bit;

    // Horizontal copy
    if (i < 8) modules[8][size - 1 - i] = bit;
    else if (i < 9) modules[8][15 - i] = bit;
    else modules[8][15 - i - 1] = bit;
  }
}

function maskCondition(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7:
    default:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
  }
}

function computePenalty(grid: boolean[][]): number {
  const size = grid.length;
  let penalty = 0;

  // Rule 1: adjacent modules in row/col with same color
  for (let y = 0; y < size; y += 1) {
    let runColor = grid[y][0];
    let runLen = 1;
    for (let x = 1; x < size; x += 1) {
      if (grid[y][x] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = grid[y][x];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let x = 0; x < size; x += 1) {
    let runColor = grid[0][x];
    let runLen = 1;
    for (let y = 1; y < size; y += 1) {
      if (grid[y][x] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = grid[y][x];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks
  for (let y = 0; y < size - 1; y += 1) {
    for (let x = 0; x < size - 1; x += 1) {
      const c = grid[y][x];
      if (grid[y][x + 1] === c && grid[y + 1][x] === c && grid[y + 1][x + 1] === c) {
        penalty += 3;
      }
    }
  }

  // Rule 4: dark/light balance
  let darkCount = 0;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (grid[y][x]) darkCount += 1;
    }
  }
  const pct = (darkCount * 100) / (size * size);
  const k = Math.floor(Math.abs(pct - 50) / 5);
  penalty += k * 10;

  return penalty;
}

export interface QrSvgData {
  size: number;
  quietZone: number;
  viewBoxSize: number;
  modules: boolean[][];
  pathData: string;
}

export function generateQrMatrix(value: string): boolean[][] {
  const bytes = new TextEncoder().encode(value.trim() || 'https://standcore.school/register');
  const clipped = bytes.length > 134 ? bytes.slice(0, 134) : bytes;

  const spec =
    QR_VERSIONS_L.find((v) => clipped.length <= v.maxBytes) ??
    QR_VERSIONS_L[QR_VERSIONS_L.length - 1];

  const totalData = spec.blocks * spec.dataPerBlock;
  const rawData = encodeByteModePayload(clipped, totalData);

  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  for (let b = 0; b < spec.blocks; b += 1) {
    const start = b * spec.dataPerBlock;
    const blockData = rawData.slice(start, start + spec.dataPerBlock);
    dataBlocks.push(blockData);
    ecBlocks.push(computeRsEcc(blockData, spec.ecPerBlock));
  }

  const stream: number[] = [];
  for (let i = 0; i < spec.dataPerBlock; i += 1) {
    for (const block of dataBlocks) stream.push(block[i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const block of ecBlocks) stream.push(block[i]);
  }

  const bitStream: number[] = [];
  for (const byte of stream) {
    for (let bit = 7; bit >= 0; bit -= 1) {
      bitStream.push((byte >> bit) & 1);
    }
  }

  const { modules: baseModules, isFunction } = placeFunctionPatterns(spec);

  // Place data bits in standard zig-zag column pairs (skipping col 6)
  const size = spec.size;
  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;
        if (!isFunction[row][col] && bitIdx < bitStream.length) {
          baseModules[row][col] = bitStream[bitIdx] === 1;
          bitIdx += 1;
        }
      }
    }
  }

  let bestGrid = baseModules;
  let bestPenalty = Number.POSITIVE_INFINITY;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = baseModules.map((row, y) =>
      row.map((val, x) => (isFunction[y][x] ? val : val !== maskCondition(mask, y, x))),
    );
    writeFormatInfo(candidate, mask);
    const penalty = computePenalty(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestGrid = candidate;
    }
  }

  return bestGrid;
}

export function buildQrSvgData(value: string, quietZone = 2): QrSvgData {
  const modules = generateQrMatrix(value);
  const size = modules.length;
  const viewBoxSize = size + quietZone * 2;
  const segments: string[] = [];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (modules[y][x]) {
        segments.push(`M${x + quietZone},${y + quietZone}h1v1h-1z`);
      }
    }
  }

  return {
    size,
    quietZone,
    viewBoxSize,
    modules,
    pathData: segments.join(''),
  };
}
