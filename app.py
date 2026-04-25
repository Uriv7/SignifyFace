"""
SignifyFace -- Flask Backend
Run: python3 app.py
     python3 app.py --port 5001
"""
import os, sys, json, base64, time, logging, traceback, argparse, socket

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)

from flask import Flask, request, jsonify
import cv2, numpy as np

from src.preprocessing.face_detector import preprocess
from src.features.feature_extractor  import extract_all, extract_breakdown
from src.model.predictor             import predict, get_predictor, ISL_META
from src.utils.visualizer            import annotate_frame, make_edge_vis

app = Flask(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger(__name__)

MODELS_DIR   = os.path.join(ROOT, "outputs", "models")
ALLOWED      = {".png", ".jpg", ".jpeg", ".bmp", ".webp"}
_active_port = 5000

@app.after_request
def cors(r):
    r.headers["Access-Control-Allow-Origin"]  = "*"
    r.headers["Access-Control-Allow-Headers"] = "Content-Type"
    r.headers["Access-Control-Allow-Methods"] = "GET,POST,OPTIONS"
    return r

@app.route("/api/<path:p>", methods=["OPTIONS"])
def opt(p): return "", 204

def _err(msg, code=400):
    return jsonify({"ok": False, "error": msg}), code

def _encode(img_bgr):
    _, buf = cv2.imencode(".png", img_bgr)
    return base64.b64encode(buf).decode()

def _run(raw_bytes, model_name, full_breakdown=True):
    t0 = time.perf_counter()
    prep = preprocess(raw_bytes, mode="bytes")
    face, face_u8 = prep["face"], prep["face_uint8"]
    bbox, gray    = prep["bbox"],  prep["gray_orig"]
    feats   = extract_all(face)
    result  = predict(feats, model=model_name)
    bd      = extract_breakdown(face) if full_breakdown else {}
    elapsed = round((time.perf_counter() - t0) * 1000, 1)
    color   = result["meta"].get("color", "#c9a97b")
    annotated = annotate_frame(gray, bbox, result["predicted_class"],
                               result["confidence"], color)
    ah, aw = annotated.shape[:2]
    if aw > 480:
        annotated = cv2.resize(annotated, (480, int(ah * 480 / aw)))
    edge_vis = make_edge_vis(face_u8)
    return {
        "ok": True, "prediction": result, "features": bd,
        "face_b64":      _encode(cv2.cvtColor(face_u8, cv2.COLOR_GRAY2BGR)),
        "edge_b64":      _encode(edge_vis),
        "annotated_b64": _encode(annotated),
        "face_found":    prep["face_found"],
        "bbox":          list(bbox) if bbox else None,
        "model_used":    model_name,
        "elapsed_ms":    elapsed,
    }

@app.route("/api/health")
def health():
    loaded = {}
    for m in ("svm", "randomforest"):
        try: get_predictor(m); loaded[m] = True
        except: loaded[m] = False
    return jsonify({"ok": True, "status": "running", "models": loaded, "port": _active_port})

@app.route("/api/port")
def port_info():
    return jsonify({"ok": True, "port": _active_port})

@app.route("/api/emotions")
def emotions():
    return jsonify({"ok": True, "emotions": ISL_META})

@app.route("/api/metrics")
def metrics():
    path = os.path.join(MODELS_DIR, "metrics.json")
    if not os.path.exists(path):
        return _err("Run train.py first", 404)
    with open(path) as f:
        return jsonify({"ok": True, "metrics": json.load(f)})

@app.route("/api/predict", methods=["POST"])
def predict_upload():
    if "file" not in request.files:
        return _err("No file field.")
    f   = request.files["file"]
    ext = os.path.splitext(f.filename.lower())[1] if f.filename else ""
    if ext not in ALLOWED:
        return _err("Unsupported file type.")
    raw = f.read()
    if len(raw) > 10 * 1024 * 1024:
        return _err("File too large (max 10 MB).")
    model_name = request.form.get("model", "svm").lower()
    if model_name not in ("svm", "randomforest"):
        model_name = "svm"
    try:
        return jsonify(_run(raw, model_name, full_breakdown=True))
    except Exception as e:
        log.error(traceback.format_exc())
        return _err(str(e), 500)

@app.route("/api/predict/frame", methods=["POST"])
def predict_frame():
    data = request.get_json(silent=True) or {}
    if "frame" not in data:
        return _err("JSON with 'frame' key required.")
    model_name = data.get("model", "svm").lower()
    if model_name not in ("svm", "randomforest"):
        model_name = "svm"
    try:
        b64 = data["frame"]
        if "," in b64: b64 = b64.split(",", 1)[1]
        raw = base64.b64decode(b64)
    except Exception as e:
        return _err(f"Bad frame: {e}")
    try:
        return jsonify(_run(raw, model_name, full_breakdown=False))
    except Exception as e:
        log.error(traceback.format_exc())
        return _err(str(e), 500)

def _is_port_free(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try: s.bind(("", port)); return True
        except OSError: return False

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=None)
    args = parser.parse_args()
    if args.port:
        _active_port = args.port
    else:
        for c in [5000, 5001, 5002, 5003]:
            if _is_port_free(c): _active_port = c; break
    for m in ("svm", "randomforest"):
        try: get_predictor(m); log.info(f"Loaded model: {m}")
        except Exception as e: log.warning(f"Could not load {m}: {e}")
    log.info(f"SignifyFace starting on port {_active_port}")
    log.info(f"Open frontend: http://localhost:3000")
    app.run(host="0.0.0.0", port=_active_port, debug=False, threaded=True)
