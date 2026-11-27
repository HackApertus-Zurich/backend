# Build the web UI
FROM node:22-alpine AS ui
WORKDIR /ui
COPY src/frontend/package.json src/frontend/package-lock.json* ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund
COPY src/frontend/ ./
RUN npm run build

# Runtime: Python API serving the built UI. No internet needed at runtime except the ruling source (entscheidsuche.ch, bger.ch as fallback) and the model endpoint.
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONPATH=/app/src DATA_DIR=/app/data
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY src/ src/
COPY judgements/ judgements/
COPY --from=ui /ui/dist src/frontend/dist
RUN mkdir -p data outputs
EXPOSE 8000
CMD ["sh", "-c", "python -m urteilsradar init && python -m urteilsradar serve --port 8000"]
