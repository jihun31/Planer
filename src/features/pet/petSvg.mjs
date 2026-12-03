import { petTypeById } from './petModel.mjs';

function poly(points, fill, extra = '') { return `<polygon points="${points}" fill="${fill}"${extra}/>`; }
function path(d, fill, extra = '') { return `<path d="${d}" fill="${fill}"${extra}/>`; }
function circle(x, y, r, fill, extra = '') { return `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"${extra}/>`; }
function ellipse(x, y, rx, ry, fill, extra = '') { return `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${extra}/>`; }
function line(d, color, width, extra = '') {
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
}
function sparkle(x, y, s, fill, delay = 0) {
  const d = `M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z`;
  return `<path class="pet-tw" style="animation-delay:${delay}s" d="${d}" fill="${fill}"/>`;
}
function gradient(id, from, to) {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;
}
function glow(id, color, opacity) {
  return `<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
}
function raysBg(id, color) {
  let rays = '';
  for (let i = 0; i < 12; i++) {
    rays += poly('32,32 29,-4 35,-4', color, ` opacity="${i % 2 ? 0.22 : 0.45}" transform="rotate(${i * 30} 32 32)"`);
  }
  return `<clipPath id="${id}cp"><rect width="64" height="64" rx="14"/></clipPath><g clip-path="url(#${id}cp)">${rays}</g>`;
}
function crown(cx, cy, s) {
  return `<g transform="translate(${cx} ${cy}) scale(${s})">` +
    poly('-11,5 -13,-6 -5,0 0,-9 5,0 13,-6 11,5', '#fbbf24', ' stroke="#b45309" stroke-width="1.2" stroke-linejoin="round"') +
    '<rect x="-11" y="4" width="22" height="3.2" rx="1.4" fill="#f59e0b" stroke="#b45309" stroke-width="1"/>' +
    circle(0, -9.5, 1.8, '#fef08a') + circle(-13, -6.5, 1.4, '#fef08a') + circle(13, -6.5, 1.4, '#fef08a') +
    circle(0, 1.5, 1.6, '#ef4444') + '</g>';
}
function medal(cx, cy) {
  return poly(`${cx - 5},${cy - 6} ${cx - 1},${cy - 6} ${cx - 2},${cy} ${cx - 6},${cy}`, '#ef4444') +
    poly(`${cx + 1},${cy - 6} ${cx + 5},${cy - 6} ${cx + 6},${cy} ${cx + 2},${cy}`, '#3b82f6') +
    circle(cx, cy + 3, 5.2, '#fbbf24', ' stroke="#b45309" stroke-width="1.1"') +
    circle(cx, cy + 3, 3.2, '#fde68a');
}
function openBook(cx, cy) {
  return path(`M${cx} ${cy + 5}Q${cx - 7} ${cy + 3} ${cx - 14} ${cy + 5}V${cy - 4}Q${cx - 7} ${cy - 6} ${cx} ${cy - 3}Z`, '#ffffff', ' stroke="#64748b" stroke-width="1.2"') +
    path(`M${cx} ${cy + 5}Q${cx + 7} ${cy + 3} ${cx + 14} ${cy + 5}V${cy - 4}Q${cx + 7} ${cy - 6} ${cx} ${cy - 3}Z`, '#f8fafc', ' stroke="#64748b" stroke-width="1.2"') +
    line(`M${cx - 10} ${cy - 1}h6M${cx - 10} ${cy + 2}h5M${cx + 4} ${cy - 1}h6M${cx + 4} ${cy + 2}h5`, '#94a3b8', 1.1);
}
function zzz(x, y, fill = '#64748b') {
  return `<text x="${x}" y="${y}" fill="${fill}" font-size="9" font-weight="800" font-family="sans-serif" opacity="0.8">z</text>` +
    `<text x="${x + 6}" y="${y - 6}" fill="${fill}" font-size="11" font-weight="800" font-family="sans-serif" opacity="0.65">Z</text>`;
}

function catArt(stage, id) {
  const bg = ['#eceef2', '#fef6e4', '#fff3d6', '#ffedd5', '#fef3c7', `url(#${id}bg)`][stage];
  let out = `<defs>${gradient(`${id}bg`, '#4c1d95', '#1e1b4b')}${glow(`${id}gl`, stage === 5 ? '#fde68a' : '#fcd34d', 0.85)}</defs>` +
    `<rect width="64" height="64" rx="14" fill="${bg}"/>`;
  if (stage === 5) out += raysBg(id, '#fcd34d');
  if (stage >= 4) out += circle(32, 32, stage === 5 ? 30 : 26, `url(#${id}gl)`);
  out += ellipse(32, 57, 19, 3.2, '#0f172a', ' opacity="0.14"');

  if (stage === 0) {
    return out + ellipse(32, 45, 19, 12, '#f5b971') +
      path('M18 45c2 8 26 8 28 0', '#e09a4b', ' opacity="0.45"') +
      circle(24, 41, 10.5, '#f9c784') +
      poly('16,35 18,26 24,32', '#f5b971') + poly('26,31 32,26 33,35', '#f5b971') +
      poly('17.5,33 19,28.5 22.5,32', '#fca5a5') + poly('27.5,31.5 31,28.5 31.8,33.5', '#fca5a5') +
      line('M19.5 41q2.2 2 4.4 0M26 41q2.2 2 4.4 0', '#5c3a21', 1.5) +
      ellipse(25, 44.5, 1.5, 1, '#e17a6f') +
      line('M46 47q6-2 4-8', '#e09a4b', 3.4) + zzz(41, 27);
  }

  const bodyY = stage === 1 ? 47 : 46;
  const headY = stage === 1 ? 31 : 29;
  out += line(stage >= 4 ? 'M44 48q11-4 9-16' : 'M43 49q9-2 8-11', '#e09a4b', 3.6);
  out += ellipse(32, bodyY, 13.5, 12, '#f5b971') + ellipse(32, bodyY + 2, 8, 8.5, '#fff5e4');
  out += poly('18,24 19,12 28,19', '#f5b971') + poly('46,24 45,12 36,19', '#f5b971') +
    poly('20,22 20.8,15 26,19.5', '#fca5a5') + poly('44,22 43.2,15 38,19.5', '#fca5a5');
  out += ellipse(32, headY, 15.5, 13.5, '#f9c784');
  out += line(`M32 ${headY - 12.5}v4.5M28 ${headY - 11.5}l1 3.8M36 ${headY - 11.5}l-1 3.8`, '#d97706', 1.6);
  out += ellipse(21.5, headY + 3.5, 2.6, 1.5, '#fb7185', ' opacity="0.45"') + ellipse(42.5, headY + 3.5, 2.6, 1.5, '#fb7185', ' opacity="0.45"');
  if (stage >= 4) {
    out += line(`M23.5 ${headY + 1}q3 -3.5 6 0M34.5 ${headY + 1}q3 -3.5 6 0`, '#3b2414', 2);
  } else {
    out += circle(26, headY + 0.5, 2.3, '#3b2414') + circle(38, headY + 0.5, 2.3, '#3b2414') +
      circle(25.3, headY - 0.3, 0.8, '#ffffff') + circle(37.3, headY - 0.3, 0.8, '#ffffff');
  }
  out += poly(`30.6,${headY + 3.2} 33.4,${headY + 3.2} 32,${headY + 4.8}`, '#e17a6f') +
    line(`M29.2 ${headY + 5.8}q1.4 1.8 2.8 0q1.4 1.8 2.8 0`, '#5c3a21', 1.3) +
    line(`M16 ${headY + 2}h5M16.5 ${headY + 5}h4.5M43 ${headY + 2}h5M43 ${headY + 5}h4.5`, '#b45309', 1, ' opacity="0.55"');

  if (stage === 1) {
    out += ellipse(22, 48, 3.6, 2.6, '#fff5e4') + ellipse(42, 48, 3.6, 2.6, '#fff5e4') + line('M13 18l3 2M15 13l2 3', '#f59e0b', 1.5);
  } else if (stage === 2) {
    out += circle(26, headY + 0.5, 4.6, 'none', ' stroke="#334155" stroke-width="1.5"') +
      circle(38, headY + 0.5, 4.6, 'none', ' stroke="#334155" stroke-width="1.5"') +
      line(`M30.6 ${headY + 0.5}h2.8`, '#334155', 1.5);
  } else if (stage === 3) {
    out += circle(26, headY + 0.5, 4.6, 'none', ' stroke="#334155" stroke-width="1.5"') +
      circle(38, headY + 0.5, 4.6, 'none', ' stroke="#334155" stroke-width="1.5"') +
      line(`M30.6 ${headY + 0.5}h2.8`, '#334155', 1.5) +
      openBook(32, 51) + sparkle(51, 16, 4.5, '#f59e0b', 0);
  } else if (stage === 4) {
    out += medal(32, 48) + sparkle(11, 16, 5, '#f59e0b', 0) + sparkle(53, 15, 4.5, '#f59e0b', 0.6);
  } else {
    out += crown(32, 13, 0.92) + medal(32, 48) +
      sparkle(10, 14, 5.5, '#fef08a', 0) + sparkle(54, 13, 6, '#ffffff', 0.4) + sparkle(53, 47, 4, '#fef08a', 0.9);
  }
  return out;
}

function owlArt(stage, id) {
  const bg = ['#eceef2', '#eef2ff', '#e0e7ff', '#ddd6fe', '#e0f2fe', `url(#${id}bg)`][stage];
  let out = `<defs>${gradient(`${id}bg`, '#312e81', '#0f172a')}${glow(`${id}gl`, stage === 5 ? '#fde68a' : '#a5b4fc', 0.9)}</defs>` +
    `<rect width="64" height="64" rx="14" fill="${bg}"/>`;
  if (stage === 5) out += raysBg(id, '#fde68a');
  if (stage >= 4) out += circle(32, 32, stage === 5 ? 30 : 26, `url(#${id}gl)`);
  out += ellipse(32, 57, 19, 3.2, '#0f172a', ' opacity="0.14"');

  if (stage === 0) {
    return out + ellipse(32, 49, 20, 7, '#a16207') + ellipse(32, 48, 17, 5, '#ca8a04') +
      path('M21 47C21 31 26 21 32 21C38 21 43 31 43 47Z', '#f8fafc', ' stroke="#cbd5e1" stroke-width="1.2"') +
      circle(28, 33, 2.2, '#cbd5e1') + circle(36, 38, 1.8, '#cbd5e1') + circle(31, 42, 1.5, '#cbd5e1') +
      line('M31 27l3 4-3 3 2 3', '#64748b', 1.3) + zzz(44, 23);
  }
  if (stage === 1) {
    return out + ellipse(32, 37, 12.5, 13, '#8b6f5c') +
      circle(27, 34, 4.8, '#fef3c7') + circle(37, 34, 4.8, '#fef3c7') +
      circle(27, 34, 2.3, '#1e293b') + circle(37, 34, 2.3, '#1e293b') +
      circle(26.2, 33.2, 0.8, '#ffffff') + circle(36.2, 33.2, 0.8, '#ffffff') +
      poly('30.5,37 33.5,37 32,40', '#f59e0b') +
      path('M18 42l5 4 4-4 5 4 5-4 4 4 5-4v7c0 6-6 9-14 9s-14-3-14-9Z', '#f8fafc', ' stroke="#cbd5e1" stroke-width="1.2"') +
      sparkle(49, 17, 4, '#6366f1', 0);
  }

  const feather = stage === 5 ? '#4f46e5' : stage === 4 ? '#4338ca' : '#7c5c4b';
  const featherLight = stage === 5 ? '#818cf8' : stage === 4 ? '#6366f1' : '#a17f6a';
  const belly = stage === 5 ? '#fef3c7' : '#f5ede4';

  if (stage >= 4) {
    out += path('M20 34C9 27 6 35 10 44C14 48 20 46 22 42Z', featherLight) +
      path('M44 34C55 27 58 35 54 44C50 48 44 46 42 42Z', featherLight);
  } else {
    out += ellipse(18.5, 42, 4.5, 9.5, featherLight, ' transform="rotate(14 18.5 42)"') +
      ellipse(45.5, 42, 4.5, 9.5, featherLight, ' transform="rotate(-14 45.5 42)"');
  }
  out += line('M26 54l-2 3M26 54v3M26 54l2 3M38 54l-2 3M38 54v3M38 54l2 3', '#f59e0b', 2);
  out += poly('20,21 21,12 29,18', feather) + poly('44,21 43,12 35,18', feather) +
    ellipse(32, 37, 15.5, 18, feather) + ellipse(32, 43, 10.5, 10.5, belly) +
    line('M27 41q2 2 4 0M33 41q2 2 4 0M30 46q2 2 4 0', featherLight, 1.3, ' opacity="0.6"');
  out += circle(25.5, 29, 6.2, '#fef9c3') + circle(38.5, 29, 6.2, '#fef9c3') +
    circle(25.5, 29, 3, '#0f172a') + circle(38.5, 29, 3, '#0f172a') +
    circle(24.6, 28, 1, '#ffffff') + circle(37.6, 28, 1, '#ffffff') +
    poly('30,33 34,33 32,37', '#f59e0b');

  if (stage === 3) {
    out += circle(25.5, 29, 6.4, 'none', ' stroke="#334155" stroke-width="1.5"') +
      circle(38.5, 29, 6.4, 'none', ' stroke="#334155" stroke-width="1.5"') +
      line('M31.9 29h0.2', '#334155', 1.5) + openBook(32, 51) + sparkle(51, 15, 4, '#6366f1', 0);
  } else if (stage === 4) {
    out += sparkle(11, 15, 5, '#6366f1', 0) + sparkle(53, 14, 4.5, '#38bdf8', 0.5);
  } else if (stage === 5) {
    out += crown(32, 12, 0.9) +
      sparkle(10, 14, 5.5, '#fef08a', 0) + sparkle(54, 13, 6, '#ffffff', 0.4) + sparkle(54, 48, 4, '#fef08a', 0.9);
  }
  return out;
}

function shibaArt(stage, id) {
  const bg = ['#eceef2', '#fff7ed', '#ffedd5', '#fee2e2', '#fef3c7', `url(#${id}bg)`][stage];
  let out = `<defs>${gradient(`${id}bg`, '#9a3412', '#1e1b4b')}${glow(`${id}gl`, stage === 5 ? '#fde68a' : '#fdba74', 0.85)}</defs>` +
    `<rect width="64" height="64" rx="14" fill="${bg}"/>`;
  if (stage === 5) out += raysBg(id, '#fde68a');
  if (stage >= 4) out += circle(32, 32, stage === 5 ? 30 : 26, `url(#${id}gl)`);
  out += ellipse(32, 57, 19, 3.2, '#0f172a', ' opacity="0.14"');

  if (stage === 0) {
    return out + ellipse(34, 46, 18, 10, '#e08b43') + ellipse(34, 49, 13, 6, '#fff7ed') +
      circle(23, 41, 10.5, '#e69449') + ellipse(23, 45, 7.5, 5.5, '#fff7ed') +
      poly('15,35 16,26 22,32', '#d9772c') + poly('25,31 31,26 32,35', '#d9772c') +
      line('M18.5 40.5q2 2 4 0M24.5 40.5q2 2 4 0', '#3b2414', 1.5) +
      ellipse(23.5, 43.8, 2, 1.4, '#1e293b') +
      path('M48 44c5-2 6-9 1-9c-3 0-3 4 0 5', 'none', ' stroke="#d9772c" stroke-width="3.2" stroke-linecap="round"') +
      zzz(41, 27);
  }

  const headY = 29;
  out += path('M43 47c7-2 9-10 3-11c-4-1-4 4 0 5', 'none', ' stroke="#d9772c" stroke-width="3.6" stroke-linecap="round"');
  out += ellipse(32, 46, 13.5, 11.5, '#e08b43') + ellipse(32, 48, 8.5, 8.5, '#fff7ed');
  out += poly('18,24 18,11 28,18', '#d9772c') + poly('46,24 46,11 36,18', '#d9772c') +
    poly('20,22 20,14.5 26,19', '#fde6c4') + poly('44,22 44,14.5 38,19', '#fde6c4');
  out += ellipse(32, headY, 15.5, 13.5, '#e69449') +
    path('M18 31C18 39 24 43 32 43C40 43 46 39 46 31C41 34 37 32 32 30C27 32 23 34 18 31Z', '#fff7ed');
  out += ellipse(26, headY - 4.2, 2.2, 1.3, '#fff7ed') + ellipse(38, headY - 4.2, 2.2, 1.3, '#fff7ed');
  if (stage >= 4) {
    out += line(`M23.5 ${headY + 0.5}q2.8 -3.5 5.6 0M34.9 ${headY + 0.5}q2.8 -3.5 5.6 0`, '#29170b', 2);
  } else {
    out += circle(26, headY + 0.2, 2.2, '#29170b') + circle(38, headY + 0.2, 2.2, '#29170b') +
      circle(25.3, headY - 0.5, 0.75, '#ffffff') + circle(37.3, headY - 0.5, 0.75, '#ffffff');
  }
  out += ellipse(32, headY + 3.8, 2.5, 1.8, '#1e293b') +
    line(`M28.8 ${headY + 6.5}q1.6 2 3.2 0q1.6 2 3.2 0`, '#5c3a21', 1.4);
  if (stage >= 4) out += path(`M30.2 ${headY + 7.5}q1.8 4 3.6 0Z`, '#fb7185');

  if (stage === 1) {
    out += line('M12 16l3 2M52 16l-3 2', '#f97316', 1.6);
  } else if (stage === 2 || stage === 3) {
    out += path('M17 24q15-5 30 0v3.8q-15-5-30 0Z', '#ef4444') +
      circle(32, 23.5, 2.3, '#ffffff') +
      poly('46,24 55,21 53,26', '#ef4444') + poly('46,27 56,28 53,31', '#dc2626');
    if (stage === 3) {
      out += '<g class="pet-fl">' + path('M12 31c-2-5 3-7 2-11c3 2 5 6 3 11Z', '#f97316') +
        path('M52 44c2-4-2-6-1-10c-3 2-4 5-2 10Z', '#fb923c') + '</g>' +
        sparkle(13, 14, 4.5, '#ef4444', 0);
    }
  } else if (stage === 4) {
    out += medal(32, 48) + sparkle(11, 15, 5, '#f59e0b', 0) + sparkle(53, 15, 4.5, '#f59e0b', 0.6);
  } else {
    out += crown(32, 12.5, 0.92) + medal(32, 48) +
      sparkle(10, 14, 5.5, '#fef08a', 0) + sparkle(54, 13, 6, '#ffffff', 0.4) + sparkle(53, 47, 4, '#fef08a', 0.9);
  }
  return out;
}

function dragonArt(stage, id) {
  const bg = ['#e8f0ee', '#ecfdf5', '#d1fae5', '#ccfbf1', '#dcfce7', `url(#${id}bg)`][stage];
  let out = `<defs>${gradient(`${id}bg`, '#065f46', '#1e1b4b')}${glow(`${id}gl`, stage === 5 ? '#fde68a' : '#6ee7b7', 0.9)}</defs>` +
    `<rect width="64" height="64" rx="14" fill="${bg}"/>`;
  if (stage === 5) out += raysBg(id, '#fde68a');
  if (stage >= 4) out += circle(32, 32, stage === 5 ? 30 : 26, `url(#${id}gl)`);
  out += ellipse(32, 57, 19, 3.2, '#0f172a', ' opacity="0.14"');

  if (stage === 0) {
    return out + path('M18 46C18 28 24 16 32 16C40 16 46 28 46 46C46 53 40 56 32 56C24 56 18 53 18 46Z', '#10b981', ' stroke="#047857" stroke-width="1.3"') +
      ellipse(26, 31, 4, 6, '#34d399', ' transform="rotate(-18 26 31)" opacity="0.7"') +
      poly('32,26 36,32 32,38 28,32', '#a7f3d0') +
      poly('24,42 27,46 24,50 21,46', '#6ee7b7') + poly('40,40 43,44 40,48 37,44', '#6ee7b7') +
      sparkle(48, 17, 4, '#10b981', 0) + zzz(7, 22);
  }
  if (stage === 1) {
    return out + poly('22,25 19,17 26,22', '#fbbf24') + poly('42,25 45,17 38,22', '#fbbf24') +
      ellipse(32, 33, 13, 11.5, '#10b981') +
      circle(26.5, 32, 2.3, '#0f172a') + circle(37.5, 32, 2.3, '#0f172a') +
      circle(25.8, 31.3, 0.8, '#ffffff') + circle(36.8, 31.3, 0.8, '#ffffff') +
      line('M29.5 36.5q2.5 2 5 0', '#065f46', 1.4) +
      path('M17 40l5 4 5-4 5 4 5-4 5 4 5-4v7c0 6-6 9-15 9s-15-3-15-9Z', '#a7f3d0', ' stroke="#059669" stroke-width="1.2"') +
      sparkle(50, 16, 4.5, '#10b981', 0);
  }

  const bodyCol = stage === 5 ? '#f59e0b' : '#10b981';
  const darkCol = stage === 5 ? '#b45309' : '#059669';
  const bellyCol = stage === 5 ? '#fef3c7' : '#d1fae5';
  const hornCol = stage === 5 ? '#fef08a' : '#fbbf24';
  const wingCol = stage === 5 ? '#fbbf24' : '#34d399';

  if (stage === 2 || stage === 3) {
    out += path('M21 38L10 31L13 42L21 44Z', wingCol, ` stroke="${darkCol}" stroke-width="1"`) +
      path('M43 38L54 31L51 42L43 44Z', wingCol, ` stroke="${darkCol}" stroke-width="1"`);
  } else {
    out += path('M21 36L5 22L8 37L14 45L22 44Z', wingCol, ` stroke="${darkCol}" stroke-width="1.1"`) +
      path('M43 36L59 22L56 37L50 45L42 44Z', wingCol, ` stroke="${darkCol}" stroke-width="1.1"`);
  }
  out += path('M42 49q10-1 11-9', 'none', ` stroke="${darkCol}" stroke-width="3.6" stroke-linecap="round"`) + poly('53,37 57,41 51,42', hornCol);
  out += ellipse(32, 46, 12.5, 11.5, bodyCol) + ellipse(32, 48, 7.5, 8, bellyCol) + line('M27 45h10M27 49h10', darkCol, 1, ' opacity="0.35"');
  out += poly('22,22 18,12 27,18', hornCol) + poly('42,22 46,12 37,18', hornCol) + ellipse(32, 29, 14.5, 12.5, bodyCol);
  if (stage >= 4) {
    out += line('M24 29q2.6-3.2 5.2 0M34.8 29q2.6-3.2 5.2 0', '#0f172a', 2);
  } else {
    out += circle(26.5, 28.5, 2.4, '#0f172a') + circle(37.5, 28.5, 2.4, '#0f172a') +
      circle(25.8, 27.7, 0.8, '#ffffff') + circle(36.8, 27.7, 0.8, '#ffffff');
  }
  out += circle(29.5, 32.2, 0.9, darkCol) + circle(34.5, 32.2, 0.9, darkCol) + line('M28.5 35.2q3.5 2.5 7 0', darkCol, 1.5);

  if (stage === 3) {
    out += '<g class="pet-fl">' + path('M43 34c5-5 13-4 14 2c-4 5-10 4-14-2Z', '#f97316') +
      path('M45 34c3-2.5 8-2 8.5 1.2c-2.5 2.5-6 2-8.5-1.2Z', '#fde68a') + '</g>';
  } else if (stage === 4) {
    out += sparkle(11, 14, 5, '#10b981', 0) + sparkle(53, 14, 5, '#34d399', 0.5);
  } else if (stage === 5) {
    out += crown(32, 12, 0.9) +
      sparkle(10, 13, 5.5, '#fef08a', 0) + sparkle(54, 13, 6, '#ffffff', 0.4) + sparkle(54, 48, 4, '#fef08a', 0.9);
  }
  return out;
}

function leaf(x, y, dir, size, fill) {
  const s = size * dir;
  return path(`M${x} ${y}C${x + s * 0.45} ${y + 1} ${x + s} ${y - size * 0.25} ${x + s} ${y - size * 0.7}C${x + s * 0.4} ${y - size * 0.8} ${x} ${y - size * 0.45} ${x} ${y}Z`, fill) +
    line(`M${x} ${y}L${x + s * 0.62} ${y - size * 0.43}`, '#2f7d46', 0.7, ' opacity="0.65"');
}
function flower(x, y, s, outer, inner) {
  let out = `<g transform="translate(${x} ${y}) scale(${s})">`;
  for (let i = 0; i < 6; i++) out += ellipse(0, -7.5, 5.2, 7.5, outer, ` transform="rotate(${i * 60})"`);
  for (let j = 0; j < 6; j++) out += ellipse(0, -4.8, 3.2, 5, inner, ` transform="rotate(${j * 60 + 30})"`);
  return out + circle(0, 0, 4.4, '#facc15') + circle(-1.2, -1.2, 1.4, '#fef9c3') + '</g>';
}
function plantArt(stage, id) {
  const bg = ['#ecebe6', '#edf5e6', '#e5f4e2', '#e0f3e9', '#fdeaf3', `url(#${id}bg)`][stage];
  let out = `<defs>${gradient(`${id}bg`, '#fde68a', '#fbcfe8')}${glow(`${id}gl`, '#ffffff', 0.95)}</defs>` +
    `<rect width="64" height="64" rx="14" fill="${bg}"/>`;
  if (stage >= 4) out += circle(32, 24, 27, `url(#${id}gl)`);
  out += ellipse(32, 59, 17, 2.6, '#0f172a', ' opacity="0.14"') +
    path('M19 46H45L41.5 59H22.5Z', '#c26f43') + path('M33 46H45L41.5 59H34Z', '#a95c35') + ellipse(32, 45.5, 13, 2.6, '#5b3d2b');
  const stem = '#3f8f4e';
  if (stage === 0) {
    out += ellipse(32, 43.5, 5.2, 3.6, '#b98a55', ' transform="rotate(-18 32 43.5)"') + line('M29.5 43.5q2.5-2.5 5.5-1.8', '#f3d9ac', 1) +
      path('M45 18c3 4.5 4.5 7 4.5 9a4.5 4.5 0 0 1-9 0c0-2 1.5-4.5 4.5-9Z', '#7cc4f0', ' class="pet-tw"') + line('M22 34l-2-3M32 32v-4M26 25l-1-2', '#c2bfb3', 1.4) + zzz(10, 21);
  } else if (stage === 1) {
    out += line('M32 45C32 41 31.5 38 32 34', stem, 2.8) + leaf(32, 35, -1, 12, '#6cc46f') + leaf(32, 35, 1, 12, '#86d684');
  } else if (stage === 2) {
    out += line('M32 45C30 38 34 31 32 22', stem, 3) + leaf(31.5, 39, -1, 15, '#55b061') + leaf(32.3, 34, 1, 15, '#6cc46f') +
      leaf(32.5, 24, -1, 12, '#86d684') + leaf(32, 23, 1, 12, '#a3e39b');
  } else if (stage === 3) {
    out += line('M32 45C30 36 34 28 32 20', stem, 3.2) + leaf(31.5, 41, -1, 17, '#46a355') + leaf(32.3, 37, 1, 17, '#55b061') +
      leaf(32.5, 29, -1, 12, '#6cc46f') + leaf(32.5, 28, 1, 11, '#86d684') +
      path('M32 5C40 10 40 19 32 23C24 19 24 10 32 5Z', '#f27ba8') + path('M32 5C35 11 35 18 32 23C29 18 29 11 32 5Z', '#f9a8c9') +
      path('M24.5 15C25 23 39 23 39.5 15C37 19 35 17.5 32 20.5C29 17.5 27 19 24.5 15Z', '#3f8f4e');
  } else if (stage === 4) {
    out += line('M32 45C30 37 34 30 32 21', stem, 3.2) + leaf(31.5, 42, -1, 17, '#46a355') + leaf(32.3, 39, 1, 17, '#55b061') +
      flower(32, 20, 1.18, '#f472b6', '#fbb6d9') + sparkle(53, 11, 4.5, '#f59e0b', 0) + sparkle(10, 24, 3.5, '#f59e0b', 0.8);
  } else {
    out += line('M32 45C30 36 34 28 32 19', stem, 3.2) + line('M31 43C22 41 16 38 15 31', stem, 2.4) + line('M33 42C42 40 48 36 49 29', stem, 2.4) +
      leaf(31.5, 45, -1, 17, '#3d9a4e') + leaf(32.3, 45, 1, 17, '#4fae5b') + leaf(32, 33, -1, 11, '#6cc46f') + leaf(32, 32, 1, 11, '#86d684') +
      flower(14.5, 29, 0.72, '#a78bfa', '#ddd6fe') + flower(49.5, 28, 0.76, '#fb923c', '#fed7aa') + flower(32, 17, 1.12, '#ec4899', '#f9a8d4') +
      `<g class="pet-tw" style="animation-delay:.4s">${ellipse(51, 9, 4.6, 3.4, '#38bdf8', ' transform="rotate(-32 51 9)"')}${ellipse(57.5, 11, 3.4, 4.6, '#0ea5e9', ' transform="rotate(-32 57.5 11)"')}${line('M53 8l4 6', '#1e3a5f', 1.4)}</g>` +
      sparkle(10, 10, 5, '#ffffff', 0) + sparkle(20, 53, 3, '#ffffff', 1) + sparkle(56, 44, 3.5, '#ffffff', 0.6);
  }
  return out;
}

function flame(w, h, fill, x = 32) {
  const b = 50;
  const X = f => (x + w * f).toFixed(1);
  const Y = f => (b - h * f).toFixed(1);
  return path(`M${X(0.04)} ${Y(1)}C${X(0.06)} ${Y(0.76)} ${X(0.5)} ${Y(0.62)} ${X(0.5)} ${Y(0.28)}C${X(0.5)} ${Y(0.06)} ${X(0.28)} ${Y(0)} ${X(0)} ${Y(0)}C${X(-0.28)} ${Y(0)} ${X(-0.5)} ${Y(0.06)} ${X(-0.5)} ${Y(0.28)}C${X(-0.5)} ${Y(0.45)} ${X(-0.36)} ${Y(0.55)} ${X(-0.3)} ${Y(0.72)}C${X(-0.22)} ${Y(0.62)} ${X(-0.18)} ${Y(0.55)} ${X(-0.12)} ${Y(0.52)}C${X(-0.2)} ${Y(0.72)} ${X(-0.08)} ${Y(0.88)} ${X(0.04)} ${Y(1)}Z`, fill);
}
function log(angle, fill) {
  return `<g transform="rotate(${angle} 32 52)"><rect x="13" y="49" width="38" height="6.4" rx="3.2" fill="${fill}"/>` +
    ellipse(48, 52.2, 2.4, 3.1, '#e0ab7c') + ellipse(48, 52.2, 1, 1.4, '#a86f48') + '</g>';
}
function fireArt(stage, id) {
  const sky = [['#3b4358', '#262d40'], ['#34395a', '#2a2440'], ['#33305e', '#3b2547'], ['#322661', '#5a2548'], ['#341b60', '#7d2846'], ['#1c0f45', '#a63a2c']][stage];
  let out = `<defs>${gradient(`${id}bg`, sky[0], sky[1])}${glow(`${id}gl`, '#ffb347', [0, 0.35, 0.5, 0.65, 0.82, 1][stage])}</defs>` +
    `<rect width="64" height="64" rx="14" fill="url(#${id}bg)"/>`;
  if (stage === 0) out += path('M48 8a9 9 0 1 0 9 12a7.5 7.5 0 0 1-9-12Z', '#e2e8f0') + circle(15, 14, 1, '#cbd5e1') + circle(27, 8, 0.8, '#cbd5e1');
  if (stage >= 1) out += circle(32, 44, [0, 13, 18, 24, 30, 33][stage], `url(#${id}gl)`);
  out += ellipse(32, 57, 24, 4, '#0b1020', ' opacity="0.5"');
  let flames = '';
  if (stage === 1) flames = flame(7, 10, '#fb923c') + flame(3.5, 6, '#fde68a');
  if (stage === 2) flames = flame(15, 20, '#f97316') + flame(9, 13, '#fbbf24') + flame(4, 7, '#fef3c7');
  if (stage === 3) flames = flame(23, 30, '#ef4f1d') + flame(16, 22, '#fb923c') + flame(10, 15, '#fcd34d') + flame(5, 8, '#fef9c3');
  if (stage === 4) flames = flame(13, 24, '#dc2626', 21) + flame(13, 22, '#dc2626', 44) + flame(30, 39, '#ef4f1d') + flame(21, 29, '#fb923c') + flame(13, 20, '#fcd34d') + flame(7, 11, '#fffbeb');
  if (stage === 5) flames = flame(16, 32, '#be123c', 18) + flame(16, 30, '#be123c', 47) + flame(36, 47, '#ef4444') + flame(28, 39, '#f97316') + flame(19, 29, '#fbbf24') + flame(11, 18, '#fef08a') + flame(5, 9, '#ffffff');
  if (flames) out += `<g class="pet-fl">${flames}</g>`;
  out += log(13, '#7c4f34') + log(-13, '#9a6642');
  out += circle(13, 57, 3, '#64748b') + circle(20.5, 59, 2.6, '#94a3b8') + circle(44, 59, 2.6, '#64748b') + circle(51.5, 57, 3, '#94a3b8');
  if (stage === 0) out += line('M31 45c-4-4 3-7 0-12s2-7 1-9', '#94a3b8', 1.6, ' opacity="0.45"') + zzz(9, 36, '#e2e8f0');
  if (stage === 1) out += circle(27, 51, 2.2, '#fb923c', ' class="pet-tw"') + circle(34, 52.5, 2.6, '#f97316') + circle(39, 49.5, 1.6, '#fbbf24', ' class="pet-tw" style="animation-delay:.7s"') + circle(37, 33, 0.9, '#fdba74', ' class="pet-tw" style="animation-delay:.3s"');
  const sparks = [[], [], [[43, 28], [22, 33]], [[47, 23], [17, 27], [40, 14], [20, 40]],
    [[51, 21], [13, 22], [45, 9], [22, 11], [55, 35], [9, 38]],
    [[53, 17], [11, 18], [45, 8], [20, 9], [57, 31], [7, 33], [38, 3], [26, 3]]][stage];
  sparks.forEach((p, i) => {
    out += circle(p[0], p[1], i % 2 ? 0.9 : 1.4, i % 3 ? '#fde68a' : '#fdba74', ` class="pet-tw" style="animation-delay:${((i * 0.23) % 1.6).toFixed(2)}s"`);
  });
  if (stage === 5) out += sparkle(11, 8, 5.5, '#fef08a', 0) + sparkle(54, 8, 6.5, '#ffffff', 0.5) + sparkle(57, 46, 3.5, '#fef08a', 1);
  return out;
}

const RENDERERS = { cat: catArt, owl: owlArt, shiba: shibaArt, dragon: dragonArt, plant: plantArt, fire: fireArt };

export function petSvgMarkup(petId, stage, idPrefix = 'pet-') {
  const type = petTypeById(petId);
  const clamped = Math.max(0, Math.min(5, Math.floor(stage) || 0));
  const render = RENDERERS[type.id];
  if (!render) {
    throw new Error(`No SVG renderer for pet "${type.id}"`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${clamped}단계 ${type.names[clamped]}">${render(clamped, idPrefix)}</svg>`;
}
