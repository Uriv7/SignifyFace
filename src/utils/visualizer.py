"""
visualizer.py
Draw face bounding box, facial band overlays and prediction label on frames.
"""
import cv2
import numpy as np


def hex_to_bgr(hex_color):
    h = hex_color.lstrip("#")
    r, g, b = int(h[0:2],16), int(h[2:4],16), int(h[4:6],16)
    return (b, g, r)


def annotate_frame(gray_orig, bbox, label, confidence, color_hex):
    """Return annotated colour (BGR) image."""
    vis = cv2.cvtColor(gray_orig, cv2.COLOR_GRAY2BGR)
    color = hex_to_bgr(color_hex)

    if bbox:
        x, y, w, h = bbox
        # Semi-transparent band fills
        overlay = vis.copy()
        cv2.rectangle(overlay, (x, y),          (x+w, y+h//3),   (60,180,60),  -1)
        cv2.rectangle(overlay, (x, y+h//3),     (x+w, y+2*h//3), (60,140,220), -1)
        cv2.rectangle(overlay, (x, y+2*h//3),   (x+w, y+h),      (160,60,220), -1)
        cv2.addWeighted(overlay, 0.10, vis, 0.90, 0, vis)

        # Band divider lines
        cv2.line(vis, (x, y+h//3),   (x+w, y+h//3),   (60,200,60),  1)
        cv2.line(vis, (x, y+2*h//3), (x+w, y+2*h//3), (160,60,220), 1)

        # Band text labels
        cv2.putText(vis, "BROW",  (x+3, y+12),        cv2.FONT_HERSHEY_SIMPLEX, 0.28, (80,220,80),  1)
        cv2.putText(vis, "EYE",   (x+3, y+h//3+12),   cv2.FONT_HERSHEY_SIMPLEX, 0.28, (80,160,255), 1)
        cv2.putText(vis, "MOUTH", (x+3, y+2*h//3+12), cv2.FONT_HERSHEY_SIMPLEX, 0.28, (200,80,255), 1)

        # Face bounding box + corner accents
        cv2.rectangle(vis, (x, y), (x+w, y+h), color, 2)
        clen, ct = 14, 3
        for cx, cy, dx, dy in [(x,y,1,1),(x+w,y,-1,1),(x,y+h,1,-1),(x+w,y+h,-1,-1)]:
            cv2.line(vis, (cx, cy), (cx+dx*clen, cy), color, ct)
            cv2.line(vis, (cx, cy), (cx, cy+dy*clen), color, ct)

        # Label pill above box
        txt = "  " + label.upper() + "  " + str(int(confidence*100)) + "%  "
        (tw, th), _ = cv2.getTextSize(txt, cv2.FONT_HERSHEY_SIMPLEX, 0.50, 1)
        ly = max(th+8, y-4)
        cv2.rectangle(vis, (x, ly-th-6), (x+tw+4, ly+2), color, -1)
        cv2.putText(vis, txt, (x+2, ly-1), cv2.FONT_HERSHEY_SIMPLEX, 0.50, (255,255,255), 1)
    else:
        cv2.putText(vis, label.upper()+" "+str(int(confidence*100))+"%",
                    (10,28), cv2.FONT_HERSHEY_SIMPLEX, 0.60, color, 2)
    return vis


def make_edge_vis(face_u8):
    """Canny edges coloured by facial band for visualisation."""
    edges = cv2.Canny(face_u8, 50, 150)
    vis   = cv2.cvtColor(face_u8, cv2.COLOR_GRAY2BGR)
    h     = face_u8.shape[0]
    bands_col = [(0,h//3,(0,220,100)), (h//3,2*h//3,(80,180,255)), (2*h//3,h,(200,80,255))]
    for y0, y1, col in bands_col:
        mask = np.zeros_like(edges)
        mask[y0:y1] = edges[y0:y1]
        vis[mask>0] = col
    cv2.line(vis,(0,h//3),(vis.shape[1],h//3),(50,50,50),1)
    cv2.line(vis,(0,2*h//3),(vis.shape[1],2*h//3),(50,50,50),1)
    return vis
