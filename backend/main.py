"""SmartCommerce AI — backend FastAPI.

Modul: customers (M1), products (M2), orders+analytics (M3), AI engine (M4).
Semua angka dihitung SQL; AI hanya menjelaskan dan merekomendasikan.
"""
import os
import pymysql
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routers import customers, products, orders, ai

app = FastAPI(title="SmartCommerce AI", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_conn():
    return pymysql.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.getenv("DB_USER", "root"),
        password=os.getenv("DB_PASSWORD", ""),
        database=os.getenv("DB_NAME", "smartcommerce"),
        cursorclass=pymysql.cursors.DictCursor,
        autocommit=False,
    )


@app.get("/")
def root():
    return {"success": True, "data": {"app": "SmartCommerce AI", "status": "running"}}


app.include_router(customers.router, prefix="/api")
app.include_router(products.router, prefix="/api")
app.include_router(orders.router, prefix="/api")
app.include_router(ai.router, prefix="/api")
