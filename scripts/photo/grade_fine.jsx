// Per-photo fine grade (Photoshop ExtendScript, loaded with $.evalFile through the Photoshop MCP).
// Each photo gets its own Camera Raw settings (see grade_fine.json) instead of one shared look.
// Originals are never touched: results are saved as new JPEGs under TSWCMap/edited/微調/.
var G = {
  meanLum: function (doc) { var h = doc.histogram, s = 0, c = 0; for (var i = 0; i < 256; i++) { s += i * h[i]; c += h[i]; } return Math.round(s / c * 10) / 10; },
  // p: {ex, ct, hi, sh, wh, bk, cl, dh, vib, sat, temp, tint, lnr, cnr}
  acr: function (p) {
    var d = new ActionDescriptor();
    var I = function (k, v) { if (v !== undefined) d.putInteger(charIDToTypeID(k), v); };
    if (p.ex !== undefined) d.putDouble(charIDToTypeID("Ex12"), p.ex);
    I("Cr12", p.ct); I("Hi12", p.hi); I("Sh12", p.sh); I("Wh12", p.wh); I("Bk12", p.bk);
    I("Cl12", p.cl); I("Dhze", p.dh); I("Vibr", p.vib); I("Strt", p.sat); I("Temp", p.temp); I("Tint", p.tint);
    I("LNR ", p.lnr); I("CNR ", p.cnr);
    executeAction(stringIDToTypeID("Adobe Camera Raw Filter"), d, DialogModes.NO);
  },
  // optional colour balance: [shadows], [midtones], [highlights] as [cyan-red, magenta-green, yellow-blue]
  balance: function (b) { if (b) app.activeDocument.activeLayer.adjustColorBalance(b[0], b[1], b[2], true); },
  open: function (path) {
    while (app.documents.length) app.documents[0].close(SaveOptions.DONOTSAVECHANGES);
    var doc = app.open(new File(path));
    return { name: doc.name, w: doc.width.as("px"), h: doc.height.as("px"), lum: G.meanLum(doc) };
  },
  // reset to the original, then apply settings p (and optional balance) — so trying again never stacks
  apply: function (p, b) {
    var doc = app.activeDocument;
    doc.activeHistoryState = doc.historyStates[0];
    G.acr(p); G.balance(b);
    return G.meanLum(doc);
  },
  // Hue/Saturation on one colour range: idx 1 reds, 2 yellows, 3 greens, 4 cyans, 5 blues, 6 magentas
  hs: function (idx, hue, sat, light) {
    var d = new ActionDescriptor(), l = new ActionList(), a = new ActionDescriptor();
    var ranges = { 1: [315, 345, 15, 45], 2: [15, 45, 75, 105], 3: [75, 105, 135, 165], 4: [135, 165, 195, 225], 5: [195, 225, 255, 285], 6: [255, 285, 315, 345] }[idx];
    a.putInteger(charIDToTypeID("LclR"), idx);
    a.putInteger(charIDToTypeID("BgnR"), ranges[0]); a.putInteger(charIDToTypeID("BgnS"), ranges[1]);
    a.putInteger(charIDToTypeID("EndS"), ranges[2]); a.putInteger(charIDToTypeID("EndR"), ranges[3]);
    a.putInteger(charIDToTypeID("H   "), hue || 0); a.putInteger(charIDToTypeID("Strt"), sat || 0); a.putInteger(charIDToTypeID("Lght"), light || 0);
    l.putObject(charIDToTypeID("Hst2"), a); d.putList(charIDToTypeID("Adjs"), l);
    d.putBoolean(charIDToTypeID("Clrz"), false);
    executeAction(charIDToTypeID("HStr"), d, DialogModes.NO);
  },
  // The look from the team photographer's own grades (TSWCMap_精選調色): amber practicals, deep teal
  // shadows, olive greens, rich blacks with a whisper of matte, soft vignette, fine grain.
  // o: { teal 0..1, warm 0..1, greens (sat, e.g. -40), matte (0..20), vig (0..1), grain (0..3), crop: [ratio, cx, cy] }
  look: function (o) {
    var doc = app.activeDocument, L = doc.activeLayer;
    var t = o.teal == null ? 1 : o.teal, w = o.warm == null ? 1 : o.warm;
    L.adjustColorBalance([Math.round(-16 * t), Math.round(3 * t), Math.round(16 * t)],
                         [Math.round(4 * w), 0, Math.round(-6 * w)],
                         [Math.round(12 * w), Math.round(1 * w), Math.round(-16 * w)], true);
    if (o.greens) { G.hs(3, -12, o.greens, -10); G.hs(4, 0, Math.round(o.greens / 2), -8); }
    if (o.yellows) G.hs(2, -8, o.yellows, 0);
    if (o.reds) G.hs(1, 0, o.reds, 0);
    var m = o.matte == null ? 8 : o.matte;
    L.adjustCurves([[0, m], [48, 44], [128, 130], [205, 212], [255, 250]]);
    var W = doc.width.as("px"), H = doc.height.as("px");
    if (o.crop) {
      var r = o.crop[0], cx = o.crop[1] == null ? .5 : o.crop[1], cy = o.crop[2] == null ? .5 : o.crop[2];
      var cw = W, ch = W / r; if (ch > H) { ch = H; cw = H * r; }
      var left = Math.max(0, Math.min(W - cw, cx * W - cw / 2)), top = Math.max(0, Math.min(H - ch, cy * H - ch / 2));
      doc.crop([UnitValue(left, "px"), UnitValue(top, "px"), UnitValue(left + cw, "px"), UnitValue(top + ch, "px")]);
      W = doc.width.as("px"); H = doc.height.as("px");
    }
    var v = o.vig == null ? .6 : o.vig;
    if (v > 0) {
      doc.selection.select([[W * .06, H * .06], [W * .94, H * .06], [W * .94, H * .94], [W * .06, H * .94]], SelectionType.REPLACE, Math.round(Math.min(W, H) * .25), true);
      doc.selection.invert();
      L.adjustCurves([[0, 0], [128, Math.round(128 - 30 * v)], [255, Math.round(255 - 30 * v)]]);
      doc.selection.deselect();
    }
    if (o.grain) L.applyAddNoise(o.grain, NoiseDistribution.GAUSSIAN, true);
    return G.meanLum(doc);
  },
  // Local light: a curve through a soft selection. shape "rect" or "ellipse"; box = [x0, y0, x1, y1] as
  // fractions of the frame; feather as a fraction of the short side; amt > 0 brightens, < 0 darkens.
  local: function (shape, box, feather, amt, warm) {
    var doc = app.activeDocument, L = doc.activeLayer, W = doc.width.as("px"), H = doc.height.as("px");
    var x0 = box[0] * W, y0 = box[1] * H, x1 = box[2] * W, y1 = box[3] * H, f = Math.round(Math.min(W, H) * feather);
    if (shape === "ellipse") doc.selection.select(G.ellipse(x0, y0, x1, y1), SelectionType.REPLACE, f, true);
    else doc.selection.select([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], SelectionType.REPLACE, f, true);
    var m = Math.max(0, Math.min(255, Math.round(128 + amt))), hi = Math.max(0, Math.min(255, Math.round(255 + amt * (amt < 0 ? 1.1 : .4))));
    L.adjustCurves([[0, 0], [128, m], [255, hi]]);
    if (warm) L.adjustColorBalance([0, 0, 0], [Math.round(warm), 0, Math.round(-warm)], [Math.round(warm * .6), 0, Math.round(-warm * .6)], true);
    doc.selection.deselect();
  },
  ellipse: function (x0, y0, x1, y1) {
    var pts = [], cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
    for (var i = 0; i < 48; i++) { var t = i / 48 * Math.PI * 2; pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); }
    return pts;
  },
  // a 900 px copy for checking the grade outside Photoshop
  check: function (outPath) {
    var doc = app.activeDocument, d2 = doc.duplicate("chk", true);
    d2.resizeImage(UnitValue(900, "px"), null, null, ResampleMethod.BICUBIC);
    var o = new JPEGSaveOptions(); o.quality = 9;
    d2.saveAs(new File(outPath), o, true, Extension.LOWERCASE); d2.close(SaveOptions.DONOTSAVECHANGES);
    app.activeDocument = doc; return outPath;
  },
  save: function (outPath) {
    var doc = app.activeDocument, f = new File(outPath); f.parent.create();
    var o = new JPEGSaveOptions(); o.quality = 11; o.embedColorProfile = true;
    doc.saveAs(f, o, true, Extension.LOWERCASE);
    return outPath;
  }
};
