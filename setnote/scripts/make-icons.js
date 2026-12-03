#!/usr/bin/env node
// SetNote 아이콘·스플래시·스토어 그래픽 생성 (SVG → PNG, Playwright Chromium 사용)
// 사용: node scripts/make-icons.js
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const ASSETS = path.join(ROOT, 'assets');
const STORE = path.join(ROOT, 'store');
fs.mkdirSync(STORE, { recursive: true });

const BG = '#141619';
const BG2 = '#1F2329';
const GREEN = '#4ADE80';
const ORANGE = '#FB923C';

/**
 * 모티프: 오르는 본세트 막대 3개(녹색) + 볼륨 선(주황). 1000×1000 좌표계 기준.
 * mono=true 이면 단색(흰색) — 안드로이드 테마 아이콘용
 */
function motif(mono = false) {
  const g = mono ? '#FFFFFF' : GREEN;
  const o = mono ? '#FFFFFF' : ORANGE;
  const bars = [
    { x: 250, h: 260 },
    { x: 435, h: 400 },
    { x: 620, h: 540 },
  ];
  const base = 790;
  const w = 130;
  const rects = bars
    .map((b) => `<rect x="${b.x}" y="${base - b.h}" width="${w}" height="${b.h}" rx="34" fill="${g}"/>`)
    .join('');
  // 볼륨 선: 각 막대 위쪽을 따라 오른다
  const pts = bars.map((b) => [b.x + w / 2, base - b.h - 95]);
  const line = `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${o}" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>`;
  const dots = pts
    .map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="44" fill="${mono ? 'none' : BG}" stroke="${o}" stroke-width="32"/>`)
    .join('');
  return `${rects}${line}${dots}`;
}

function bgRect(size) {
  return `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${BG2}"/><stop offset="1" stop-color="${BG}"/></linearGradient></defs>
    <rect width="${size}" height="${size}" fill="url(#bg)"/>`;
}

/** scale: 모티프 크기 비율(1 = 1000 좌표계를 캔버스 전체에) */
function svg(size, { background = true, mono = false, scale = 1 } = {}) {
  const s = (size / 1000) * scale;
  const off = (size - 1000 * s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    ${background ? bgRect(size) : ''}
    <g transform="translate(${off},${off}) scale(${s})">${motif(mono)}</g></svg>`;
}

function featureGraphic() {
  // 1024×500 Play 스토어 그래픽
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${BG2}"/><stop offset="1" stop-color="${BG}"/></linearGradient></defs>
    <rect width="1024" height="500" fill="url(#bg)"/>
    <g transform="translate(60,40) scale(0.42)">${motif(false)}</g>
    <text x="500" y="225" fill="#F3F4F6" font-family="'Noto Sans CJK KR','Noto Sans KR','Apple SD Gothic Neo',sans-serif" font-size="92" font-weight="800">SetNote</text>
    <text x="504" y="300" fill="#B0B5BD" font-family="'Noto Sans CJK KR','Noto Sans KR','Apple SD Gothic Neo',sans-serif" font-size="38" font-weight="600">세트는 빠르게, 볼륨은 한눈에</text>
    <rect x="504" y="340" width="70" height="10" rx="5" fill="${GREEN}"/>
    <rect x="584" y="340" width="40" height="10" rx="5" fill="${ORANGE}"/>
  </svg>`;
}

const OUTPUTS = [
  // [파일, 크기, 옵션, 투명 배경 여부]
  [path.join(ASSETS, 'icon.png'), 1024, { background: true, scale: 0.92 }, false],
  // 안드로이드 적응형 아이콘: 안전 영역(지름 약 66%) 안에 들어가도록 축소
  [path.join(ASSETS, 'android-icon-foreground.png'), 1024, { background: false, scale: 0.6 }, true],
  [path.join(ASSETS, 'android-icon-monochrome.png'), 1024, { background: false, mono: true, scale: 0.6 }, true],
  [path.join(ASSETS, 'splash-icon.png'), 1024, { background: false, scale: 1 }, true],
  [path.join(ASSETS, 'favicon.png'), 48, { background: true, scale: 1.05 }, false],
  [path.join(STORE, 'play-icon-512.png'), 512, { background: true, scale: 0.92 }, false],
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  async function render(file, markup, w, h, transparent) {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(
      `<html><body style="margin:0;background:transparent">${markup}</body></html>`,
    );
    await page.screenshot({ path: file, omitBackground: transparent, clip: { x: 0, y: 0, width: w, height: h } });
    console.log('wrote', path.relative(ROOT, file), `${w}x${h}`);
  }
  for (const [file, size, opts, transparent] of OUTPUTS) {
    await render(file, svg(size, opts), size, size, transparent);
  }
  // 적응형 아이콘 배경: 단색 그라데이션
  await render(
    path.join(ASSETS, 'android-icon-background.png'),
    `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">${bgRect(1024)}</svg>`,
    1024,
    1024,
    false,
  );
  await render(path.join(STORE, 'feature-graphic-1024x500.png'), featureGraphic(), 1024, 500, false);
  // 확인용 미리보기: 원형·둥근 사각 마스크로 잘랐을 때
  const fg = fs.readFileSync(path.join(ASSETS, 'android-icon-foreground.png')).toString('base64');
  const bgp = fs.readFileSync(path.join(ASSETS, 'android-icon-background.png')).toString('base64');
  const mono = fs.readFileSync(path.join(ASSETS, 'android-icon-monochrome.png')).toString('base64');
  const icon = fs.readFileSync(path.join(ASSETS, 'icon.png')).toString('base64');
  const tile = (mask, extra = '') =>
    `<div style="width:192px;height:192px;${mask};overflow:hidden;position:relative;${extra}">
       <img src="data:image/png;base64,${bgp}" style="position:absolute;inset:0;width:100%;height:100%">
       <img src="data:image/png;base64,${fg}" style="position:absolute;inset:0;width:100%;height:100%"></div>`;
  const preview = `<div style="display:flex;gap:28px;padding:28px;background:#E9ECEF;align-items:center;font-family:sans-serif">
    ${tile('border-radius:50%')}${tile('border-radius:36px')}${tile('border-radius:50% 50% 50% 12px')}
    <div style="width:192px;height:192px;border-radius:50%;background:#3B4A3F;overflow:hidden;position:relative">
      <img src="data:image/png;base64,${mono}" style="position:absolute;inset:0;width:100%;height:100%;filter:brightness(0) saturate(100%) invert(88%) sepia(20%) saturate(400%) hue-rotate(60deg)"></div>
    <img src="data:image/png;base64,${icon}" style="width:192px;height:192px;border-radius:42px">
    <img src="data:image/png;base64,${icon}" style="width:48px;height:48px;border-radius:11px">
  </div>`;
  await render(path.join(STORE, 'icon-preview.png'), preview, 1340, 248, false);
  await browser.close();
})();
