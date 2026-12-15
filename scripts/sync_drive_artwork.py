#!/usr/bin/env python3
"""
sync_drive_artwork.py

Automated sync script that monitors the Google Drive folder "matmatera-incoming".

Easiest way to add art (no note needed): drop the image into one of the section
subfolders Paintings, Pastels, Drawings or Digital. The folder sets the section and
default medium; the file name is the title. Optional: "Title - Medium, 9x12".
Loose images in matmatera-incoming itself still work with a same-named note file.

For each new artwork:
  1. Downloads and converts image to optimized .webp (max 1600px longest edge, q=82)
  2. Saves into the section folder: assets/paintings, assets/pastels, assets/drawings or assets/digital
  3. Inserts a new <figure class="work"> at the top of the matching section in index.html (the Artwork page)
     (and in index.html if it is an oil painting / Paintings section)
  4. Moves processed Drive files into a "processed" subfolder inside "matmatera-incoming"
"""

import io
import json
import os
import re
import sys
import unicodedata
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageOps

try:
    from google.oauth2 import service_account
    from googleapiclient.discovery import build
    from googleapiclient.http import MediaIoBaseDownload
except ImportError:
    print("Google client libraries not installed. Run: pip install -r scripts/requirements.txt")
    sys.exit(1)

SCOPES = ["https://www.googleapis.com/auth/drive"]
ROOT_DIR = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT_DIR / "assets"
# Section id in artwork.html -> (asset folder, word used in alt text)
SECTION_FOLDERS = {
    "oils": ("paintings", "painting"),
    "pastels": ("pastels", "pastel"),
    "charcoal": ("drawings", "drawing"),
    "digital": ("digital", "digital painting"),
}
ARTWORK_HTML = ROOT_DIR / "index.html"  # the Artwork page is the front page (artwork.html only redirects)
INDEX_HTML = ROOT_DIR / "index.html"

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".bmp", ".heic"}
NOTE_EXTENSIONS = {".txt", ".json", ".md"}


def slugify(text: str) -> str:
    """Convert text to a clean lowercase URL/filename slug."""
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    text = re.sub(r"[^\w\s-]", "", text).strip().lower()
    slug = re.sub(r"[-\s]+", "-", text)
    return slug or "untitled"


def escape_html(text: str) -> str:
    """HTML-escape strings matching the existing site's entity style."""
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#x27;")
    )


def get_drive_service():
    """Authenticate and return the Google Drive API service."""
    creds_env = os.environ.get("GOOGLE_DRIVE_CREDENTIALS", "").strip()
    if not creds_env:
        cred_file = ROOT_DIR / "credentials.json"
        if cred_file.exists():
            creds_env = cred_file.read_text(encoding="utf-8")

    if not creds_env:
        print("[Notice] GOOGLE_DRIVE_CREDENTIALS environment variable is not set.")
        print("Please configure GOOGLE_DRIVE_CREDENTIALS with your Google Service Account JSON.")
        return None

    try:
        if creds_env.startswith("{"):
            info = json.loads(creds_env)
            credentials = service_account.Credentials.from_service_account_info(info, scopes=SCOPES)
        else:
            credentials = service_account.Credentials.from_service_account_file(creds_env, scopes=SCOPES)
        return build("drive", "v3", credentials=credentials)
    except Exception as e:
        print(f"[Error] Failed to initialize Google Drive service: {e}")
        return None


def find_or_create_folder(service, name: str, parent_id: Optional[str] = None) -> Optional[str]:
    """Find a folder by name, optionally under parent_id, or create it if under parent."""
    query_parts = [
        f"name = '{name}'",
        "mimeType = 'application/vnd.google-apps.folder'",
        "trashed = false",
    ]
    if parent_id:
        query_parts.append(f"'{parent_id}' in parents")

    q = " and ".join(query_parts)
    results = service.files().list(
        q=q,
        fields="files(id, name)",
        spaces="drive",
        supportsAllDrives=True,
        includeItemsFromAllDrives=True,
    ).execute()
    files = results.get("files", [])

    if files:
        return files[0]["id"]

    if parent_id:
        # Create subfolder inside parent
        meta = {
            "name": name,
            "mimeType": "application/vnd.google-apps.folder",
            "parents": [parent_id],
        }
        created = service.files().create(
            body=meta,
            fields="id",
            supportsAllDrives=True,
        ).execute()
        return created.get("id")

    return None


def list_folder_contents(service, folder_id: str) -> List[Dict]:
    """List all non-folder, non-trashed files directly inside folder_id."""
    q = f"'{folder_id}' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed = false"
    items = []
    page_token = None

    while True:
        resp = service.files().list(
            q=q,
            fields="nextPageToken, files(id, name, mimeType, size, description)",
            spaces="drive",
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
            pageToken=page_token,
        ).execute()
        items.extend(resp.get("files", []))
        page_token = resp.get("nextPageToken")
        if not page_token:
            break

    return items


