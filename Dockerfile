FROM python:3.12-slim

WORKDIR /app

#install dependensi dulu supaya layer cache efisien
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# salin hanya bagian backend
COPY backend/ .

EXPOSE 8000

CMD python -m uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}
