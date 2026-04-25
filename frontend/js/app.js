"use strict";

/* ════════════════════════════════════════════════════════════════
   SignifyFace — Frontend Application
   Auto-detects backend port (5000 / 5001 / 5002 / 5003)
   so it works even when macOS AirPlay occupies port 5000.
   ════════════════════════════════════════════════════════════════ */

var API          = "";          // set by initAPI()
var API_READY    = false;
var liveModel    = "svm";
var uploadModel  = "svm";
var selectedFile = null;
var cameraStream = null;
var liveRunning  = false;
var pendingFrame = false;
var frameCount   = 0, lastFpsT = 0, lastSendT = 0;
var tlHistory    = [], histItems = [];

var ECOL = {
  happy:"#EF9F27", anger:"#e24b4a", disgust:"#4ecb82",
  fear:"#8B7FDD", surprise:"#D85A30", sadness:"#378ADD",
  contempt:"#c05577", neutral:"#9E9E9E"
};
var EMETA = {
  happy:   {emoji:"😊",role:"Positive affirmation / completed action",   cues:["bilateral lip pull","cheek raise","eye crinkle"]},
  anger:   {emoji:"😠",role:"Intensifier / negative amplifier",           cues:["brow furrow","lip tightening","nasal flare"]},
  disgust: {emoji:"🤢",role:"Quality negation / rejection marker",        cues:["nose wrinkle","upper lip raise","lowered brows"]},
  fear:    {emoji:"😨",role:"Conditional / urgency marker",               cues:["raised brows bilateral","wide eyes","open mouth"]},
  surprise:{emoji:"😲",role:"Rhetorical question / exclamation",          cues:["high brow raise","jaw drop","wide eyes"]},
  sadness: {emoji:"😢",role:"Lament / sympathy marker",                   cues:["inner brow raised","lip corners down","chin"]},
  contempt:{emoji:"😒",role:"Proposition negation / dismissal",           cues:["unilateral lip pull","asymmetric cheek raise"]},
  neutral: {emoji:"😐",role:"Topic marker / neutral statement",           cues:["relaxed face","no muscle tension","resting expression"]}
};

/* ════════════════════════════════════════════════════════════════
   AUTO PORT DETECTION
   Tries ports 5000 → 5001 → 5002 → 5003 in sequence.
   ════════════════════════════════════════════════════════════════ */
var CANDIDATE_PORTS = [5000, 5001, 5002, 5003];

function tryPort(port, cb) {
  fetch("http://localhost:" + port + "/api/health", {
    method: "GET",
    signal: AbortSignal.timeout(1500)
  })
  .then(function(r){ return r.json(); })
  .then(function(d){
    if (d.ok) cb(port);
    else cb(null);
  })
  .catch(function(){ cb(null); });
}

function initAPI(onReady) {
  var idx = 0;
  function tryNext() {
    if (idx >= CANDIDATE_PORTS.length) {
      setStatus("off", "Server offline — run python3 app.py");
      return;
    }
    var port = CANDIDATE_PORTS[idx++];
    tryPort(port, function(found) {
      if (found) {
        API = "http://localhost:" + found + "/api";
        API_READY = true;
        setStatus("on", "Server online (" + found + ")");
        if (onReady) onReady();
      } else {
        tryNext();
      }
    });
  }
  tryNext();
}

function setStatus(state, msg) {
  var dot   = document.getElementById("sdot");
  var txt   = document.getElementById("stext");
  var dotSb = document.getElementById("sdot-sb");
  var txtSb = document.getElementById("stext-sb");
  if (dot)   dot.className   = "sdot "    + state;
  if (dotSb) dotSb.className = "sdot-sb " + state;
  if (txt)   txt.textContent  = msg;
  if (txtSb) txtSb.textContent = msg;
}

function checkHealth() {
  if (!API_READY) { initAPI(null); return; }
  fetch(API + "/health")
    .then(function(r){ return r.json(); })
    .then(function(d){
      setStatus(d.ok ? "on" : "off", d.ok ? "Server online" : "Server offline");
    })
    .catch(function(){
      API_READY = false;
      setStatus("off", "Server offline");
      setTimeout(function(){ initAPI(null); }, 3000);
    });
}


