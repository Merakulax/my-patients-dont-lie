"""Build expression fields and blink poses from the patient photos (offline: numpy and opencv-python)."""
from pathlib import Path

import cv2
import numpy as np


# This camera-space window includes every patient's brow, cheeks, mouth and chin.
X, Y, WIDTH, HEIGHT = 240, 24, 296, 352
FLOW_RANGE = 48
LIGHT_RANGE = 128
ROOT = Path(__file__).resolve().parents[1] / "public" / "patient"


def make_map(neutral, target, estimator):
    # At each output pixel, find the corresponding point on the original face.
    flow = estimator.calc(target, neutral, None)
    flow = cv2.GaussianBlur(flow, (0, 0), 2)
    y, x = np.indices(neutral.shape, dtype=np.float32)
    grid = np.dstack((x, y))
    registered = cv2.remap(neutral, grid + flow, None, cv2.INTER_LINEAR,
                           borderMode=cv2.BORDER_REPLICATE)

    # Retain soft changes in skin shading. Keep iris, eyelid and lip edges on
    # the moving photograph so that a smile cannot stamp a second lip on speech.
    light = cv2.GaussianBlur(target.astype(np.float32) - registered, (0, 0), 3.5)
    for cx, cy, rx, ry in [(393, 265, 64, 32), (388, 165, 80, 23)]:
        radius = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
        light *= np.clip((radius - 0.62) / 0.38, 0, 1)

    # Pin the hair, silhouette and background. Every edge of the map is at rest.
    mask = np.clip((1 - ((x - 388) / 124) ** 2 - ((y - 197) / 156) ** 2) / 0.22, 0, 1)
    channels = np.dstack((flow / FLOW_RANGE, light / LIGHT_RANGE))
    data = 128 + 255 * channels * mask[:, :, None]
    window = data[Y:Y + HEIGHT, X:X + WIDTH]
    small = cv2.resize(window, (WIDTH // 2, HEIGHT // 2), interpolation=cv2.INTER_AREA)
    return np.clip(np.rint(small), 0, 255).astype(np.uint8)


# Upper lid landmarks in the neutral 768 x 512 camera. Each curve runs from
# corner to corner. The fully closed pose supplies the lash line at rest.
UPPER_LIDS = {
    "patient": [[(327,175),(336,168),(351,169),(361,175)], [(409,175),(419,168),(434,167),(443,174)]],
    "02": [[(318,166),(328,159),(346,158),(357,166)], [(407,160),(416,150),(433,147),(445,153)]],
    "03": [[(326,159),(335,151),(352,150),(363,158)], [(416,152),(426,143),(442,140),(453,146)]],
    "04": [[(323,175),(333,166),(351,166),(363,173)], [(409,169),(418,160),(436,158),(447,165)]],
}


def build_blink(folder):
    # Only replace the four intermediate blink poses. Lossless output preserves
    # every visible pixel of both speech rows and the two reference eyelid poses.
    path = folder / "motion" / "neutral.webp"
    atlas = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    photo = cv2.imread(str(folder / "neutral.webp"))[104:216, 296:472]
    closed = atlas[224:336, 5 * 176:6 * 176]
    alpha = closed[:, :, 3:4].astype(np.float32) / 255
    closed_photo = (closed[:, :, :3] * alpha + photo * (1 - alpha)).astype(np.uint8)
    gray = cv2.cvtColor(closed_photo, cv2.COLOR_BGR2GRAY)
    y, x = np.indices(photo.shape[:2], dtype=np.float32)
    for phase in range(1, 5):
        t = phase / 5
        frame = photo.copy()
        for points in UPPER_LIDS[folder.name]:
            xx, yy = np.array(points).T
            xx, yy = xx - 296, yy - 104
            upper = np.interp(x[0], xx, yy).astype(np.float32) - 1
            # Find the closed lash line below the open upper lid.
            candidates = (y >= upper) & (y <= upper + 18)
            lash = np.argmin(np.where(candidates, gray, 255), axis=0).astype(np.float32)
            lash = cv2.GaussianBlur(lash[None, :], (7, 1), 1.5)[0]
            moving = upper + t * (lash - upper)
            # Sample the closed eyelid above its moving edge. Below it the
            # original iris remains sharp until the eyelid actually covers it.
            sample_y = y + (lash - moving) * np.clip(1 - (moving - y) / 22, 0, 1)
            lid = cv2.remap(closed_photo, x, sample_y, cv2.INTER_LINEAR)
            coverage = np.clip((moving - y) + 0.5, 0, 1)
            coverage *= np.clip((x - xx[0] + 5) / 5, 0, 1) * np.clip((xx[-1] + 5 - x) / 5, 0, 1)
            coverage *= np.clip(1 - (moving - y - 12) / 12, 0, 1)
            frame = np.rint(frame + (lid.astype(np.float32) - frame) * coverage[:, :, None]).astype(np.uint8)
        tile = atlas[224:336, phase * 176:(phase + 1) * 176]
        tile[:, :, :3] = frame
        tile[:, :, 3] = np.any(frame != photo, axis=2).astype(np.uint8) * 255
    if not cv2.imwrite(str(path), atlas, [cv2.IMWRITE_WEBP_QUALITY, 101]):
        raise OSError(f"Could not write {path}")


if __name__ == "__main__":
    estimator = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    estimator.setFinestScale(0)
    for original in sorted(ROOT.rglob("neutral.webp")):
        folder = original.parent
        if folder.name == "motion":
            continue
        if folder.name in UPPER_LIDS:
            build_blink(folder)
        neutral = cv2.imread(str(original), cv2.IMREAD_GRAYSCALE)
        for expression in ("guarded", "concerned", "relieved"):
            target = cv2.imread(str(folder / f"{expression}.webp"), cv2.IMREAD_GRAYSCALE)
            data = make_map(neutral, target, estimator)
            path = folder / "motion" / f"{expression}-map.png"
            if not cv2.imwrite(str(path), cv2.cvtColor(data, cv2.COLOR_RGB2BGR)):
                raise OSError(f"Could not write {path}")
