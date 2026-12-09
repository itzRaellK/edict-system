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

ENGINES = ('tesseract', 'paddle', 'doctr', 'easyocr')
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


RUNNERS = {'tesseract': tesseract, 'paddle': paddle, 'doctr': doctr, 'easyocr': easy}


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
    return {'width': width, 'height': height, 'engines': results, 'errors': errors}
