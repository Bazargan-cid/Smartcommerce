"""Marketplace import endpoints — 3-step flow.

Step 1  POST /api/imports/preview  (file)                    -> detected channel/headers/mapping + first 5 rows
Step 2  POST /api/imports/dry-run  (file + body Form JSON)   -> summary, nothing written
Step 3  POST /api/imports/confirm (file + body Form JSON)    -> commit, dedup, recalc segments
GET     /api/imports/mappings/{channel}                      -> last saved mapping for this owner
PUT     /api/imports/mappings/{channel}                      -> save mapping
GET     /api/imports/errors.csv?token=...                    -> download last dry-run errors
"""
import json
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel

from helpers import db, ok, fail
from importer import read_report, auto_map_headers, MAX_FILE_BYTES
from import_engine import process_rows, ensure_import_tables, errors_to_csv

from routers.auth import get_current_user

router = APIRouter(tags=["imports"])

# in-memory error blobs keyed by token (short-lived, per user)
_ERROR_BLOBS: dict[str, tuple[int, str]] = {}

REQUIRED_FIELDS = ["order_id", "order_date", "product_name", "quantity", "status"]
OPTIONAL_FIELDS = ["customer_name", "customer_email", "customer_phone", "sku", "unit_price"]


def _read_upload(file: UploadFile) -> bytes:
    raw = file.file.read(MAX_FILE_BYTES + 1)
    if len(raw) > MAX_FILE_BYTES:
        raise HTTPException(400, detail=fail(
            "FILE_TOO_LARGE",
            f"File exceeds {MAX_FILE_BYTES // (1024 * 1024)} MB — please split it"))
    if not raw:
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "Empty file"))
    return raw


def _validate_mapping(mapping: dict, headers: list):
    for field in REQUIRED_FIELDS:
        idx = mapping.get(field)
        if idx is None or not isinstance(idx, int) or idx < 0 or idx >= len(headers):
            raise HTTPException(400, detail=fail(
                "MAPPING_INCOMPLETE",
                f"Required field '{field}' is not mapped to a column"))
    return {f: i for f, i in mapping.items()
            if f in REQUIRED_FIELDS + OPTIONAL_FIELDS and isinstance(i, int)
            and 0 <= i < len(headers)}


def _parse_body(body: str) -> dict:
    if not body:
        raise HTTPException(400, detail=fail(
            "VALIDATION_ERROR", "mapping JSON in the 'body' form field is required"))
    try:
        payload = json.loads(body)
    except json.JSONDecodeError:
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "body is not valid JSON"))
    if not isinstance(payload, dict):
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "body must be a JSON object"))
    return payload


@router.post("/imports/preview")
async def preview(file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    """Step 1: detect encoding/delimiter/header, guess channel + mapping, show 5 rows."""
    raw = _read_upload(file)
    # .xlsx didukung via openpyxl (read_only) — read_report menangani keduanya
    headers, rows, channel_guess, encoding, delimiter = read_report(raw)
    if not headers:
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "No header row detected"))
    mapping = auto_map_headers(headers, channel_guess)
    # a saved mapping for this owner+channel overrides the guesses
    with db() as conn:
        with conn.cursor() as cur:
            ensure_import_tables(cur)
            cur.execute(
                "SELECT mapping FROM import_mappings WHERE owner_id = %s AND channel = %s",
                (user["id"], channel_guess))
            row = cur.fetchone()
    saved = False
    if row:
        saved_mapping = row["mapping"]
        if isinstance(saved_mapping, str):
            saved_mapping = json.loads(saved_mapping)
        mapping = {k: v for k, v in saved_mapping.items() if isinstance(v, int)}
        saved = True
    return ok({
        "channel_guess": channel_guess,
        "encoding": encoding, "delimiter": delimiter,
        "headers": headers,
        "mapping": mapping,
        "mapping_saved": saved,
        "sample_rows": rows[:5],
        "total_rows": len(rows),
        "required_fields": REQUIRED_FIELDS,
        "optional_fields": OPTIONAL_FIELDS,
        "missing_required": [f for f in REQUIRED_FIELDS if f not in mapping],
    })