def download_file_bytes(service, file_meta: Dict) -> bytes:
    """Download file content into bytes, handling Google Docs if needed."""
    file_id = file_meta["id"]
    mime_type = file_meta.get("mimeType", "")

    if mime_type == "application/vnd.google-apps.document":
        req = service.files().export_media(fileId=file_id, mimeType="text/plain")
    else:
        req = service.files().get_media(fileId=file_id, supportsAllDrives=True)

    stream = io.BytesIO()
    downloader = MediaIoBaseDownload(stream, req)
    done = False
    while not done:
        _, done = downloader.next_chunk()

    return stream.getvalue()


def parse_metadata(raw_text: str, fallback_title: str) -> Dict[str, str]:
    """
    Parse metadata from JSON or key-value text lines.
    Expected fields: Title, Medium, Dimensions, Section, Alt.
    """
    data = {
        "title": fallback_title,
        "medium": "Oil on wood",
        "dimensions": "",
        "section": "Paintings",
        "alt": "",
    }

    raw = raw_text.strip()
    if not raw:
        return data

    # Attempt JSON parsing
    if raw.startswith("{") and raw.endswith("}"):
        try:
            parsed = json.loads(raw)
            for k, v in parsed.items():
                k_lower = k.lower().strip()
                if k_lower in data and v:
                    data[k_lower] = str(v).strip()
            return data
        except json.JSONDecodeError:
            pass

    # Key-value line parsing
    for line in raw.splitlines():
        line = line.strip()
        if not line or ":" not in line:
            continue
        key, val = line.split(":", 1)
        key = key.lower().strip()
        val = val.strip()
        if not val:
            continue
        if key in ("title", "name"):
            data["title"] = val
        elif key in ("medium", "media", "material"):
            data["medium"] = val
        elif key in ("dimensions", "dimension", "size"):
            data["dimensions"] = val
        elif key in ("section", "category", "type"):
            data["section"] = val
        elif key in ("alt", "description", "caption"):
            data["alt"] = val

    return data


def optimize_image(image_bytes: bytes, dest_path: Path) -> Tuple[int, int]:
    """
    Optimize and convert image to .webp (max 1600px longest edge, quality 82).
    Returns (width, height) of the saved image.
    """
    with Image.open(io.BytesIO(image_bytes)) as img:
        img = ImageOps.exif_transpose(img)

        # Scale down if longest edge exceeds 1600px
        max_edge = 1600
        w, h = img.size
        longest = max(w, h)
        if longest > max_edge:
            scale = max_edge / longest
            new_w = max(1, round(w * scale))
            new_h = max(1, round(h * scale))
            img = img.resize((new_w, new_h), Image.Resampling.LANCZOS)

        # Convert modes if needed for WebP
        if img.mode in ("CMYK", "P"):
            img = img.convert("RGB")

        dest_path.parent.mkdir(parents=True, exist_ok=True)
        img.save(dest_path, "WEBP", quality=82, method=6)

        return img.size


def resolve_section_id(section_name: str) -> str:
    """Map human section name to section id in artwork.html."""
    s = section_name.lower().strip()
    if "pastel" in s:
        return "pastels"
    elif "charcoal" in s or "draw" in s:
        return "charcoal"
    elif "digital" in s:
        return "digital"
    return "oils"


def build_figure_html(src: str, title: str, medium: str, alt: str, width: int, height: int) -> str:
    """Construct HTML figure block matching the existing site pattern."""
    esc_src = escape_html(src)
    esc_title = escape_html(title)
    esc_medium = escape_html(medium)
    esc_alt = escape_html(alt)

    return (
        f'<figure class="work">'
        f'<a class="zoom" href="{esc_src}" data-title="{esc_title}" data-medium="{esc_medium}">'
        f'<img src="{esc_src}" alt="{esc_alt}" width="{width}" height="{height}" '
        f'style="--w:{width}px" loading="lazy" decoding="async"></a>'
        f'<figcaption><span class="t">{esc_title}</span><span class="m">{esc_medium}</span></figcaption>'
        f"</figure>"
    )


