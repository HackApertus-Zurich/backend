# API + pipeline (Python). The web UI is a separate image built from src/web (see docker-compose.yml).
# Runtime network needs: the model endpoint (LLM_BASE_URL) and, only for crawling new rulings,
# entscheidsuche.ch (bger.ch as fallback). Everything else is local.
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONPATH=/app/src DATA_DIR=/app/data
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY src/ src/
COPY judgements/ judgements/
COPY outputs/ outputs/
COPY data/seed/ data/seed/
RUN mkdir -p data outputs
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=6 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/status', timeout=4)"
# init unpacks the bundled data snapshot on first start (data/seed/), then loads Suva's examples
CMD ["sh", "-c", "python -m urteilsradar init && python -m urteilsradar serve --host 0.0.0.0 --port 8000"]
