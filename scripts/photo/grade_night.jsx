// Night-walk photo grade (Photoshop ExtendScript, run through the Photoshop MCP).
// For each JPG: Camera Raw Filter with an exposure chosen from the photo's own brightness,
// then one shared warm-night look (lifted shadows, held highlights, noise reduction, warm mids
// with slightly teal shadows). Writes a full-size JPEG copy; originals are never touched.
// Call gradeBatch(["/abs/in.jpg", ...], "/abs/out/root", "/abs/in/root").
function meanLum(doc) { var h = doc.histogram, s = 0, c = 0; for (var i = 0; i < 256; i++) { s += i * h[i]; c += h[i]; } return s / c; }
function acr(ex) {
  var d = new ActionDescriptor(), I = function (k, v) { d.putInteger(charIDToTypeID(k), v); };
  d.putDouble(charIDToTypeID("Ex12"), ex);
  I("Hi12", -45); I("Sh12", 38); I("Wh12", 8); I("Bk12", -16);
  I("Cl12", 12); I("Dhze", 6); I("Vibr", 18); I("Strt", -4); I("Temp", 6);
  I("LNR ", 45); I("CNR ", 55);
  executeAction(stringIDToTypeID("Adobe Camera Raw Filter"), d, DialogModes.NO);
}
function gradeOne(path, outPath) {
  var doc = app.open(new File(path));
  var m0 = meanLum(doc);
  var target = m0 >= 42 ? m0 : Math.max(28, Math.min(48, m0 * 1.5)); // bright shots keep their level
  var ex = Math.max(-0.4, Math.min(2.4, Math.log(target / Math.max(m0, 1)) / Math.LN2 * 0.9));
  acr(ex);
  var m1 = meanLum(doc);
  if (Math.abs(m1 - target) / target > 0.18) { // one correction pass
    var ex2 = Math.max(-0.6, Math.min(3.0, ex + Math.log(target / Math.max(m1, 1)) / Math.LN2 * 0.8));
    doc.activeHistoryState = doc.historyStates[0];
    acr(ex2); ex = ex2; m1 = meanLum(doc);
  }
  // split tone: a touch of teal in the shadows, warm sodium glow in the highlights
  doc.activeLayer.adjustColorBalance([-5, 0, 6], [2, 0, -3], [5, 1, -6], true);
  var f = new File(outPath); f.parent.create();
  var o = new JPEGSaveOptions(); o.quality = 11; o.embedColorProfile = true;
  doc.saveAs(f, o, true, Extension.LOWERCASE);
  doc.close(SaveOptions.DONOTSAVECHANGES);
  return { file: path.split("/").pop(), before: Math.round(m0), after: Math.round(m1), ex: Math.round(ex * 100) / 100 };
}
function gradeBatch(paths, outRoot, inRoot) {
  var res = [];
  for (var i = 0; i < paths.length; i++) {
    try { res.push(gradeOne(paths[i], outRoot + paths[i].substring(inRoot.length))); }
    catch (e) { res.push({ file: paths[i], err: String(e) }); }
  }
  return res;
}
