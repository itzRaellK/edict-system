"""Local OCR for the document treatment (docs/plans/ocr-local-tarjas.md).

Four engines on CPU, loaded once: Tesseract, PaddleOCR, docTR and EasyOCR. Each returns lines with the box of each word
(PaddleOCR and EasyOCR return text segments; the backend splits a segment box by character when it covers only part of
it). Only reachable inside the Compose network; no image or text is kept after the request.
"""
import os
import subprocess
import tempfile
import time
from functools import lru_cache

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile

ENGINES = ('tesseract', 'tesseract_rotated', 'paddle', 'doctr', 'easyocr')
MAX_BYTES = 30 * 1024 * 1024
app = FastAPI()


def box(points):
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return {'left': int(min(xs)), 'top': int(min(ys)), 'width': int(max(xs) - min(xs)), 'height': int(max(ys) - min(ys))}


def segment_line(text, points, conf):
    word = {'text': text, 'conf': float(conf), **box(points)}
    return {'text': text, 'conf': float(conf), 'words': [word]}


def tesseract(path, _image):
    tsv = subprocess.run(['tesseract', path, 'stdout', '-l', 'por', '--psm', '3', 'tsv'],
                         capture_output=True, text=True, timeout=120, check=True).stdout
    lines = {}
    for row in tsv.splitlines()[1:]:
        cells = row.split('\t')
        if len(cells) < 12 or cells[0] != '5' or not cells[11].strip():
            continue
        key = tuple(cells[1:5])
        word = {'text': cells[11].strip(), 'conf': float(cells[10]), 'left': int(cells[6]), 'top': int(cells[7]),
                'width': int(cells[8]), 'height': int(cells[9])}
        lines.setdefault(key, []).append(word)
    return [{'text': ' '.join(w['text'] for w in words), 'conf': min(w['conf'] for w in words), 'words': words}
            for words in lines.values()]


def tesseract_rotated(_path, image):
    """Text printed sideways (serial numbers along the edge of identity cards): Tesseract on the page turned 90 and 270
    degrees, with each word box brought back to the page's own coordinates."""
    height, width = image.shape[:2]
    lines = []
    for rotation in (cv2.ROTATE_90_CLOCKWISE, cv2.ROTATE_90_COUNTERCLOCKWISE):
        with tempfile.NamedTemporaryFile(suffix='.png') as file:
            cv2.imwrite(file.name, cv2.rotate(image, rotation))
            for line in tesseract(file.name, None):
                # Only words lying flat on the turned page were sideways on the real one; text that was already
                # horizontal (Tesseract reads it turned too) would get a box in the wrong place, so it is left out.
                line['words'] = [word for word in line['words'] if word['width'] >= word['height']]
                if not line['words']:
                    continue
                line['text'] = ' '.join(word['text'] for word in line['words'])
                for word in line['words']:
                    left, top, w, h = word['left'], word['top'], word['width'], word['height']
                    if rotation == cv2.ROTATE_90_CLOCKWISE:
                        word.update(left=top, top=height - (left + w), width=h, height=w)
                    else:
                        word.update(left=width - (top + h), top=left, width=h, height=w)
                    word['whole'] = True
                lines.append(line)
    return lines