/* ════════════════════════════════════════════════════════════════
   PANELS — sync header nav + sidebar nav
   ════════════════════════════════════════════════════════════════ */
function showPanel(id, btn, pairedId) {
  document.querySelectorAll(".panel").forEach(function(p){ p.classList.add("hidden"); });
  document.querySelectorAll(".nb, .hnb").forEach(function(b){ b.classList.remove("active"); });
  var p = document.getElementById("panel-" + id);
  if (p) p.classList.remove("hidden");
  if (btn) btn.classList.add("active");
  if (pairedId) {
    var paired = document.getElementById(pairedId);
    if (paired) paired.classList.add("active");
  }
  if (id === "dash") loadDash();
}


/* ════════════════════════════════════════════════════════════════
   MODEL SELECTION
   ════════════════════════════════════════════════════════════════ */
function setLM(m, btn) {
  liveModel = m;
  document.querySelectorAll(".mtab").forEach(function(b){ b.classList.remove("active"); });
  btn.classList.add("active");
}
function setUM(m, btn) {
  uploadModel = m;
  document.querySelectorAll(".msel").forEach(function(b){ b.classList.remove("active"); });
  btn.classList.add("active");
}


/* ════════════════════════════════════════════════════════════════
   LIVE CAMERA
   ════════════════════════════════════════════════════════════════ */
function startCam() {
  if (!API_READY) {
    alert("Server is not running.\nPlease start the backend first:\n\n  python3 app.py");
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    alert("Camera API not available.\nUse Chrome/Firefox at http://localhost:3000 (not file://).");
    return;
  }
  navigator.mediaDevices.getUserMedia({
    video:{width:{ideal:640}, height:{ideal:480}, facingMode:"user"}
  })
  .then(function(stream){
    cameraStream = stream;
    var v = document.getElementById("cam-video");
    v.srcObject = stream; v.play();
    document.getElementById("cam-overlay").style.display = "none";
    document.getElementById("cam-bar").classList.remove("hidden");
    document.getElementById("start-btn").disabled = true;
    document.getElementById("stop-btn").disabled  = false;
    document.getElementById("snap-btn").disabled  = false;
    liveRunning = true;
    requestAnimationFrame(liveLoop);
  })
  .catch(function(e){
    alert("Camera access denied.\n" + e.message +
          "\n\nCamera requires http://localhost (not file://).");
  });
}

function stopCam() {
  liveRunning = false;
  if (cameraStream) {
    cameraStream.getTracks().forEach(function(t){ t.stop(); });
    cameraStream = null;
  }
  document.getElementById("cam-overlay").style.display = "flex";
  document.getElementById("cam-bar").classList.add("hidden");
  document.getElementById("start-btn").disabled = false;
  document.getElementById("stop-btn").disabled  = true;
  document.getElementById("snap-btn").disabled  = true;
}

function liveLoop(ts) {
  if (!liveRunning) return;
  requestAnimationFrame(liveLoop);

  frameCount++;
  if (ts - lastFpsT >= 1000) {
    document.getElementById("cam-fps").textContent = frameCount + " fps";
    frameCount = 0; lastFpsT = ts;
  }

  var video = document.getElementById("cam-video");
  if (video.readyState < 2) return;

  var canvas = document.getElementById("cam-canvas");
  var ctx    = canvas.getContext("2d");
  canvas.width  = video.videoWidth  || 640;
  canvas.height = video.videoHeight || 480;
  ctx.drawImage(video, 0, 0);

  if (pendingFrame || ts - lastSendT < 200) return;
  lastSendT = ts; pendingFrame = true;

  var b64 = canvas.toDataURL("image/jpeg", 0.72);
  var t0  = performance.now();

  fetch(API + "/predict/frame", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({frame: b64, model: liveModel})
  })
  .then(function(r){ return r.json(); })
  .then(function(d){
    document.getElementById("cam-ms").textContent =
      Math.round(performance.now() - t0) + " ms";
    if (!d.ok) return;
    updateLive(d);
    if (d.annotated_b64) {
      var img = new Image();
      img.onload = function(){
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = "data:image/png;base64," + d.annotated_b64;
    }
  })
  .catch(function(){})
  .finally(function(){ pendingFrame = false; });
}

