FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core \
    && apt-get clean && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY alembic.ini .
COPY migrations migrations
COPY app app

RUN mkdir /srv/photos && chown 10001:10001 /srv/photos
USER 10001
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=8s --start-period=10s --retries=3 \
  CMD python -c "from urllib.request import urlopen; urlopen('http://127.0.0.1:8000/health', timeout=7)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