def barcodes(gray):
    """Linear barcodes: a run of thin vertical bars, the same on every row (OpenCV's detector found none on real scans).

    Bars are dark strokes taller than text; neighbouring bars are joined into one block, and a block counts only when
    rows across it cross many bars at the same columns, which table rows and text never do. The box also takes the
    digits printed under the bars (the same number in human-readable form)."""
    height, width = gray.shape
    _, dark = cv2.threshold(gray, 0, 1, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    tall = max(15, height // 150)
    strokes = cv2.morphologyEx(dark, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, tall)))
    blocks = cv2.morphologyEx(strokes, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (max(9, width // 150), 1)))
    count, _labels, stats, _ = cv2.connectedComponentsWithStats(blocks)
    found = []
    for x, y, w, h, _area in stats[1:count]:
        if w < width * 0.04 or h < tall or w < h * 1.2:
            continue
        region = strokes[y:y + h, x:x + w]
        rows = [region[int(h * share)] for share in (0.2, 0.4, 0.6, 0.8)]
        crossings = min(int(np.count_nonzero(np.diff(row.astype(int)))) for row in rows)
        same = float(np.mean([np.mean(rows[0] == row) for row in rows[1:]]))
        if crossings >= 30 and same > 0.9 and 0.25 < float(region.mean()) < 0.85:
            below = min(height - (y + h), int(h * 0.8))
            found.append({'kind': 'barcode', 'left': int(x), 'top': int(y), 'width': int(w), 'height': int(h + below)})
    return found


def codes(image):
    """Boxes of QR codes and barcodes: machine data that often carries the holder's numbers, always covered."""
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    found = []
    # QR: the ArUco-based detector finds codes in photos (perspective, glare) without decoding them; the classic detector
    # missed the QR of an identity card photo and gave a false page-sized box on a scanned certificate.
    try:
        ok, points = cv2.QRCodeDetectorAruco().detectMulti(gray)
        if ok and points is not None:
            found += [{'kind': 'qr', **box(quad.reshape(-1, 2).tolist())} for quad in points.reshape(-1, 4, 2)]
    except (cv2.error, AttributeError):
        pass
    found += barcodes(gray)
    height, width = gray.shape
    # A code never takes most of the page: a box that large is a false detection.
    return [code for code in found if 8 < code['width'] < width * 0.6 and 8 < code['height'] < height * 0.6]


@lru_cache(maxsize=1)
def paddle_reader():
    from paddleocr import PaddleOCR
    return PaddleOCR(lang='pt', use_angle_cls=True, show_log=False)


def paddle(_path, image):
    result = paddle_reader().ocr(image, cls=True) or []
    return [segment_line(text, points, conf) for page in result if page for points, (text, conf) in page]


@lru_cache(maxsize=1)
def doctr_reader():
    from doctr.models import ocr_predictor
    return ocr_predictor(pretrained=True, assume_straight_pages=False)


def doctr(_path, image):
    height, width = image.shape[:2]
    page = doctr_reader()([cv2.cvtColor(image, cv2.COLOR_BGR2RGB)]).pages[0]
    lines = []
    for block in page.blocks:
        for line in block.lines:
            words = []
            for word in line.words:
                geometry = np.array(word.geometry, dtype=float).reshape(-1, 2) * [width, height]
                words.append({'text': word.value, 'conf': float(word.confidence), **box(geometry.tolist())})
            if words:
                lines.append({'text': ' '.join(w['text'] for w in words), 'conf': min(w['conf'] for w in words), 'words': words})
    return lines


@lru_cache(maxsize=1)
def easyocr_reader():
    import easyocr
    return easyocr.Reader(['pt'], gpu=False, model_storage_directory=os.environ.get('EASYOCR_MODELS'), download_enabled=False)


def easy(_path, image):
    return [segment_line(text, points, conf) for points, text, conf in easyocr_reader().readtext(image)]


RUNNERS = {'tesseract': tesseract, 'tesseract_rotated': tesseract_rotated, 'paddle': paddle, 'doctr': doctr, 'easyocr': easy}


@app.get('/health')
def health():
    return {'status': 'ok', 'engines': list(ENGINES)}


@app.post('/ocr')
async def ocr(image: UploadFile = File(...), engines: str = Form(','.join(ENGINES))):
    chosen = [name for name in engines.split(',') if name]
    if not chosen or any(name not in RUNNERS for name in chosen):
        raise HTTPException(400, 'invalid_engines')
    data = await image.read()
    if not data or len(data) > MAX_BYTES:
        raise HTTPException(400, 'invalid_image')
    decoded = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if decoded is None:
        raise HTTPException(400, 'invalid_image')
    height, width = decoded.shape[:2]
    results, errors = {}, {}
    with tempfile.NamedTemporaryFile(suffix='.png') as file:
        cv2.imwrite(file.name, decoded)
        for name in chosen:
            started = time.perf_counter()
            try:
                lines = RUNNERS[name](file.name, decoded)
                results[name] = {'ms': round((time.perf_counter() - started) * 1000), 'lines': lines}
            except Exception as error:  # one engine failing does not hide the others
                errors[name] = type(error).__name__
    return {'width': width, 'height': height, 'engines': results, 'errors': errors, 'codes': codes(decoded)}
