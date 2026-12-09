FROM python:3.11.11-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 HOME=/home/ocr EASYOCR_MODELS=/home/ocr/.easyocr
# Tesseract with Portuguese; libgomp/libgl for PaddlePaddle and OpenCV.
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-por libgomp1 libgl1 libglib2.0-0 \
  && rm -rf /var/lib/apt/lists/* && useradd --create-home --home-dir /home/ocr ocr
WORKDIR /app
# CPU builds of PyTorch (docTR and EasyOCR) from the official index, then the engines.
RUN pip install --index-url https://download.pytorch.org/whl/cpu torch==2.5.1 torchvision==0.20.1
COPY requirements.txt ./
RUN pip install -r requirements.txt
COPY app.py warmup.py ./
USER ocr
# Weights are fetched here, at build time; the running service does not download anything.
RUN python warmup.py
EXPOSE 8000
CMD ["uvicorn","app:app","--host","0.0.0.0","--port","8000","--workers","1"]
