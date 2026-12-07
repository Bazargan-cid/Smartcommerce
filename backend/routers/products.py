"""M2 — Produk & stok."""
import csv
import io

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from pydantic import BaseModel

from helpers import db, ok, fail
from routers.auth import get_current_user

router = APIRouter(tags=["products"])


class ProductIn(BaseModel):
    name: str
    sku: str | None = None
    category_id: int | None = None
    description: str | None = None
    price: float
    stock: int = 0
    is_active: bool = True


class CategoryIn(BaseModel):
    name: str
    description: str | None = None


class StockDelta(BaseModel):
    delta: int


@router.get("/products")
def list_products(q: str = "", category_id: int | None = None, page: int = 1,
                  limit: int = 20, user: dict = Depends(get_current_user)):
    limit = min(limit, 100)
    offset = (page - 1) * limit
    where, args = ["1=1"], []
    if q:
        where.append("(p.name LIKE %s OR p.sku LIKE %s)")
        args += [f"%{q}%", f"%{q}%"]
    if category_id:
        where.append("p.category_id = %s")
        args.append(category_id)
    wsql = " AND ".join(where)
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(f"SELECT COUNT(*) AS n FROM products p WHERE {wsql} "
                    f"AND p.owner_id = %s", args + [user["id"]])
            total = cur.fetchone()["n"]
            cur.execute(
                f"SELECT p.id, p.sku, p.name, p.price, p.stock, p.is_active, "
                f"c.id AS category_id, c.name AS category_name "
                f"FROM products p LEFT JOIN product_categories c ON c.id = p.category_id "
                f"WHERE {wsql} AND p.owner_id = %s ORDER BY p.id LIMIT %s OFFSET %s",
                args + [user["id"], limit, offset])
            rows = cur.fetchall()
    return ok({"rows": rows, "meta": {"page": page, "limit": limit, "total": total}})


@router.get("/products/{product_id}")
def get_product(product_id: int, user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT p.*, c.name AS category_name FROM products p "
                "LEFT JOIN product_categories c ON c.id = p.category_id "
                "WHERE p.id=%s AND p.owner_id=%s", (product_id, user["id"]))
            p = cur.fetchone()
            if not p:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Produk tidak ditemukan"))
    return ok(p)


@router.get("/products/{product_id}/availability")
def availability(product_id: int, user: dict = Depends(get_current_user)):
    """Dipakai M3 (cek stok order) dan M4 (konteks prompt)."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, stock, is_active FROM products "
                    "WHERE id=%s AND owner_id=%s", (product_id, user["id"]))
            p = cur.fetchone()
            if not p:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Produk tidak ditemukan"))
    return ok({"product_id": p["id"], "available": p["stock"] > 0 and p["is_active"],
               "stock": p["stock"]})


@router.patch("/products/{product_id}/stock")
def patch_stock(product_id: int, body: StockDelta,
                user: dict = Depends(get_current_user)):
    """Dipakai M3: kurangi (delta negatif) / kembalikan (delta positif) stok."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT stock FROM products WHERE id=%s AND owner_id=%s "
                    "FOR UPDATE", (product_id, user["id"]))
            p = cur.fetchone()
            if not p:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Produk tidak ditemukan"))
            new_stock = p["stock"] + body.delta
            if new_stock < 0:
                raise HTTPException(400, detail=fail(
                    "INSUFFICIENT_STOCK", f"Stok tersisa {p['stock']}, tidak cukup"))
            cur.execute("UPDATE products SET stock=%s WHERE id=%s AND owner_id=%s",
                            (new_stock, product_id, user["id"]))
    return ok({"product_id": product_id, "stock": new_stock})


@router.post("/products")
def create_product(body: ProductIn, user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            sku = body.sku or f"SKU-{body.name.upper()[:8].replace(' ', '')}"
            cur.execute(
                "INSERT INTO products (category_id, sku, name, description, price, "
                "stock, is_active, owner_id) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
                (body.category_id, sku, body.name, body.description,
                 body.price, body.stock, int(body.is_active), user["id"]))
            pid = cur.lastrowid
    return ok({"id": pid, "sku": sku, **body.model_dump()})


@router.patch("/products/{product_id}")
def update_product(product_id: int, body: ProductIn,
                  user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE products SET category_id=%s, sku=%s, name=%s, description=%s, "
                "price=%s, stock=%s, is_active=%s WHERE id=%s AND owner_id=%s",
                (body.category_id, body.sku, body.name, body.description,
                 body.price, body.stock, int(body.is_active), product_id, user["id"]))
            if cur.rowcount == 0:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Produk tidak ditemukan"))
    return ok({"id": product_id, **body.model_dump()})


@router.delete("/products/{product_id}")
def delete_product(product_id: int, user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM products WHERE id=%s AND owner_id=%s",
                        (product_id, user["id"]))
            if cur.rowcount == 0:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Produk tidak ditemukan"))
    return ok({"deleted": product_id})


@router.post("/products/import")
async def import_products(file: UploadFile = File(...),
                         user: dict = Depends(get_current_user)):
    """Impor CSV produk: kolom sku,name,category_id,description,price,stock."""
    raw = (await file.read()).decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(raw))
    imported, errors = 0, []
    with db() as conn:
        with conn.cursor() as cur:
            for i, row in enumerate(reader, 2):
                try:
                    cur.execute(
                        "INSERT INTO products (category_id, sku, name, description, price, "
                        "stock, owner_id) VALUES (%s,%s,%s,%s,%s,%s,%s)",
                        (int(row.get("category_id") or 0) or None,
                         (row.get("sku") or "").strip() or None,
                         row["name"].strip(), (row.get("description") or "").strip() or None,
                         float(row["price"]), int(row.get("stock") or 0), user["id"]))
                    imported += 1
                except Exception as e:
                    errors.append({"row": i, "message": f"baris tidak valid ({e})"})
    return ok({"imported": imported, "failed": len(errors), "errors": errors[:20]})


# ---------- Kategori ----------

@router.get("/categories")
def list_categories(user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT c.id, c.name, c.description, COUNT(p.id) AS products_count "
                "FROM product_categories c "
                "LEFT JOIN products p ON p.category_id = c.id "
                "WHERE c.owner_id = %s "
                "GROUP BY c.id ORDER BY c.id", (user["id"],))
            rows = cur.fetchall()
    return ok(rows)


@router.post("/categories")
def create_category(body: CategoryIn, user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("INSERT INTO product_categories (name, description, owner_id) "
                        "VALUES (%s,%s,%s)",
                        (body.name, body.description, user["id"]))
            cid = cur.lastrowid
    return ok({"id": cid, **body.model_dump()})


@router.patch("/categories/{category_id}")
def update_category(category_id: int, body: CategoryIn,
                   user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE product_categories SET name=%s, description=%s "
                "WHERE id=%s AND owner_id=%s",
                (body.name, body.description, category_id, user["id"]))
            if cur.rowcount == 0:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Kategori tidak ditemukan"))
    return ok({"id": category_id, **body.model_dump()})


@router.delete("/categories/{category_id}")
def delete_category(category_id: int, user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM product_categories "
                    "WHERE id=%s AND owner_id=%s", (category_id, user["id"]))
            if cur.rowcount == 0:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Kategori tidak ditemukan"))
    return ok({"deleted": category_id})
