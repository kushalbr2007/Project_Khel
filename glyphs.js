/*
 * Project Khel: letters drawn as strokes (window.KhelGlyphs).
 * Used for the answer tiles, the title and the signs in the world.
 */
"use strict";
/*
 * Letters drawn as thick rounded strokes. [width, SVG path]. y runs down:
 * 0 = top of capitals and tall letters, 40 = x-height, 100 = baseline, 140 = bottom of tails.
 * Lower case a and g are single-storey, the way children learn to write them.
 */
window.KhelGlyphs = (() => {
  const SW = 14; // stroke width in glyph units
  const T = {
    A: [80, "M40 0 L2 100 M40 0 L78 100 M15 68 L65 68"],
    B: [64, "M8 0 L8 100 M8 0 L34 0 C62 0 62 48 34 48 L8 48 M8 48 L34 48 C68 48 68 100 34 100 L8 100"],
    C: [68, "M62 22 C50 -2 6 0 6 50 C6 100 50 102 62 78"],
    D: [68, "M8 0 L8 100 M8 0 L30 0 C70 0 70 100 30 100 L8 100"],
    E: [56, "M8 0 L8 100 M8 0 L50 0 M8 48 L40 48 M8 100 L50 100"],
    F: [52, "M8 0 L8 100 M8 0 L48 0 M8 48 L38 48"],
    G: [72, "M64 20 C50 -2 6 0 6 50 C6 100 58 104 66 60 L38 60"],
    H: [64, "M8 0 L8 100 M56 0 L56 100 M8 48 L56 48"],
    I: [40, "M20 0 L20 100 M6 0 L34 0 M6 100 L34 100"],
    J: [52, "M44 0 L44 66 C44 104 6 106 6 70"],
    K: [62, "M8 0 L8 100 M56 0 L8 58 M26 42 L58 100"],
    L: [52, "M8 0 L8 100 L48 100"],
    M: [84, "M8 0 L8 100 M8 0 L42 66 L76 0 L76 100"],
    N: [68, "M8 0 L8 100 M8 0 L60 100 L60 0"],
    O: [78, "M39 0 C-6 0 -6 100 39 100 C84 100 84 0 39 0 Z"],
    P: [60, "M8 0 L8 100 M8 0 L34 0 C66 0 66 52 34 52 L8 52"],
    Q: [78, "M39 0 C-6 0 -6 100 39 100 C84 100 84 0 39 0 Z M48 72 L74 104"],
    R: [64, "M8 0 L8 100 M8 0 L34 0 C66 0 66 52 34 52 L8 52 M36 52 L60 100"],
    S: [62, "M54 16 C46 -2 8 -2 8 26 C8 52 54 44 54 74 C54 104 14 104 6 82"],
    T: [64, "M32 0 L32 100 M2 0 L62 0"],
    U: [68, "M8 0 L8 62 C8 108 60 108 60 62 L60 0"],
    V: [72, "M4 0 L36 100 L68 0"],
    W: [100, "M4 0 L26 100 L50 24 L74 100 L96 0"],
    X: [68, "M6 0 L62 100 M62 0 L6 100"],
    Y: [68, "M6 0 L34 52 M62 0 L34 52 L34 100"],
    Z: [62, "M6 0 L56 0 L6 100 L56 100"],
    a: [56, "M46 52 C38 38 6 36 6 70 C6 104 38 102 46 88 M46 40 L46 100"],
    b: [56, "M10 0 L10 100 M10 70 C10 32 50 32 50 70 C50 108 10 108 10 70"],
    c: [50, "M46 52 C38 38 6 36 6 70 C6 104 38 102 46 88"],
    d: [56, "M46 52 C38 38 6 36 6 70 C6 104 38 102 46 88 M46 0 L46 100"],
    e: [56, "M8 70 L48 70 C48 34 8 34 8 70 C8 108 40 106 48 90"],
    f: [46, "M42 12 C28 -4 14 4 14 26 L14 100 M2 42 L36 42"],
    g: [56, "M46 52 C38 38 6 36 6 70 C6 104 38 102 46 88 M46 40 L46 122 C46 148 14 148 6 128"],
    h: [54, "M10 0 L10 100 M10 62 C10 36 46 36 46 62 L46 100"],
    i: [24, "M12 42 L12 100 M12 14 L12 16"],
    j: [36, "M22 42 L22 122 C22 148 8 148 2 136 M22 14 L22 16"],
    k: [52, "M10 0 L10 100 M44 42 L10 78 M24 66 L46 100"],
    l: [30, "M13 0 L13 90 C13 100 22 102 27 96"],
    m: [84, "M10 42 L10 100 M10 62 C10 36 42 36 42 62 L42 100 M42 62 C42 36 74 36 74 62 L74 100"],
    n: [54, "M10 42 L10 100 M10 62 C10 36 46 36 46 62 L46 100"],
    o: [56, "M28 40 C-8 40 -8 100 28 100 C64 100 64 40 28 40 Z"],
    p: [56, "M10 42 L10 140 M10 70 C10 32 50 32 50 70 C50 108 10 108 10 70"],
    q: [56, "M46 52 C38 38 6 36 6 70 C6 104 38 102 46 88 M46 42 L46 140"],
    r: [42, "M10 42 L10 100 M10 62 C10 40 28 34 38 44"],
    s: [46, "M40 52 C34 38 8 38 8 56 C8 74 38 66 38 86 C38 106 10 104 6 90"],
    t: [42, "M18 8 L18 84 C18 100 30 102 38 96 M4 42 L34 42"],
    u: [54, "M10 42 L10 76 C10 112 46 110 46 76 M46 42 L46 100"],
    v: [54, "M6 42 L27 100 L48 42"],
    w: [80, "M6 42 L20 100 L40 58 L60 100 L74 42"],
    x: [52, "M6 42 L46 100 M46 42 L6 100"],
    y: [54, "M6 42 L28 100 M48 42 L24 128 C20 138 12 142 4 138"],
    z: [48, "M6 42 L42 42 L6 100 L42 100"],
  };

  let probe = null;
  const infoCache = {};
  const layoutCache = {};
  function getProbe() { // a hidden SVG path used to measure each glyph's real bounding box
    if (!probe) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("width", "10"); svg.setAttribute("height", "10");
      svg.style.cssText = "position:absolute;left:-99px;top:-99px;visibility:hidden;pointer-events:none";
      probe = document.createElementNS("http://www.w3.org/2000/svg", "path");
      svg.appendChild(probe); document.body.appendChild(svg);
    }
    return probe;
  }
  function info(ch) {
    if (ch in infoCache) return infoCache[ch];
    const g = T[ch];
    if (!g) return (infoCache[ch] = null);
    let bb;
    try { const p = getProbe(); p.setAttribute("d", g[1]); const b = p.getBBox(); bb = { x: b.x, y: b.y, w: b.width, h: b.height }; }
    catch (e) { bb = { x: 0, y: 0, w: g[0], h: 100 }; }
    return (infoCache[ch] = { w: g[0], d: g[1], bb, p2d: new Path2D(g[1]) });
  }
  /** Lay out a word (or one letter): every character with its x offset, plus the combined box. */
  function layout(text) {
    if (layoutCache[text]) return layoutCache[text];
    let x = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const parts = [];
    for (const ch of text) {
      const inf = info(ch);
      if (!inf) { x += 40; continue; }
      parts.push({ inf, dx: x });
      x0 = Math.min(x0, x + inf.bb.x); x1 = Math.max(x1, x + inf.bb.x + inf.bb.w);
      y0 = Math.min(y0, inf.bb.y); y1 = Math.max(y1, inf.bb.y + inf.bb.h);
      x += inf.w + 16;
    }
    if (!parts.length) { x0 = 0; y0 = 0; x1 = 10; y1 = 10; }
    return (layoutCache[text] = { parts, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } });
  }
  /** The text as a small canvas of hard-edged pixels, to be shown enlarged with image-rendering: pixelated. */
  const UNITS_PER_PIXEL = 5;
  function pixel(text, color) {
    const L = layout(text), cv = document.createElement("canvas");
    cv.width = Math.ceil((L.box.w + SW) / UNITS_PER_PIXEL) + 2; cv.height = Math.ceil((L.box.h + SW) / UNITS_PER_PIXEL) + 2;
    const c = cv.getContext("2d");
    c.scale(1 / UNITS_PER_PIXEL, 1 / UNITS_PER_PIXEL); // draw() centres the text
    c.translate(cv.width * UNITS_PER_PIXEL / 2, cv.height * UNITS_PER_PIXEL / 2);
    c.translate(-(L.box.x + L.box.w / 2), -(L.box.y + L.box.h / 2));
    c.strokeStyle = color; c.lineWidth = SW; c.lineCap = "round"; c.lineJoin = "round";
    for (const p of L.parts) { c.save(); c.translate(p.dx, 0); c.stroke(p.inf.p2d); c.restore(); }
    const img = c.getImageData(0, 0, cv.width, cv.height), d = img.data;
    for (let k = 3; k < d.length; k += 4) d[k] = d[k] > 115 ? 255 : 0;
    c.putImageData(img, 0, 0);
    return cv;
  }
  return { pixel };
})();
