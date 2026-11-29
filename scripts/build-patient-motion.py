"""Build patient expression fields, speech masks and blink poses (offline: numpy and opencv-python)."""
from pathlib import Path

import cv2
import numpy as np


FLOW_RANGE = 48
LIGHT_RANGE = 128
ROOT = Path(__file__).resolve().parents[1] / "public" / "patient"

# Mouth corners in the neutral reference portrait's 768 x 512 coordinates.
MOUTH_CORNERS = {
    "patient": (354, 269, 424, 267),
    "02": (357, 259, 432, 251),
    "03": (365, 257, 437, 247),
    "04": (361, 275, 434, 267),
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


# All grids use 176 x 112 camera-space tiles. The existing six-pose atlas
# provides the authored open, rounded and closed-eyelid reference photographs.
STEPS = 20
ROUNDING = 4


def build_speech(folder, reference, atlas):
    photo = cv2.imread(str(folder / "neutral.webp"))[215:327, 308:484]
    left, left_y, right, right_y = MOUTH_CORNERS[folder.name]
    rest_width = right - left
    slope = (right_y - left_y) / rest_width
    y, x = np.indices(photo.shape[:2], dtype=np.float32)
    # Leave the individual nostrils and the top of the philtrum entirely on
    # the base photo, including when rounding and aperture change together.
    nose_base = {"patient": 248, "02": 227, "03": 226, "04": 245}[folder.name]
    edge = np.clip((y + 215 - nose_base) / 4, 0, 1)
    speech_alpha = np.rint(255 * edge**2 * (3 - 2 * edge)).astype(np.uint8)
    u = x + 308 - (left + right) / 2
    v = y + 215 - ((left_y + right_y) / 2 + u * slope)
    (rest_upper, rest_lower), opened, rounded, round_width = LIP_SHAPES[folder.name]

    def contour(shape):
        upper, lower, roof, floor = shape
        return np.array([-upper, -roof, floor, lower])

    rest = contour((rest_upper, rest_lower, 0.45, 0.45))
    references = [photo]
    for row in range(2):
        tile = reference[row * 112:(row + 1) * 112, 5 * 176:6 * 176]
        alpha = tile[:, :, 3:4].astype(np.float32) / 255
        references.append(np.rint(photo * (1 - alpha) + tile[:, :, :3] * alpha).astype(np.uint8))
    lips = [rest, contour(opened), contour(rounded)]
    widths = [rest_width, rest_width, round_width]
    for row in range(ROUNDING + 1):
        r = row / ROUNDING
        shape = lips[1] * (1 - r) + lips[2] * r
        top = min(rest[0], shape[0]) - 4
        bottom = max(rest[-1], shape[-1]) + 14
        for phase in range(1, STEPS + 1):
            t = phase / STEPS
            span = rest_width + (round_width - rest_width) * r * t
            along = np.abs(u[0]) / (span / 2)
            arch = np.sqrt(np.clip(1 - along**2, 0.001, 1))

            def contours(heights):
                return np.vstack((np.full_like(arch, top),
                                  np.outer(heights, arch), np.full_like(arch, bottom)))

            current = contours(rest * (1 - t) + shape * t)
            corners = np.clip((1.24 - along) / 0.24, 0, 1)
            cheeks = corners * np.interp(v, [top, shape[0] * 0.65, shape[-1] * 0.65, bottom],
                                         [0, 1, 1, 0])

            def register(index):
                source = contours(lips[index])
                dy = np.empty_like(v)
                for col in range(v.shape[1]):
                    dy[:, col] = np.interp(v[:, col], current[:, col],
                                           source[:, col] - current[:, col])
                dx = (u * (widths[index] / span - 1) * cheeks).astype(np.float32)
                return cv2.remap(references[index], x + dx, (y + dy * corners + dx * slope).astype(np.float32),
                                 cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

            # Register all three sets of lip contours before blending texture.
            # Only the speaking references contribute teeth and mouth interior.
            closed_lips = register(0)
            speaking_lips = register(1) * (1 - r) + register(2) * r
            inside = np.clip(np.minimum(v - current[2], current[3] - v) + 1.2, 0, 1)
            inside *= np.clip((1 - along) * 10, 0, 1)
            mix = (t + (1 - t) * inside)[:, :, None]
            frame = np.rint(closed_lips * (1 - mix) + speaking_lips * mix).astype(np.uint8)
            tile = atlas[row * 112:(row + 1) * 112, phase * 176:(phase + 1) * 176]
            tile[:, :, :3] = frame
            tile[:, :, 3] = np.where(np.any(frame != photo, axis=2), speech_alpha, 0)


# Silhouettes traced at half camera resolution. Feather past the hair and
# clothes so a moving edge has enough neighbouring texture to sample.
SILHOUETTES = {
    "patient": [(35,256),(40,220),(52,184),(70,164),(143,138),(147,129),(136,119),
                (131,91),(132,58),(141,32),(162,14),(200,5),(227,13),(246,38),
                (251,76),(246,111),(234,132),(240,138),(296,154),(326,172),(360,239),(365,256)],
    "02": [(35,256),(50,207),(72,174),(147,145),(146,129),(136,116),(136,81),
           (127,49),(131,23),(147,0),(213,0),(240,20),(248,48),(241,76),(244,115),
           (231,137),(238,146),(282,162),(316,179),(343,217),(350,256)],
    "03": [(35,256),(53,224),(75,175),(91,153),(143,139),(130,126),(124,96),
           (127,49),(142,18),(167,0),(213,0),(239,21),(253,60),(258,111),
           (245,132),(239,139),(304,153),(324,170),(348,256)],
    "04": [(17,256),(36,220),(67,196),(135,158),(144,152),(136,125),(130,108),
           (121,76),(121,40),(138,15),(168,0),(197,0),(225,9),(249,33),
           (255,67),(247,110),(241,134),(245,156),(297,175),(351,207),(384,243),(384,256)],
}


def build_motion_fields(folder):
    y, x = np.indices((256, 384), dtype=np.float32)
    person = np.zeros_like(x)
    cv2.fillPoly(person, [np.array(SILHOUETTES[folder.name], dtype=np.int32)], 1)
    person = cv2.GaussianBlur(cv2.dilate(person, np.ones((9, 9), np.uint8)), (0, 0), 4)
    mouth = MOUTH_CORNERS[folder.name]
    cx, cy = (mouth[0] + mouth[2]) / 4, (mouth[1] + mouth[3]) / 4
    def smooth(value):
        t = np.clip(value, 0, 1)
        return t * t * (3 - 2 * t)

    # Allow the crown to turn about the neck. The shoulders carry a much
    # smaller part of the movement and lift during an inhalation.
    neck = smooth((cy + 65 - y) / 42)
    head = person * neck * smooth((94 - np.abs(x - cx)) / 26)
    chest = person * (1 - neck) * smooth((272 - y) / 62)
    roll = head * np.clip(0.5 + (x - cx) / 134, 0, 1)
    # The nose travels farther across the image than the ears on a head turn.
    face_depth = np.exp(-((x-cx)/42)**2 - ((y-cy+36)/59)**2)
    nose_depth = np.exp(-((x-cx)/15)**2 - ((y-cy+22)/16)**2)
    projected_head = head * (0.66 + 0.22 * face_depth + 0.12 * nose_depth)
    # The expression interpolator uses this alpha as the lower-face weight.
    # Reserve half the alpha range to retain precision in the RGB weights.
    lower_face = smooth((y - cy + 50) / 38)
    anatomy = np.dstack((projected_head, chest, roll, 0.5 + 0.5 * lower_face))

    brow = np.zeros_like(x)
    gaze = np.zeros_like(x)
    for points in UPPER_LIDS[folder.name]:
        points = np.array(points) / 2
        ex, ey = points[:, 0].mean(), points[:, 1].min()
        brow = np.maximum(brow, np.exp(-((x-ex)/16)**2 - ((y-ey+10)/8)**2))
        # Confine gaze shifts to the eye opening so the lash line stays sharp.
        left, right = points[0, 0], points[-1, 0]
        upper = np.interp(x[0], points[:, 0], points[:, 1])
        arch = np.sqrt(np.clip(1-((x - (left + right)/2)/((right-left)/2))**2, 0, 1))
        aperture = smooth((y - upper + 0.4) / 1.6) * smooth((upper + 5.8*arch - y) / 1.5)
        gaze = np.maximum(gaze, aperture * smooth((1 - np.abs(x-ex)/11) / 0.32))
    chin = np.exp(-((x-cx)/39)**2 - ((y-cy-17)/23)**2)
    chin *= smooth((y - cy + 3) / 13)
    cheek = np.exp(-((np.abs(x-cx)-28)/13)**2 - ((y-cy+20)/15)**2)
    features = np.dstack((brow, chin, gaze, 0.5 + 0.5 * cheek))
    for name, channels in [("posture", anatomy), ("features", features)]:
        data = np.rint(channels * 255).astype(np.uint8)
        if not cv2.imwrite(str(folder / "motion" / f"{name}.png"), cv2.cvtColor(data, cv2.COLOR_RGBA2BGRA)):
            raise OSError(f"Could not write {name} field")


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
    residual = target.astype(np.float32) - registered
    light = cv2.GaussianBlur(residual, (0, 0), 3.5)
    # Retain the changing furrows between the brows and creases at the outer
    # cheeks. Those landmarks carry much of a worried or relieved expression.
    detail = cv2.GaussianBlur(residual, (0, 0), 1.15) - light
    creases = np.maximum(np.exp(-((x-388)/40)**2 - ((y-130)/25)**2),
                         np.exp(-((np.abs(x-388)-71)/26)**2 - ((y-200)/33)**2))
    light += 0.8 * detail * creases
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


def build_blink(folder, reference, output):
    photo = cv2.imread(str(folder / "neutral.webp"))[104:216, 296:472]
    closed = reference[224:336, 5 * 176:6 * 176]
    output[:, STEPS * 176:] = closed
    alpha = closed[:, :, 3:4].astype(np.float32) / 255
    closed_photo = (closed[:, :, :3] * alpha + photo * (1 - alpha)).astype(np.uint8)
    gray = cv2.cvtColor(closed_photo, cv2.COLOR_BGR2GRAY)
    y, x = np.indices(photo.shape[:2], dtype=np.float32)
    for phase in range(1, STEPS):
        t = phase / STEPS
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
        tile = output[:, phase * 176:(phase + 1) * 176]
        tile[:, :, :3] = frame
        tile[:, :, 3] = np.any(frame != photo, axis=2).astype(np.uint8) * 255


if __name__ == "__main__":
    estimator = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    estimator.setFinestScale(0)
    for original in sorted(ROOT.rglob("neutral.webp")):
        folder = original.parent
        if folder.name == "motion":
            continue
        if folder.name in MOUTH_CORNERS:
            reference = cv2.imread(str(folder / "motion" / "neutral.webp"), cv2.IMREAD_UNCHANGED)
            atlas = np.zeros(((ROUNDING + 2) * 112, (STEPS + 1) * 176, 4), dtype=np.uint8)
            build_motion_fields(folder)
            build_speech(folder, reference, atlas)
            build_blink(folder, reference, atlas[(ROUNDING + 1) * 112:])
            path = folder / "motion" / "performance.webp"
            if not cv2.imwrite(str(path), atlas, [cv2.IMWRITE_WEBP_QUALITY, 94]):
                raise OSError(f"Could not write {path}")
        neutral = cv2.imread(str(original), cv2.IMREAD_GRAYSCALE)
        for expression in ("guarded", "concerned", "relieved"):
            target = cv2.imread(str(folder / f"{expression}.webp"), cv2.IMREAD_GRAYSCALE)
            data = make_map(neutral, target, estimator)
            path = folder / "motion" / f"{expression}-map.png"
            if not cv2.imwrite(str(path), cv2.cvtColor(data, cv2.COLOR_RGB2BGR)):
                raise OSError(f"Could not write {path}")
