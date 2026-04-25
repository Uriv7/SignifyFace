"""
train.py  —  Main training entry point
Run:  python train.py
      python train.py --quick   (30 images/class for fast testing)
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from src.model.trainer import train

if __name__ == "__main__":
    quick = "--quick" in sys.argv
    max_per = 30 if quick else None
    print("=" * 55)
    print(" FER-ISL  Facial Expression Recognition Training")
    print("=" * 55)
    if quick:
        print(" Mode: QUICK (30 samples/class)")
    else:
        print(" Mode: FULL dataset")
    print()
    results = train(max_per_class=max_per)
    print()
    print("── Results ──────────────────────────────────────")
    for name, r in results.items():
        print(f"  {name:15s}  acc={r['accuracy']:.4f}  cv={r['cv_mean']:.4f}+-{r['cv_std']:.4f}")
    print("Done.")
