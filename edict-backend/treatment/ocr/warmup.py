"""Downloads the weights of every engine during the image build, so the running container never fetches models."""
import numpy as np

import app

image = np.full((120, 480, 3), 255, dtype=np.uint8)
app.paddle_reader()
app.doctr_reader()
import easyocr  # noqa: E402

easyocr.Reader(['pt'], gpu=False, model_storage_directory=app.os.environ.get('EASYOCR_MODELS'))
for name in ('paddle', 'doctr', 'easyocr'):
    app.RUNNERS[name]('', image)
print('engines ready')
