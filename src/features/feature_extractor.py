"""
feature_extractor.py
HOG + LBP + Canny edges + Sobel gradients + Template Matching + Region Stats.
"""
import cv2
import numpy as np
from skimage.feature import hog, local_binary_pattern


def _u8(face):
    return (face * 255).astype(np.uint8) if face.max() <= 1.0 else face.astype(np.uint8)


def _bands(h):
    return [(0, h//3), (h//3, 2*h//3), (2*h//3, h)]


# ── 1. HOG ────────────────────────────────────────────────────────
def extract_hog(face):
    feats, _ = hog(_u8(face), orientations=9, pixels_per_cell=(8,8),
                   cells_per_block=(2,2), block_norm="L2-Hys", visualize=True)
    return feats.astype(np.float32)


# ── 2. LBP ────────────────────────────────────────────────────────
def extract_lbp(face, P=8, R=1.0):
    lbp = local_binary_pattern(_u8(face), P=P, R=R, method="uniform")
    hist, _ = np.histogram(lbp.ravel(), bins=P+2, range=(0, P+2))
    hist = hist.astype(np.float32)
    hist /= hist.sum() + 1e-6
    return hist


# ── 3. Canny edge density ─────────────────────────────────────────
def extract_canny(face):
    img = _u8(face)
    edges = cv2.Canny(img, 50, 150)
    h, _ = img.shape
    feats = []
    for y0, y1 in _bands(h):
        r = edges[y0:y1]
        feats.extend([r.mean(), r.sum()/(r.size+1e-6)])
    return np.array(feats, dtype=np.float32)


# ── 4. Sobel gradient stats ───────────────────────────────────────
def extract_sobel(face):
    img = _u8(face).astype(np.float64)
    h, _ = img.shape
    sx = cv2.Sobel(img, cv2.CV_64F, 1, 0, ksize=3)
    sy = cv2.Sobel(img, cv2.CV_64F, 0, 1, ksize=3)
    mag = np.sqrt(sx**2 + sy**2)
    feats = []
    for y0, y1 in _bands(h):
        r = mag[y0:y1]
        feats.extend([r.mean(), r.std()])
    return np.array(feats, dtype=np.float32)


# ── 5. Template Matching ──────────────────────────────────────────
def extract_template(face, tsize=16):
    img = _u8(face)
    h, _ = img.shape
    g = cv2.getGaussianKernel(tsize, -1)
    tmpl = (g @ g.T)
    tmpl = (tmpl / tmpl.max() * 255).astype(np.uint8)
    feats = []
    for y0, y1 in _bands(h):
        r = img[y0:y1]
        if r.shape[0] < tsize or r.shape[1] < tsize:
            feats.append(0.0)
        else:
            res = cv2.matchTemplate(r, tmpl, cv2.TM_CCOEFF_NORMED)
            feats.append(float(res.max()))
    return np.array(feats, dtype=np.float32)


# ── 6. Region pixel statistics ────────────────────────────────────
def extract_region_stats(face):
    h, w = face.shape
    regions = {
        "eyebrow":     face[0:h//5, :],
        "eyes":        face[h//5:2*h//5, :],
        "left_cheek":  face[h//3:2*h//3, :w//2],
        "right_cheek": face[h//3:2*h//3, w//2:],
        "mouth":       face[2*h//3:, :],
    }
    feats = []
    for r in regions.values():
        flat = r.ravel()
        mu = float(flat.mean())
        sig = float(flat.std()) + 1e-6
        skew = float(np.mean(((flat - mu)/sig)**3))
        feats.extend([mu, sig, skew])
    return np.array(feats, dtype=np.float32)


# ── Combined ──────────────────────────────────────────────────────
def extract_all(face):
    return np.concatenate([
        extract_hog(face),
        extract_lbp(face),
        extract_canny(face),
        extract_sobel(face),
        extract_template(face),
        extract_region_stats(face),
    ])


def extract_breakdown(face):
    """Returns per-group info for visualisation."""
    hog_f  = extract_hog(face)
    lbp_f  = extract_lbp(face)
    can_f  = extract_canny(face)
    sob_f  = extract_sobel(face)
    tmp_f  = extract_template(face)
    sta_f  = extract_region_stats(face)
    return {
        "HOG":            {"dims": len(hog_f),  "mean": round(float(hog_f.mean()),4),  "std": round(float(hog_f.std()),4)},
        "LBP":            {"dims": len(lbp_f),  "values": [round(float(v),4) for v in lbp_f]},
        "Canny Edges":    {"dims": len(can_f),  "per_band": [round(float(v),4) for v in can_f]},
        "Sobel Gradients":{"dims": len(sob_f),  "per_band": [round(float(v),4) for v in sob_f]},
        "Template Match": {"dims": len(tmp_f),  "scores":   [round(float(v),4) for v in tmp_f]},
        "Region Stats":   {"dims": len(sta_f),  "per_region":[round(float(v),4) for v in sta_f]},
    }