function updateLive(data) {
  var cls   = data.prediction.predicted_class;
  var conf  = data.prediction.confidence;
  var probs = data.prediction.probabilities;
  var meta  = EMETA[cls] || {emoji:"?", role:"", cues:[]};
  var color = ECOL[cls]  || "#c9a97b";

  document.getElementById("r-emoji").textContent = meta.emoji;
  document.getElementById("r-cls").textContent   = cls;
  document.getElementById("r-cls").style.color   = color;
  document.getElementById("r-role").textContent  = meta.role;

  var cpct = Math.round(conf * 100);
  var cf   = document.getElementById("r-conf");
  cf.style.width      = cpct + "%";
  cf.style.background = color;
  document.getElementById("r-pct").textContent = cpct + "% confidence";

  var sorted = Object.keys(probs)
    .map(function(k){ return [k, probs[k]]; })
    .sort(function(a, b){ return b[1] - a[1]; });

  var pbHtml = "";
  sorted.forEach(function(item){
    var c   = item[0], p = item[1];
    var pct = Math.round(p * 100);
    var col = ECOL[c] || "#999";
    pbHtml += '<div class="pr"><span class="pr-l">' + c + '</span>'
      + '<div class="pr-t"><div class="pr-f" style="width:' + Math.max(pct,1)
      + '%;background:' + col + '44;border-left:2px solid ' + col + '">'
      + '<span style="color:' + col + '">' + pct + '%</span></div></div></div>';
  });
  document.getElementById("r-proba").innerHTML = pbHtml;

  var cueHtml = "";
  (meta.cues || []).forEach(function(c){
    cueHtml += '<span class="cue">' + c + '</span>';
  });
  document.getElementById("r-cues").innerHTML = cueHtml;

  if (data.face_b64)
    document.getElementById("vw-face").src  = "data:image/png;base64," + data.face_b64;
  if (data.edge_b64)
    document.getElementById("vw-edge").src  = "data:image/png;base64," + data.edge_b64;
  if (data.annotated_b64)
    document.getElementById("vw-annot").src = "data:image/png;base64," + data.annotated_b64;

  tlHistory.push({cls: cls, conf: cpct, color: color});
  if (tlHistory.length > 60) tlHistory.shift();
  drawTimeline();

  if (tlHistory.length % 8 === 0) {
    histItems.unshift({emoji: meta.emoji, cls: cls, conf: cpct});
    if (histItems.length > 10) histItems.pop();
    var sHtml = "";
    histItems.forEach(function(h){
      sHtml += '<div class="hi"><div class="hi-e">' + h.emoji + '</div>'
        + '<div class="hi-c">' + h.cls + '</div>'
        + '<div class="hi-p">' + h.conf + '%</div></div>';
    });
    document.getElementById("hist-row").innerHTML = sHtml;
  }
}

function drawTimeline() {
  var c = document.getElementById("tl-canvas");
  if (!c) return;
  var W = c.offsetWidth || 400;
  c.width = W; c.height = 52;
  var ctx = c.getContext("2d");
  ctx.fillStyle = "#181a1d";
  ctx.fillRect(0, 0, W, 52);
  if (!tlHistory.length) return;
  var step = W / 60;
  tlHistory.forEach(function(item, i){
    var x = i * step + step / 2;
    var r = 2 + item.conf / 100 * 5;
    ctx.beginPath();
    ctx.arc(x, 26, r, 0, Math.PI * 2);
    ctx.fillStyle = item.color + "cc";
    ctx.fill();
  });
  var last = tlHistory[tlHistory.length - 1];
  ctx.fillStyle = last.color;
  ctx.font      = "bold 10px 'JetBrains Mono'";
  ctx.fillText(last.cls, W - 66, 48);
}

