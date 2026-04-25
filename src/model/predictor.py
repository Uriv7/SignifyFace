"""
predictor.py
Loads trained pipelines and runs inference + returns ISL metadata.
"""
import os, pickle
import numpy as np

MODEL_DIR = os.path.join(os.path.dirname(__file__), "../../outputs/models")

ISL_META = {
    "happy":    {"emoji":"😊","color":"#EF9F27","isl_role":"Positive affirmation / completed action",   "cues":["bilateral lip pull","cheek raise","eye crinkle"]},
    "anger":    {"emoji":"😠","color":"#e24b4a","isl_role":"Intensifier / negative amplifier",           "cues":["brow furrow","lip tightening","nasal flare"]},
    "disgust":  {"emoji":"🤢","color":"#4ecb82","isl_role":"Quality negation / rejection marker",        "cues":["nose wrinkle","upper lip raise","lowered brows"]},
    "fear":     {"emoji":"😨","color":"#8B7FDD","isl_role":"Conditional / urgency marker",               "cues":["raised brows bilateral","wide eyes","open mouth"]},
    "surprise": {"emoji":"😲","color":"#D85A30","isl_role":"Rhetorical question / exclamation",          "cues":["high brow raise","jaw drop","wide eyes"]},
    "sadness":  {"emoji":"😢","color":"#378ADD","isl_role":"Lament / sympathy / negative outcome",       "cues":["inner brow raised","lip corners down","chin"]},
    "contempt": {"emoji":"😒","color":"#c05577","isl_role":"Proposition negation / dismissal",           "cues":["unilateral lip pull","asymmetric cheek raise"]},
    "neutral":  {"emoji":"😐","color":"#9E9E9E","isl_role":"Topic marker / neutral statement",            "cues":["relaxed face","no muscle tension","resting expression"]},
}

_cache = {}

def get_predictor(name="svm"):
    if name not in _cache:
        path = os.path.join(MODEL_DIR, f"{name}_model.pkl")
        with open(path, "rb") as f:
            data = pickle.load(f)
        _cache[name] = data
    return _cache[name]


def predict(features, model="svm"):
    data = get_predictor(model)
    pipe = data["pipeline"]
    le   = data["label_encoder"]
    X = features.reshape(1, -1)
    enc = pipe.predict(X)[0]
    cls = str(le.inverse_transform([enc])[0])
    proba = pipe.predict_proba(X)[0]
    proba_dict = {str(c): round(float(p), 4) for c, p in zip(le.classes_, proba)}
    conf = proba_dict[cls]
    return {
        "predicted_class": cls,
        "confidence": round(conf, 4),
        "probabilities": proba_dict,
        "meta": ISL_META.get(cls, {}),
    }
