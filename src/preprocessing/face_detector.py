"""
face_detector.py
Haar Cascade face detection + CLAHE contrast enhancement + ROI extraction.
"""
import cv2
import numpy as np

FACE_CASCADE = cv2.CascadeClassifier(
    cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
)
TARGET_SIZE = (96, 96)


def load_from_path(path):
    return cv2.imread(path, cv2.IMREAD_GRAYSCALE)


def load_from_bytes(raw):
    arr = np.frombuffer(raw, dtype=np.uint8)
    return cv2.imdecode(arr, cv2.IMREAD_GRAYSCALE)


def detect_face(gray):
    """Return (x,y,w,h) of largest face or None."""
    faces = FACE_CASCADE.detectMultiScale(
        gray, scaleFactor=1.1, minNeighbors=4, minSize=(30, 30)
    )
    if len(faces) == 0:
        return None
    return tuple(map(int, max(faces, key=lambda r: r[2] * r[3])))


def apply_clahe(gray):
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    return clahe.apply(gray)


def preprocess(source, mode="path"):
    """
    Full pipeline: load -> detect face -> crop -> resize -> CLAHE -> normalise.
    Returns dict with face (float32 96x96), face_uint8, bbox, face_found.
    """
    gray = load_from_path(source) if mode == "path" else load_from_bytes(source)
    if gray is None:
        raise ValueError("Cannot decode image")

    bbox = detect_face(gray)
    if bbox:
        x, y, w, h = bbox
        roi = gray[y:y+h, x:x+w]
    else:
        roi = gray

    roi = cv2.resize(roi, TARGET_SIZE)
    roi = apply_clahe(roi)
    face_uint8 = roi.copy()
    face = roi.astype(np.float32) / 255.0
    return {"face": face, "face_uint8": face_uint8,
            "bbox": bbox, "face_found": bbox is not None,
            "original_shape": gray.shape, "gray_orig": gray}