function snapFrame() {
  if (!API_READY) { alert("Server not running."); return; }
  var canvas = document.getElementById("cam-canvas");
  var b64    = canvas.toDataURL("image/jpeg", 0.9);
  fetch(API + "/predict/frame", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({frame: b64, model: liveModel})
  })
  .then(function(r){ return r.json(); })
  .then(function(d){ if (d.ok) showSnap(d); })
  .catch(function(){});
}

function showSnap(data) {
  var cls   = data.prediction.predicted_class;
  var conf  = data.prediction.confidence;
  var meta  = EMETA[cls] || {emoji:"?", role:"", cues:[]};
  var color = ECOL[cls]  || "#c9a97b";

  if (data.face_b64)
    document.getElementById("sm-face").src  = "data:image/png;base64," + data.face_b64;
  if (data.edge_b64)
    document.getElementById("sm-edge").src  = "data:image/png;base64," + data.edge_b64;
  if (data.annotated_b64)
    document.getElementById("sm-annot").src = "data:image/png;base64," + data.annotated_b64;

  var sorted = Object.keys(data.prediction.probabilities)
    .map(function(k){ return [k, data.prediction.probabilities[k]]; })
    .sort(function(a, b){ return b[1] - a[1]; });

  var pbH = "";
  sorted.slice(0, 5).forEach(function(item){
    var c   = item[0], p = item[1];
    var pct = Math.round(p * 100);
    var col = ECOL[c] || "#999";
    pbH += '<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">'
      + '<span style="font-family:var(--mono);font-size:9px;color:var(--muted);width:62px;text-align:right">' + c + '</span>'
      + '<div style="flex:1;height:12px;background:var(--bg4);border-radius:3px;overflow:hidden">'
      + '<div style="width:' + pct + '%;height:100%;background:' + col
      + '55;border-left:2px solid ' + col + '"></div></div>'
      + '<span style="font-family:var(--mono);font-size:9px;color:' + col + '">' + pct + '%</span></div>';
  });
  var cH = "";
  (meta.cues || []).forEach(function(c){
    cH += '<span class="cue">' + c + '</span> ';
  });

  document.getElementById("sm-result").innerHTML =
    '<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">'
    + '<span style="font-size:28px">' + meta.emoji + '</span>'
    + '<div><div style="font-family:var(--display);font-size:16px;font-weight:700;color:'
    + color + ';text-transform:capitalize">' + cls + '</div>'
    + '<div style="font-size:11px;color:var(--muted)">' + meta.role + '</div>'
    + '<div style="font-family:var(--mono);font-size:10px;color:var(--gold);margin-top:2px">'
    + Math.round(conf * 100) + '% confidence</div>'
    + '</div></div>' + pbH
    + '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:8px">' + cH + '</div>';

  document.getElementById("snap-modal").classList.remove("hidden");
}

function closeSnap() {
  document.getElementById("snap-modal").classList.add("hidden");
}


/* ════════════════════════════════════════════════════════════════
   PHOTO UPLOAD
   ════════════════════════════════════════════════════════════════ */
function initDrop() {
  var zone  = document.getElementById("dropzone");
  var input = document.getElementById("file-inp");
  zone.addEventListener("click", function(){ input.click(); });
  input.addEventListener("change", function(e){
    if (e.target.files && e.target.files[0]) setFile(e.target.files[0]);
  });
  zone.addEventListener("dragover",  function(e){
    e.preventDefault(); zone.classList.add("dov");
  });
  zone.addEventListener("dragleave", function(){
    zone.classList.remove("dov");
  });
  zone.addEventListener("drop", function(e){
    e.preventDefault(); zone.classList.remove("dov");
    var f = e.dataTransfer.files[0];
    if (f && f.type.startsWith("image/")) setFile(f);
  });
}

function setFile(file) {
  selectedFile = file;
  var reader = new FileReader();
  reader.onload = function(e){
    var img = document.getElementById("prev-img");
    img.src = e.target.result;
    img.style.display = "block";
    document.getElementById("drop-inner").style.display = "none";
  };
  reader.readAsDataURL(file);
  document.getElementById("up-results").classList.add("hidden");
}

