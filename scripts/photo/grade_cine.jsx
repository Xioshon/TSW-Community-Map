// "Film still" grade: matte blacks, teal shadows / warm practicals, muted greens, soft vignette, fine grain.
// cineOne(inPath, outPath, opts) — opts.wide: crop to 2.39:1 (centre, or opts.cy 0..1 for the crop centre).
function meanLum(doc) { var h = doc.histogram, s = 0, c = 0; for (var i = 0; i < 256; i++) { s += i * h[i]; c += h[i]; } return s / c; }
function acrCine(ex) {
  var d = new ActionDescriptor(), I = function (k, v) { d.putInteger(charIDToTypeID(k), v); };
  d.putDouble(charIDToTypeID("Ex12"), ex);
  I("Cr12", 12); I("Hi12", -60); I("Sh12", 22); I("Wh12", -12); I("Bk12", -22);
  I("Cl12", 10); I("Dhze", 5); I("Vibr", 6); I("Strt", -14); I("Temp", -4);
  I("LNR ", 30); I("CNR ", 60);
  executeAction(stringIDToTypeID("Adobe Camera Raw Filter"), d, DialogModes.NO);
}
function cineOne(path, outPath, opts) {
  opts = opts || {};
  var doc = app.open(new File(path));
  var m0 = meanLum(doc);
  var target = m0 >= 40 ? m0 * 0.92 : Math.max(24, Math.min(42, m0 * 1.5));
  var ex = Math.max(-0.6, Math.min(3, Math.log(target / Math.max(m0, 1)) / Math.LN2 * 0.9));
  acrCine(ex);
  var L = doc.activeLayer;
  // muted greens/yellows (foliage and sodium spill read less "snapshot")
  var hs = function (idx, sat) {
    var d = new ActionDescriptor(), l = new ActionList(), a = new ActionDescriptor();
    a.putInteger(charIDToTypeID("LclR"), idx); a.putInteger(charIDToTypeID("BgnR"), 0); a.putInteger(charIDToTypeID("BgnS"), 0);
    a.putInteger(charIDToTypeID("EndS"), 0); a.putInteger(charIDToTypeID("EndR"), 0);
    a.putInteger(charIDToTypeID("H   "), 0); a.putInteger(charIDToTypeID("Strt"), sat); a.putInteger(charIDToTypeID("Lght"), 0);
    l.putObject(charIDToTypeID("Hst2"), a); d.putList(charIDToTypeID("Adjs"), l);
    d.putBoolean(charIDToTypeID("Clrz"), false);
    executeAction(charIDToTypeID("HStr"), d, DialogModes.NO);
  };
  try { hs(3, -35); hs(2, -15); } catch (e) {}
  // split tone + matte curve
  L.adjustColorBalance([-12, -2, 10], [3, 0, -4], [9, 2, -10], true);
  L.adjustCurves([[0, 14], [40, 38], [128, 126], [210, 212], [255, 246]]);
  // soft vignette
  var W = doc.width.as("px"), H = doc.height.as("px");
  doc.selection.select([[W * .08, H * .08], [W * .92, H * .08], [W * .92, H * .92], [W * .08, H * .92]], SelectionType.REPLACE, Math.round(Math.min(W, H) * .22), true);
  doc.selection.invert();
  L.adjustCurves([[0, 0], [128, 104], [255, 228]]);
  doc.selection.deselect();
  // fine monochrome grain, like film
  L.applyAddNoise(1.6, NoiseDistribution.GAUSSIAN, true);
  if (opts.wide) {
    var ch = W / 2.39, cy = (opts.cy == null ? .5 : opts.cy) * H;
    var top = Math.max(0, Math.min(H - ch, cy - ch / 2));
    doc.crop([0, top, W, top + ch]);
  }
  var f = new File(outPath); f.parent.create();
  var o = new JPEGSaveOptions(); o.quality = 11; o.embedColorProfile = true;
  doc.saveAs(f, o, true, Extension.LOWERCASE);
  doc.close(SaveOptions.DONOTSAVECHANGES);
  return { file: path.split("/").pop(), before: Math.round(m0), ex: Math.round(ex * 100) / 100 };
}