@router.post("/imports/dry-run")
async def dry_run(file: UploadFile = File(...), body: str = Form(""),
                  user: dict = Depends(get_current_user)):
    """Step 2: validate the whole file with the given mapping — nothing written."""
    raw = _read_upload(file)
    payload = _parse_body(body)
    channel = payload.get("channel", "generic")
    headers, rows, _, _, _ = read_report(raw)
    mapping = _validate_mapping(payload.get("mapping", {}), headers)
    summary = process_rows(user["id"], channel, rows, mapping, dry_run=True)
    if "fatal" in summary:
        raise HTTPException(400, detail=fail("TOO_MANY_ROWS", summary["fatal"]))
    token = None
    if summary["errors"]:
        token = uuid.uuid4().hex
        _ERROR_BLOBS[token] = (user["id"], errors_to_csv(summary["errors"]))
    summary["errors_token"] = token
    return ok(summary)


@router.post("/imports/confirm")
async def confirm(file: UploadFile = File(...), body: str = Form(""),
                  user: dict = Depends(get_current_user)):
    """Step 3: commit. Dedup by external_order_id; re-importing the same file
    adds zero duplicate orders."""
    raw = _read_upload(file)
    payload = _parse_body(body)
    channel = payload.get("channel", "generic")
    headers, rows, _, _, _ = read_report(raw)
    mapping = _validate_mapping(payload.get("mapping", {}), headers)
    # remember this mapping for next time
    with db() as conn:
        with conn.cursor() as cur:
            ensure_import_tables(cur)
            cur.execute(
                "INSERT INTO import_mappings (owner_id, channel, mapping) VALUES (%s,%s,%s) "
                "ON DUPLICATE KEY UPDATE mapping = VALUES(mapping)",
                (user["id"], channel, json.dumps(mapping)))
    summary = process_rows(user["id"], channel, rows, mapping, dry_run=False)
    if "fatal" in summary:
        raise HTTPException(400, detail=fail("TOO_MANY_ROWS", summary["fatal"]))
    token = None
    if summary["errors"]:
        token = uuid.uuid4().hex
        _ERROR_BLOBS[token] = (user["id"], errors_to_csv(summary["errors"]))
    summary["errors_token"] = token
    return ok(summary)


@router.get("/imports/errors.csv")
def download_errors(token: str, user: dict = Depends(get_current_user)):
    blob = _ERROR_BLOBS.get(token)
    if not blob or blob[0] != user["id"]:
        raise HTTPException(404, detail=fail("NOT_FOUND", "Error file not found or expired"))
    return PlainTextResponse(blob[1], media_type="text/csv",
                             headers={"Content-Disposition":
                                      "attachment; filename=import_errors.csv"})


@router.get("/imports/mappings/{channel}")
def get_mapping(channel: str, user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            ensure_import_tables(cur)
            cur.execute(
                "SELECT mapping, updated_at FROM import_mappings "
                "WHERE owner_id = %s AND channel = %s", (user["id"], channel))
            row = cur.fetchone()
    if not row:
        return ok({"mapping": None})
    m = row["mapping"]
    if isinstance(m, str):
        m = json.loads(m)
    return ok({"mapping": m, "updated_at": str(row["updated_at"])})


class MappingIn(BaseModel):
    channel: str
    mapping: dict


@router.put("/imports/mappings/{channel}")
def save_mapping(channel: str, body: MappingIn, user: dict = Depends(get_current_user)):
    if body.channel != channel:
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "channel mismatch"))
    with db() as conn:
        with conn.cursor() as cur:
            ensure_import_tables(cur)
            cur.execute(
                "INSERT INTO import_mappings (owner_id, channel, mapping) VALUES (%s,%s,%s) "
                "ON DUPLICATE KEY UPDATE mapping = VALUES(mapping)",
                (user["id"], channel, json.dumps(body.mapping)))
    return ok({"saved": True})