function doUpload() {
  if (!API_READY) {
    alert("Server is not running.\nPlease start the backend:\n\n  python3 app.py");
    return;
  }
  if (!selectedFile) { alert("Please select an image first."); return; }

  var btn   = document.getElementById("pred-btn");
  var ov    = document.getElementById("up-load");
  var steps = [0, 1, 2, 3].map(function(i){
    return document.getElementById("ls" + i);
  });

  btn.disabled = true;
  ov.classList.remove("hidden");
  steps.forEach(function(s){ s.className = "ldstep"; });
  steps[0].classList.add("active");

  var si    = 0;
  var timer = setInterval(function(){
    if (si < steps.length - 1) {
      steps[si].classList.remove("active");
      steps[si].classList.add("done");
      si++;
      steps[si].classList.add("active");
    }
  }, 450);

  var fd = new FormData();
  fd.append("file",  selectedFile);
  fd.append("model", uploadModel);

  fetch(API + "/predict", {method: "POST", body: fd})
    .then(function(r){ return r.json(); })
    .then(function(d){
      clearInterval(timer);
      steps.forEach(function(s){
        s.classList.remove("active"); s.classList.add("done");
      });
      if (!d.ok) throw new Error(d.error || "Prediction failed");
      setTimeout(function(){
        ov.classList.add("hidden");
        renderUpload(d);
      }, 180);
    })
    .catch(function(e){
      clearInterval(timer);
      ov.classList.add("hidden");
      alert("Error: " + e.message);
    })
    .finally(function(){ btn.disabled = false; });
}

function renderUpload(data) {
  var cls   = data.prediction.predicted_class;
  var conf  = data.prediction.confidence;
  var probs = data.prediction.probabilities;
  var feats = data.features;
  var meta  = EMETA[cls] || {emoji:"?", role:"", cues:[]};
  var color = ECOL[cls]  || "#c9a97b";

  document.getElementById("u-emoji").textContent = meta.emoji;
  document.getElementById("u-cls").textContent   = cls;
  document.getElementById("u-cls").style.color   = color;
  document.getElementById("u-role").textContent  = meta.role;

  var cp = Math.round(conf * 100);
  var cb = document.getElementById("u-cbar");
  cb.style.background = color; cb.style.width = "0%";
  setTimeout(function(){ cb.style.width = cp + "%"; }, 60);
  document.getElementById("u-pct").textContent = cp + "% confidence";

  var cH = "";
  (meta.cues || []).forEach(function(c){
    cH += '<span class="cue">' + c + '</span>';
  });
  document.getElementById("u-cues").innerHTML = cH;

  if (data.face_b64)
    document.getElementById("u-face").src  = "data:image/png;base64," + data.face_b64;
  if (data.edge_b64)
    document.getElementById("u-edge").src  = "data:image/png;base64," + data.edge_b64;
  if (data.annotated_b64)
    document.getElementById("u-annot").src = "data:image/png;base64," + data.annotated_b64;
  document.getElementById("u-tag").textContent =
    "Model: " + data.model_used +
    " · " + (data.face_found ? "Face detected" : "Full image used") +
    " · " + data.elapsed_ms + " ms";

  var sorted = Object.keys(probs)
    .map(function(k){ return [k, probs[k]]; })
    .sort(function(a, b){ return b[1] - a[1]; });

  var pbH = "";
  sorted.forEach(function(item){
    var c   = item[0], p = item[1];
    var pct = Math.round(p * 100);
    var col = ECOL[c] || "#999";
    pbH += '<div class="pr" style="margin-bottom:5px">'
      + '<span class="pr-l">' + c + '</span>'
      + '<div class="pr-t" style="height:15px"><div class="pr-f" style="width:'
      + Math.max(pct, 1) + '%;background:' + col + '44;border-left:2px solid ' + col + '">'
      + '<span style="color:' + col + '">' + pct + '%</span></div></div></div>';
  });
  document.getElementById("u-proba").innerHTML = pbH;

  var FC = {
    HOG:"#378ADD", LBP:"#4ecb82", "Canny Edges":"#D85A30",
    "Sobel Gradients":"#8B7FDD", "Template Match":"#EF9F27", "Region Stats":"#c05577"
  };
  var fH = "";
  Object.keys(feats).forEach(function(k){
    var v = feats[k]; var col = FC[k] || "var(--gold)";
    var stat = "";
    if (v.mean !== undefined)
      stat = "mean=" + v.mean.toFixed(3) + "  std=" + v.std.toFixed(3);
    else if (v.scores)
      stat = v.scores.map(function(s){ return s.toFixed(2); }).join("  ");
    else if (v.per_band)
      stat = v.per_band.map(function(s){ return s.toFixed(2); }).join("  ");
    fH += '<div class="feat-row"><div>'
      + '<div class="feat-name" style="color:' + col + '">' + k + '</div>'
      + '<div class="feat-stat">' + stat + '</div>'
      + '</div><div class="feat-dim">' + v.dims + 'd</div></div>';
  });
  document.getElementById("u-feats").innerHTML = fH;

  var sec = document.getElementById("up-results");
  sec.classList.remove("hidden");
  sec.scrollIntoView({behavior: "smooth", block: "start"});
}


