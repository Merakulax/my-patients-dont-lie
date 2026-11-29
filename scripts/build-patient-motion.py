"""Build patient expression fields, speech masks and blink poses (offline: numpy and opencv-python)."""
from pathlib import Path

import cv2
import numpy as np


FLOW_RANGE = 48
LIGHT_RANGE = 128
ROOT = Path(__file__).resolve().parents[1] / "public" / "patient"

# Mouth corners in the same 768 x 512 coordinates as the portraits.
MOUTH_CORNERS = {
    "patient": {"neutral": (354, 269, 424, 267), "guarded": (353, 270, 426, 265),
                "concerned": (353, 274, 423, 274), "relieved": (346, 256, 430, 256)},
    "02": {"neutral": (357, 259, 432, 251), "guarded": (360, 262, 432, 254),
           "concerned": (359, 261, 432, 253), "relieved": (354, 253, 438, 241)},
    "03": {"neutral": (365, 257, 437, 247), "guarded": (365, 261, 438, 251),
           "concerned": (366, 264, 438, 255), "relieved": (356, 248, 443, 238)},
    "04": {"neutral": (361, 275, 434, 267), "guarded": (361, 274, 434, 266),
           "concerned": (365, 280, 434, 272), "relieved": (357, 268, 440, 259)},
}
# Distances from the line through the corners. Each entry holds resting lip
# top/bottom, then lip and opening top/bottom for open and rounded speech,
# followed by the distance between the corners in the rounded reference.
LIP_SHAPES = {
    "patient": ((8, 7), (16, 23, 8, 11), (14, 16, 4, 3), 55),
    "02": ((16, 22), (24, 36, 9, 14), (20, 24, 4, 4), 62),
    "03": ((9, 10), (15, 31, 7, 15), (15, 18, 4, 3), 56),
    "04": ((14, 11), (22, 27, 11, 11), (19, 17, 5, 3), 56),
}


def build_speech(folder, emotion, atlas):
    photo = cv2.imread(str(folder / f"{emotion}.webp"))[215:327, 308:484]
    left, left_y, right, right_y = MOUTH_CORNERS[folder.name][emotion]
    rest_width = right - left
    slope = (right_y - left_y) / rest_width
    y, x = np.indices(photo.shape[:2], dtype=np.float32)
    u = x + 308 - (left + right) / 2
    v = y + 215 - ((left_y + right_y) / 2 + u * slope)
    (rest_upper, rest_lower), opened, rounded, round_width = LIP_SHAPES[folder.name]

    for row, shape in enumerate((opened, rounded)):
        upper, lower, opening_top, opening_bottom = shape
        width = rest_width if row == 0 else round_width
        poses = atlas[row * 112:(row + 1) * 112]
        reference = poses[:, 5 * 176:]
        # The nose belongs exclusively to the portrait. Feather only the last
        # four pixels of skin leading into the upper lip of the full pose.
        feather = np.clip((v + upper + 4) / 4, 0, 1)
        limit = np.rint(255 * feather**2 * (3 - 2 * feather)).astype(np.uint8)
        np.minimum(reference[:, :, 3], limit, out=reference[:, :, 3])
        alpha = reference[:, :, 3:4].astype(np.float32) / 255
        full = np.rint(photo * (1 - alpha) + reference[:, :, :3] * alpha).astype(np.uint8)

        # Both photographs meet at the same lip contours in each intermediate
        # pose. Keep the skin above the lip and below the chin fixed in place.
        top = -max(upper, rest_upper) - 4
        bottom = max(lower, rest_lower) + 14
        for phase in range(1, 5):
            t = phase / 5
            span = rest_width * (1 - t) + width * t
            along = np.abs(u[0]) / (span / 2)
            arch = np.sqrt(np.clip(1 - along**2, 0.001, 1))

            def contours(heights):
                return np.vstack((np.full_like(arch, top),
                                  np.outer(heights, arch), np.full_like(arch, bottom)))

            rest = contours((-rest_upper, -0.45, 0.45, rest_lower))
            speaking = contours((-upper, -opening_top, opening_bottom, lower))
            current = rest * (1 - t) + speaking * t
            corners = np.clip((1.24 - along) / 0.24, 0, 1)
            cheeks = corners * np.interp(v, [top, -upper * 0.65, lower * 0.65, bottom],
                                         [0, 1, 1, 0])

            def register(image, source, source_width):
                # Interpolate the vertical displacement up each column, pinning
                # both ends and tapering horizontally into the cheeks.
                dy = np.empty_like(v)
                for col in range(v.shape[1]):
                    dy[:, col] = np.interp(v[:, col], current[:, col],
                                           source[:, col] - current[:, col])
                dx = (u * (source_width / span - 1) * cheeks).astype(np.float32)
                return cv2.remap(image, x + dx, (y + dy * corners + dx * slope).astype(np.float32),
                                 cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

            closed_lips = register(photo, rest, rest_width)
            open_lips = register(full, speaking, width)
            # Only the open reference has teeth and a mouth interior.
            inside = np.clip(np.minimum(v - current[2], current[3] - v) + 1.2, 0, 1)
            inside *= np.clip((1 - along) * 10, 0, 1)
            mix = (t + (1 - t) * inside)[:, :, None]
            frame = np.rint(closed_lips * (1 - mix) + open_lips * mix).astype(np.uint8)
            tile = poses[:, phase * 176:(phase + 1) * 176]
            tile[:, :, :3] = frame
            tile[:, :, 3] = np.any(frame != photo, axis=2).astype(np.uint8) * 255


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
    # Pad the field with its neutral value to the exact photo bounds. A clipped
    # filter subregion creates a visible rectangle at fractional display scales.
    small = cv2.resize(data, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    return np.clip(np.rint(small), 0, 255).astype(np.uint8)


# Upper lid landmarks in the neutral 768 x 512 camera. Each curve runs from
# corner to corner. The fully closed pose supplies the lash line at rest.
UPPER_LIDS = {
    "patient": [[(327,175),(336,168),(351,169),(361,175)], [(409,175),(419,168),(434,167),(443,174)]],
    "02": [[(318,166),(328,159),(346,158),(357,166)], [(407,160),(416,150),(433,147),(445,153)]],
    "03": [[(326,159),(335,151),(352,150),(363,158)], [(416,152),(426,143),(442,140),(453,146)]],
    "04": [[(323,175),(333,166),(351,166),(363,173)], [(409,169),(418,160),(436,158),(447,165)]],
}


def build_blink(folder, atlas):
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


if __name__ == "__main__":
    estimator = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    estimator.setFinestScale(0)
    for original in sorted(ROOT.rglob("neutral.webp")):
        folder = original.parent
        if folder.name == "motion":
            continue
        for emotion in MOUTH_CORNERS.get(folder.name, {}):
            path = folder / "motion" / f"{emotion}.webp"
            atlas = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
            build_speech(folder, emotion, atlas)
            if emotion == "neutral":
                build_blink(folder, atlas)
            if not cv2.imwrite(str(path), atlas, [cv2.IMWRITE_WEBP_QUALITY, 101]):
                raise OSError(f"Could not write {path}")
        neutral = cv2.imread(str(original), cv2.IMREAD_GRAYSCALE)
        for expression in ("guarded", "concerned", "relieved"):
            target = cv2.imread(str(folder / f"{expression}.webp"), cv2.IMREAD_GRAYSCALE)
            data = make_map(neutral, target, estimator)
            path = folder / "motion" / f"{expression}-map.png"
            if not cv2.imwrite(str(path), cv2.cvtColor(data, cv2.COLOR_RGB2BGR)):
                raise OSError(f"Could not write {path}")
