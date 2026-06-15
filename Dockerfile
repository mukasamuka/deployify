FROM python:3.11-slim

WORKDIR /app

COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./backend/
COPY frontend/ ./frontend/

# Ajusta SITES_DIR e DB para volume externo
ENV SITES_DIR=/data/sites

RUN mkdir -p /data/sites /data/db

EXPOSE 3001
CMD ["python3", "backend/server.py"]