/* ════════════════════════════════════════════════════════════════
   DASHBOARD
   ════════════════════════════════════════════════════════════════ */
var DIST = {
  anger:8396, contempt:2961, disgust:3319, fear:8422,
  happy:14378, neutral:11324, sadness:10892, surprise:8456
};

function loadDash() {
  var maxD = 0;
  Object.values(DIST).forEach(function(v){ if (v > maxD) maxD = v; });
  var sorted = Object.keys(DIST)
    .map(function(k){ return [k, DIST[k]]; })
    .sort(function(a, b){ return b[1] - a[1]; });

  var dH = "";
  sorted.forEach(function(item){
    var e   = item[0], c = item[1];
    var pct = Math.round(c / maxD * 100);
    var col = ECOL[e] || "#999";
    dH += '<div class="dbar-row"><span class="dbar-l">' + e + '</span>'
      + '<div class="dbar-t"><div class="dbar-f" data-pct="' + pct
      + '" style="background:' + col + '33;border-left:2px solid ' + col + '">'
      + '<span style="color:' + col + '">' + c.toLocaleString() + '</span></div></div></div>';
  });
  document.getElementById("db-dist").innerHTML = dH;
  setTimeout(function(){
    document.querySelectorAll(".dbar-f").forEach(function(el){
      el.style.width = el.getAttribute("data-pct") + "%";
    });
  }, 120);

  document.getElementById("db-cmp").innerHTML = '<table class="cmp-t">'
    + '<tr><th>Metric</th><th>SVM</th><th>RF</th></tr>'
    + '<tr><td>Test Acc</td><td>55.0%</td><td>50.3%</td></tr>'
    + '<tr><td>CV Mean</td><td>54.1%</td><td>48.9%</td></tr>'
    + '<tr><td>Classes</td><td colspan="2">8 classes</td></tr>'
    + '<tr><td>Samples</td><td colspan="2">3,645 (clean)</td></tr>'
    + '<tr><td>Dataset</td><td colspan="2">ISL + color JPG</td></tr>'
    + '</table>';

  if (!API_READY) return;
  fetch(API + "/metrics")
    .then(function(r){ return r.json(); })
    .then(function(d){
      if (!d.ok || !d.metrics) return;
      var svm = d.metrics.SVM || d.metrics.svm;
      if (svm) {
        document.getElementById("db-acc").textContent  =
          (svm.cv_mean * 100).toFixed(1) + "%";
        document.getElementById("db-time").textContent =
          (svm.train_time || "2.3") + "s";
        if (svm.confusion_matrix) buildCM(svm.confusion_matrix);
      }
    })
    .catch(function(){});
}

