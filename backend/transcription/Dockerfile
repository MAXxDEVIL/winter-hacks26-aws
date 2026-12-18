FROM public.ecr.aws/lambda/python:3.12

ARG MODEL_SIZE=small
WORKDIR ${LAMBDA_TASK_ROOT}
COPY transcription/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Pre-download model weights at build time; Lambda never downloads at runtime.
RUN python - <<'PY'
import os

from huggingface_hub import snapshot_download

repos = {
    "tiny": "Systran/faster-whisper-tiny",
    "base": "Systran/faster-whisper-base",
    "small": "Systran/faster-whisper-small",
    "medium": "Systran/faster-whisper-medium",
}
size = os.environ.get("MODEL_SIZE", "small")
snapshot_download(repos[size], local_dir="/opt/model")
PY

COPY transcription/handler.py transcription/media.py api/jobs.py api/workflow.py .
CMD ["handler.chunk_handler"]