def insert_into_artwork_html(figure_html: str, section_id: str) -> bool:
    """Insert figure entry at top of section in artwork.html."""
    if not ARTWORK_HTML.exists():
        print(f"[Error] {ARTWORK_HTML} not found.")
        return False

    content = ARTWORK_HTML.read_text(encoding="utf-8")

    # Match section and its inner <div class="works">
    pattern = rf'(<section\b[^>]*\bid=["\']{re.escape(section_id)}["\'][^>]*>[\s\S]*?\n<div class="works">)(\s*)'
    match = re.search(pattern, content)
    if not match:
        print(f"[Error] Could not find <div class=\"works\"> inside section id '{section_id}' in artwork.html.")
        return False

    replacement = f"{match.group(1)}\n{figure_html}\n"
    new_content = content[: match.start()] + replacement + content[match.end() :]
    ARTWORK_HTML.write_text(new_content, encoding="utf-8")
    return True


def insert_into_index_html(figure_html: str) -> bool:
    """Insert figure entry at top of Paintings section in index.html."""
    if not INDEX_HTML.exists():
        print(f"[Error] {INDEX_HTML} not found.")
        return False

    content = INDEX_HTML.read_text(encoding="utf-8")

    pattern = r'(<section\b[^>]*aria-labelledby=["\']paintings["\'][^>]*>[\s\S]*?\n<div class="works">)(\s*)'
    match = re.search(pattern, content)
    if not match:
        # Fallback search for section with Paintings heading
        pattern = r'(<h2\b[^>]*id=["\']paintings["\'][^>]*>[\s\S]*?\n<div class="works">)(\s*)'
        match = re.search(pattern, content)
        if not match:
            print("[Error] Could not find Paintings <div class=\"works\"> in index.html.")
            return False

    replacement = f"{match.group(1)}\n{figure_html}\n"
    new_content = content[: match.start()] + replacement + content[match.end() :]
    INDEX_HTML.write_text(new_content, encoding="utf-8")
    return True


def move_file_to_processed(service, file_id: str, incoming_folder_id: str, processed_folder_id: str):
    """Move a file from matmatera-incoming into the processed subfolder."""
    service.files().update(
        fileId=file_id,
        addParents=processed_folder_id,
        removeParents=incoming_folder_id,
        fields="id, parents",
        supportsAllDrives=True,
    ).execute()


# Drop-in subfolders of matmatera-incoming: the folder sets the section and the
# default medium, so no note file is needed. Order = how they are listed in Drive.
SECTION_SUBFOLDERS = [
    ("Paintings", "Paintings", "Oil on wood"),
    ("Pastels", "Pastels", "Oil pastel"),
    ("Drawings", "Drawings", "Charcoal"),
    ("Digital", "Digital", "Digital"),
]

DIMENSIONS_RE = re.compile(r"^\s*\d+(\.\d+)?\s*(\"|in)?\s*[x\u00d7]\s*\d+(\.\d+)?\s*(\"|in)?\s*$", re.I)