function buildCM(cm) {
  var labels = ["anger","contempt","disgust","fear","happy","neutral","sadness","surprise"];
  var maxV   = 0;
  cm.forEach(function(row){
    row.forEach(function(v){ if (v > maxV) maxV = v; });
  });
  var h = '<table class="cm-t"><thead><tr><th></th>';
  labels.forEach(function(l){ h += '<th>' + l.slice(0, 4) + '</th>'; });
  h += '</tr></thead><tbody>';
  cm.forEach(function(row, i){
    h += '<tr><td class="rl">' + labels[i].slice(0, 4) + '</td>';
    row.forEach(function(v){
      var col = ECOL[labels[i]] || "#999";
      var a   = maxV > 0 ? v / maxV * 0.65 : 0;
      var bg  = v > 0 ? hAlpha(col, a) : "transparent";
      h += '<td style="background:' + bg + ';color:'
        + (v > 0 ? col : "var(--hint)") + '">' + v + '</td>';
    });
    h += '</tr>';
  });
  document.getElementById("db-cm").innerHTML = h + '</tbody></table>';
}

function hAlpha(hex, a) {
  var h = hex.replace("#", "");
  return "rgba("
    + parseInt(h.slice(0, 2), 16) + ","
    + parseInt(h.slice(2, 4), 16) + ","
    + parseInt(h.slice(4, 6), 16) + "," + a + ")";
}


/* ════════════════════════════════════════════════════════════════
   CV PIPELINE
   ════════════════════════════════════════════════════════════════ */
var PIPE = [
  {t:"Image Input",                 tech:"PNG · JPG · JPEG · BMP · WebP",
   w:"Any standard image up to 10 MB. Variable resolution and lighting handled by the pipeline."},
  {t:"Grayscale Conversion",        tech:"cv2.IMREAD_GRAYSCALE",
   w:"Expressions are defined by shape and texture, not colour. Grayscale reduces data 3x and removes irrelevant colour information."},
  {t:"Haar Cascade Face Detection", tech:"Viola-Jones · scaleFactor=1.1 · minNeighbors=4",
   w:"Classical face detector. Runs under 5ms on CPU. Falls back to full image if no face found."},
  {t:"Crop and Resize to 96×96",    tech:"cv2.resize",
   w:"Standardises all face ROIs. 96×96 resolves a brow furrow (~10px) while keeping HOG computation tractable."},
  {t:"CLAHE Enhancement",           tech:"clipLimit=2.0 · tileGridSize=(8,8)",
   w:"Adaptive histogram equalisation per 8×8 tile. Normalises indoor ISL recording conditions."},
  {t:"HOG Features",                tech:"9 orientations · 8×8 cells · L2-Hys · ~4356 dims",
   w:"Primary feature. Captures gradient structure of facial Action Units."},
  {t:"LBP Histogram",               tech:"P=8 R=1 uniform mapping · 10 dims",
   w:"Encodes micro-texture. Cheek puffing and brow wrinkles appear as high-frequency LBP patterns."},
  {t:"Canny Edge Density",          tech:"threshold 50/150 · 6 dims",
   w:"Edge concentration per facial band: brow / eye / mouth."},
  {t:"Sobel Gradient Statistics",   tech:"X+Y magnitude mean+std per band · 6 dims",
   w:"Captures smooth intensity ramps — puffed cheeks, raised brows."},
  {t:"Template Matching",           tech:"Gaussian blob TM_CCOEFF_NORMED · 3 dims",
   w:"Detects smooth raised regions that edge methods miss."},
  {t:"Region Pixel Statistics",     tech:"mean + std + skewness × 5 regions · 15 dims",
   w:"Skewness detects asymmetric expressions — contempt has unilateral lip pull."},
  {t:"StandardScaler",              tech:"Zero mean, unit variance",
   w:"Normalises each feature dimension before PCA."},
  {t:"PCA Reduction",               tech:"4396 → 100 components · ~95% variance retained",
   w:"Removes redundant HOG dimensions and makes RBF kernel distance meaningful."},
  {t:"SVM Classification",          tech:"RBF kernel · C=10 · gamma=scale · probability=True",
   w:"Maximum-margin classifier. Platt scaling provides calibrated confidence for all 8 classes."}
];

