"""
trainer.py
SVM (RBF + PCA) and Random Forest training pipelines.
"""
import os, json, pickle, time, glob
import numpy as np
from sklearn.svm import SVC
from sklearn.ensemble import RandomForestClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.decomposition import PCA
from sklearn.model_selection import train_test_split, cross_val_score, StratifiedKFold
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix

EMOTIONS = ["anger","contempt","disgust","fear","happy","sadness","surprise"]
DATA_DIR  = os.path.join(os.path.dirname(__file__), "../../data/raw/data_project_sem6")
OUT_DIR   = os.path.join(os.path.dirname(__file__), "../../outputs/models")


def build_dataset(data_dir, extractor_fn, max_per_class=None):
    from src.preprocessing.face_detector import preprocess
    X, y = [], []
    for emotion in EMOTIONS:
        folder = os.path.join(data_dir, emotion)
        imgs = sorted(glob.glob(os.path.join(folder, "*.png")))
        if max_per_class:
            imgs = imgs[:max_per_class]
        for path in imgs:
            try:
                result = preprocess(path, mode="path")
                feats = extractor_fn(result["face"])
                X.append(feats)
                y.append(emotion)
            except Exception:
                continue
    le = LabelEncoder()
    return np.array(X, dtype=np.float32), le.fit_transform(y), le


def svm_pipeline():
    return Pipeline([
        ("scaler", StandardScaler()),
        ("pca",    PCA(n_components=80, random_state=42)),
        ("clf",    SVC(kernel="rbf", C=10, gamma="scale",
                       probability=True, random_state=42)),
    ])


def rf_pipeline():
    return Pipeline([
        ("scaler", StandardScaler()),
        ("clf",    RandomForestClassifier(n_estimators=200, random_state=42, n_jobs=-1)),
    ])


def train(max_per_class=None):
    from src.features.feature_extractor import extract_all
    os.makedirs(OUT_DIR, exist_ok=True)

    print("Building dataset...")
    X, y, le = build_dataset(DATA_DIR, extract_all, max_per_class)
    print(f"  {len(X)} samples | {X.shape[1]} features | classes: {list(le.classes_)}")

    X_tr, X_te, y_tr, y_te = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=42)

    results = {}
    for name, pipe in [("SVM", svm_pipeline()), ("RandomForest", rf_pipeline())]:
        t0 = time.time()
        pipe.fit(X_tr, y_tr)
        elapsed = round(time.time()-t0, 2)
        y_pred = pipe.predict(X_te)
        acc = accuracy_score(y_te, y_pred)
        cm  = confusion_matrix(y_te, y_pred).tolist()
        rep = classification_report(y_te, y_pred, target_names=le.classes_, output_dict=True)
        cv  = cross_val_score(pipe, X_tr, y_tr, cv=StratifiedKFold(3), scoring="accuracy")
        results[name] = {
            "accuracy": round(acc, 4), "cv_mean": round(cv.mean(), 4),
            "cv_std":   round(cv.std(), 4), "train_time": elapsed,
            "confusion_matrix": cm, "report": rep,
        }
        print(f"  [{name}] acc={acc:.4f} cv={cv.mean():.4f}+-{cv.std():.4f}")
        pkl_path = os.path.join(OUT_DIR, f"{name.lower()}_model.pkl")
        with open(pkl_path, "wb") as f:
            pickle.dump({"pipeline": pipe, "label_encoder": le}, f)

    with open(os.path.join(OUT_DIR, "metrics.json"), "w") as f:
        json.dump(results, f, indent=2)
    print("Models + metrics saved to", OUT_DIR)
    return results