def title_from_stem(stem: str) -> str:
    """Turn a file name into a title: keep the user's capitals if any, else capitalize words.
    An all-lowercase name is a file-style name ('childs-gallery'): its hyphens become spaces too."""
    text = re.sub(r"[_]+", " ", stem).strip()
    if text and text == text.lower():
        text = re.sub(r"-+", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    if text and text == text.lower():
        text = " ".join(w[:1].upper() + w[1:] for w in text.split(" "))
    return text or "Untitled"


def title_from_description(desc: Optional[str]) -> str:
    """A short one-line Drive description is the title as it should read ('Child's Gallery'),
    for what a file name can't hold, such as an apostrophe."""
    d = (desc or "").strip()
    if not d or "\n" in d or len(d) > 80:
        return ""
    return d


def parse_file_name(stem: str) -> Dict[str, str]:
    """
    'Pebbles' -> title only.
    'Pebbles - Charcoal on paper, 9x12' -> title, medium, dimensions.
    The part after the first ' - ' is the medium; a trailing 'NxM' piece is the size.
    """
    out = {"title": "", "medium": "", "dimensions": ""}
    head, sep, tail = stem.partition(" - ")
    out["title"] = title_from_stem(head)
    if sep and tail.strip():
        parts = [p.strip() for p in tail.split(",") if p.strip()]
        if parts and DIMENSIONS_RE.match(parts[-1]):
            out["dimensions"] = parts.pop()
        if parts:
            medium = ", ".join(parts)
            out["medium"] = medium[:1].upper() + medium[1:]
    return out


def split_items(items: List[Dict]) -> Tuple[List[Dict], Dict[str, Dict]]:
    image_files, note_files = [], {}
    for item in items:
        name = item["name"]
        ext = Path(name).suffix.lower()
        base = Path(name).stem.lower().strip()
        if ext in IMAGE_EXTENSIONS or item.get("mimeType", "").startswith("image/"):
            image_files.append(item)
        elif ext in NOTE_EXTENSIONS or item.get("mimeType") == "application/vnd.google-apps.document":
            note_files[base] = item
    return image_files, note_files


def publish_images(service, image_files, note_files, parent_id, processed_id,
                   section_name: Optional[str] = None, default_medium: Optional[str] = None) -> int:
    count = 0
    for img_item in image_files:
        img_name = img_item["name"]
        stem = Path(img_name).stem
        base_clean = stem.lower().strip()

        note_item = note_files.get(base_clean)
        if not note_item and len(note_files) == 1 and len(image_files) == 1:
            note_item = list(note_files.values())[0]

        note_text = ""
        if note_item:
            try:
                note_text = download_file_bytes(service, note_item).decode("utf-8", errors="replace")
                note_text = note_text.replace("\ufeff", "")
            except Exception as e:
                print(f"[Warning] Failed to download note {note_item['name']}: {e}")

        from_name = parse_file_name(stem)
        if title_from_description(img_item.get("description")):
            from_name["title"] = title_from_description(img_item.get("description"))
        metadata = parse_metadata(note_text, fallback_title=from_name["title"])
        note_has = {k: bool(re.search(rf"^\s*{k}\s*:", note_text, re.I | re.M)) for k in ("medium", "dimensions", "section")}

        if section_name and not note_has["section"]:
            metadata["section"] = section_name
        if not note_has["medium"]:
            metadata["medium"] = from_name["medium"] or default_medium or metadata["medium"]
        if not note_has["dimensions"] and from_name["dimensions"]:
            metadata["dimensions"] = from_name["dimensions"]

        title = metadata["title"]
        medium = metadata["medium"]
        dimensions = metadata["dimensions"]
        alt = metadata["alt"]

        section_id = resolve_section_id(metadata["section"])
        folder, kind = SECTION_FOLDERS[section_id]
        art_dir = ASSETS_DIR / folder
        art_dir.mkdir(parents=True, exist_ok=True)

        if not alt:
            alt = f"{title}, {medium[:1].lower() + medium[1:]}, by Mat Matera"
            if dimensions:
                alt += f" ({dimensions})"

        slug_base = slugify(title) or slugify(stem)
        slug = slug_base
        dest_path = art_dir / f"{slug}.webp"
        counter = 2
        while dest_path.exists():
            slug = f"{slug_base}-{counter}"
            dest_path = art_dir / f"{slug}.webp"
            counter += 1

        print(f"Downloading {img_name}...")
        img_bytes = download_file_bytes(service, img_item)
        print(f"Optimizing to WebP ({dest_path.name})...")
        width, height = optimize_image(img_bytes, dest_path)

        figure_html = build_figure_html(f"assets/{folder}/{slug}.webp", title, medium, alt, width, height)
        print(f"Updating index.html (section: {section_id})...")
        insert_into_artwork_html(figure_html, section_id)

        print(f"Moving {img_name} to 'processed'...")
        move_file_to_processed(service, img_item["id"], parent_id, processed_id)
        if note_item:
            move_file_to_processed(service, note_item["id"], parent_id, processed_id)
            note_files.pop(Path(note_item["name"]).stem.lower().strip(), None)

        count += 1
        print(f"Published '{title}' ({medium}) in {section_id} as {slug}.webp")
    return count


def sync():
    """Main workflow: scan incoming folder and its section subfolders, update site."""
    service = get_drive_service()
    if not service:
        # Exit with 0 so unattended workflows don't fail before credentials are provided
        sys.exit(0)

    incoming_id = find_or_create_folder(service, "matmatera-incoming")
    if not incoming_id:
        print("[Notice] Folder 'matmatera-incoming' not found in Google Drive.")
        print("Please create 'matmatera-incoming' and share it with your service account email.")
        sys.exit(0)

    processed_id = find_or_create_folder(service, "processed", parent_id=incoming_id)
    if not processed_id:
        print("[Error] Failed to find or create 'processed' subfolder.")
        sys.exit(1)

    total = 0

    # 1. Section subfolders: folder = section, file name = title (no note needed).
    for folder_name, section_name, default_medium in SECTION_SUBFOLDERS:
        folder_id = find_or_create_folder(service, folder_name, parent_id=incoming_id)
        if not folder_id:
            continue
        images, notes = split_items(list_folder_contents(service, folder_id))
        if images:
            print(f"Found {len(images)} image(s) in '{folder_name}'.")
            total += publish_images(service, images, notes, folder_id, processed_id,
                                    section_name=section_name, default_medium=default_medium)

    # 2. Loose files in matmatera-incoming itself (older way: a note sets the section).
    images, notes = split_items(list_folder_contents(service, incoming_id))
    if images:
        print(f"Found {len(images)} image(s) directly in 'matmatera-incoming'.")
        total += publish_images(service, images, notes, incoming_id, processed_id)

    print(f"\nCompleted sync: {total} artwork(s) published.")


if __name__ == "__main__":
    sync()