function buildPipeline() {
  var wrap = document.getElementById("pipe-list");
  var html = "";
  PIPE.forEach(function(s, i){
    var num = (i + 1 < 10 ? "0" : "") + (i + 1);
    html += '<div class="pipe-step">'
      + '<div class="ps-num">' + num + '</div>'
      + '<div><div class="ps-title">' + s.t + '</div>'
      + '<span class="ps-tech">' + s.tech + '</span>'
      + '<div class="ps-why">' + s.w + '</div>'
      + '</div></div>';
  });
  wrap.innerHTML = html;
}


/* ════════════════════════════════════════════════════════════════
   ISL CONTEXT
   ════════════════════════════════════════════════════════════════ */
var ISL = [
  {e:"😊",n:"Happy",   c:"#EF9F27",role:"Positive affirmation / completed action",
   desc:"Accompanies signs for positive states and agreements. Bilateral lip corner pull with cheek raise signals genuine positive affect.",
   tags:["bilateral lip pull","cheek raise","eye crinkle (AU6)"]},
  {e:"😠",n:"Anger",   c:"#e24b4a",role:"Intensifier / negative amplifier",
   desc:"Grammatical intensifier — amplifies the severity of a co-articulated sign. Brow furrow (AU4) is the primary ISL cue.",
   tags:["brow furrow (AU4)","lip tightening","nasal flare"]},
  {e:"🤢",n:"Disgust", c:"#4ecb82",role:"Quality negation / rejection marker",
   desc:"Marks something as unacceptable or poor quality. Bilateral nose wrinkle distinguishes it from contempt.",
   tags:["nose wrinkle (AU9)","upper lip raise","lowered brows"]},
  {e:"😨",n:"Fear",    c:"#8B7FDD",role:"Conditional sentence marker / urgency",
   desc:"Raised brows (bilateral) plus wide eyes signals conditional propositions and urgency in imperatives.",
   tags:["raised brows bilateral","wide eyes","open mouth"]},
  {e:"😲",n:"Surprise",c:"#D85A30",role:"Rhetorical question / exclamation type",
   desc:"Very high brow raise plus jaw drop marks rhetorical yes/no questions and exclamation sentences.",
   tags:["high brow raise (AU1+2)","jaw drop (AU27)","wide eyes"]},
  {e:"😢",n:"Sadness", c:"#378ADD",role:"Lament / sympathy / negative outcome",
   desc:"Inner brow raised (AU1) plus lip corners down marks lament and sympathy at clause boundaries.",
   tags:["inner brow raised (AU1)","lip corners down","chin movement"]},
  {e:"😒",n:"Contempt",c:"#c05577",role:"Proposition negation / dismissal",
   desc:"The unilateral lip corner pull — the only asymmetric human expression. Signals rejection of a whole proposition.",
   tags:["unilateral lip pull (AU14)","asymmetric AU12","one-sided cheek raise"]},
  {e:"😐",n:"Neutral", c:"#9E9E9E",role:"Topic marker / neutral statement",
   desc:"A relaxed, expressionless face with no muscle tension. In ISL, marks the start of a neutral statement or topic introduction.",
   tags:["relaxed face","no muscle tension","resting expression"]}
];

function buildISL() {
  var grid = document.getElementById("isl-grid");
  var html = "";
  ISL.forEach(function(m){
    var tH = "";
    m.tags.forEach(function(t){ tH += '<span class="it">' + t + '</span>'; });
    html += '<div class="ic"><div class="ic-e">' + m.e + '</div>'
      + '<div class="ic-n" style="color:' + m.c + '">' + m.n + '</div>'
      + '<span class="ic-r" style="background:' + m.c + '18;color:' + m.c
      + ';border:1px solid ' + m.c + '33">' + m.role + '</span>'
      + '<p class="ic-d">' + m.desc + '</p>'
      + '<div class="ic-tags">' + tH + '</div></div>';
  });
  grid.innerHTML = html;
}


/* ════════════════════════════════════════════════════════════════
   INIT
   ════════════════════════════════════════════════════════════════ */
document.addEventListener("DOMContentLoaded", function(){
  buildPipeline();
  buildISL();
  initDrop();

  // Auto-detect API port on load
  setStatus("", "Connecting…");
  initAPI(null);

  // Re-check every 15 seconds
  setInterval(checkHealth, 15000);
});
