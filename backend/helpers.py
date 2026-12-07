"""Helper bersama: koneksi DB dan bentuk response standar."""
import os
from contextlib import contextmanager

import pymysql
from dotenv import load_dotenv

load_dotenv()

POOL_ARGS = dict(
    host=os.getenv("DB_HOST", "localhost"),
    port=int(os.getenv("DB_PORT", "3306")),
    user=os.getenv("DB_USER", "root"),
    password=os.getenv("DB_PASSWORD", ""),
    database=os.getenv("DB_NAME", "smartcommerce"),
    cursorclass=pymysql.cursors.DictCursor,
    autocommit=False,
    charset="utf8mb4",
)


@contextmanager
def db():
    conn = pymysql.connect(**POOL_ARGS)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def ok(data):
    return {"success": True, "data": data}


def fail(code: str, message: str):
    return {"success": False, "error": {"code": code, "message": message}}
