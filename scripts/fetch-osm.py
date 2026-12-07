"""Download and cache a small OSM extract. Python's stdlib honors Windows proxy settings."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import sys
import time
from datetime import datetime, timezone
import urllib.request
import urllib.error

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "osm"
API = "https://api.openstreetmap.org/api/0.6"
MAX_BYTES = 25_000_000


def dump(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def relevant_relation(element: dict) -> bool:
    tags = element.get("tags", {})
    return tags.get("type") == "multipolygon" and (
        ("building" in tags and tags["building"] != "no")
        or tags.get("natural") in {"water", "wood"}
        or tags.get("waterway") == "riverbank"
        or tags.get("leisure") in {"park", "garden"}
        or tags.get("landuse") in {"grass", "forest", "recreation_ground"}
    )


def download(url: str, destination: Path, refresh: bool) -> dict:
    if destination.exists() and not refresh:
        return json.loads(destination.read_text(encoding="utf-8"))
    print(f"Downloading {url}", flush=True)
    req = urllib.request.Request(url, headers={
        "User-Agent": "VladikavkazCityPrototype/0.1 (small cached district extract)",
        "Accept": "application/json",
    })
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                content = response.read(MAX_BYTES + 1)
            break
        except (urllib.error.URLError, TimeoutError, OSError):
            if attempt == 2:
                raise RuntimeError("OSM download failed after three attempts; rerun to resume the cached extract") from None
            print(f"Temporary network failure; retry {attempt + 2}/3", flush=True)
            time.sleep(2 + attempt * 2)
    if len(content) > MAX_BYTES:
        raise RuntimeError("OSM response exceeds the 25 MB extract limit")
    data = json.loads(content)
    if not isinstance(data.get("elements"), list):
        raise RuntimeError("OSM response has no element list")
    dump(destination, data)
    return data


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh", action="store_true", help="Explicitly download a new snapshot")
    args = parser.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)
    config = json.loads((ROOT / "config" / "district.json").read_text(encoding="utf-8"))
    snapshot_path = RAW / "snapshot.json"
    manifest_path = RAW / "manifest.json"
    if snapshot_path.exists() and manifest_path.exists() and not args.refresh:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        if manifest["bbox"] != config["bbox"]:
            raise RuntimeError("Cached bounds differ from config; use --refresh explicitly")
        if sha(snapshot_path) != manifest["sha256"]:
            raise RuntimeError("Cached snapshot checksum mismatch; refusing to use modified data")
        print(f"Using verified cache: {len(json.loads(snapshot_path.read_text(encoding='utf-8'))['elements'])} OSM elements")
        return

    started = datetime.now(timezone.utc).isoformat()
    bbox = ",".join(str(value) for value in config["bbox"])
    source_url = f"{API}/map.json?bbox={bbox}"
    initial = download(source_url, RAW / "downloads" / "map.json", args.refresh)
    index = {(e["type"], e["id"]): e for e in initial["elements"]}
    requests = [{"url": source_url, "file": "downloads/map.json"}]
    unresolved = []
    # The bbox API returns relations without all their members. Complete only
    # local surface relations, never administrative boundaries or transit routes.
    for relation in sorted((e for e in initial["elements"] if e["type"] == "relation" and relevant_relation(e)), key=lambda e: e["id"]):
        missing = [m for m in relation.get("members", []) if (m["type"], m["ref"]) not in index]
        if not missing:
            continue
        if len(relation.get("members", [])) > 512:
            unresolved.append({"osmId": f"relation/{relation['id']}", "reason": "more-than-512-members", "missing": len(missing)})
            continue
        time.sleep(0.25)
        url = f"{API}/relation/{relation['id']}/full.json"
        relative = f"downloads/relation-{relation['id']}.json"
        full = download(url, RAW / relative, args.refresh)
        requests.append({"url": url, "file": relative})
        for element in full["elements"]:
            key = (element["type"], element["id"])
            if key not in index or element.get("version", 0) >= index[key].get("version", 0):
                index[key] = element
        remaining = [m for m in relation.get("members", []) if (m["type"], m["ref"]) not in index]
        if remaining:
            unresolved.append({"osmId": f"relation/{relation['id']}", "reason": "incomplete-after-full-request", "missing": len(remaining)})

    snapshot = {key: value for key, value in initial.items() if key != "elements"}
    snapshot["elements"] = sorted(index.values(), key=lambda e: (e["type"], e["id"]))
    dump(snapshot_path, snapshot)
    finished = datetime.now(timezone.utc).isoformat()
    dump(manifest_path, {
        "schemaVersion": 1,
        "bbox": config["bbox"],
        "retrievalStartedAt": started,
        "retrievedAt": finished,
        "sha256": sha(snapshot_path),
        "bytes": snapshot_path.stat().st_size,
        "requests": requests,
        "counts": {kind: sum(e["type"] == kind for e in index.values()) for kind in ["node", "way", "relation"]},
        "unresolvedSurfaceRelations": unresolved,
        "copyright": "© OpenStreetMap contributors",
        "attributionUrl": "https://www.openstreetmap.org/copyright",
        "license": "ODbL-1.0",
        "licenseUrl": "https://opendatacommons.org/licenses/odbl/1-0/",
        "note": "Read-only bbox extract plus completed surface relations, retrieved over a time interval, not a transactional historical snapshot.",
    })
    print(json.dumps({"elements": len(index), "requests": len(requests), "unresolved": unresolved, "sha256": sha(snapshot_path)}, ensure_ascii=False))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
