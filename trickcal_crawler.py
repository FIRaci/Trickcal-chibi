#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Trickcal Chibi Go! Spine Model & Character Asset Crawler
Crawls and downloads Spine 4.1 2D models (.skel, .atlas, .png, avatar) for Trickcal: Chibi Go! characters
from https://lootandwaifus.com/trickcal-chibi-go-characters/
"""

import os
import sys
import json
import re
import html
import time
import argparse
import concurrent.futures
from typing import List, Dict, Optional, Tuple
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from bs4 import BeautifulSoup

# Ensure utf-8 output on Windows consoles
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
DOWNLOADS_DIR = os.path.join(ROOT_DIR, "downloads")
INDEX_FILE = os.path.join(ROOT_DIR, "characters_index.json")
JS_DATA_FILE = os.path.join(ROOT_DIR, "web", "js", "characters_data.js")
BASE_URL = "https://lootandwaifus.com"
ROSTER_URL = f"{BASE_URL}/trickcal-chibi-go-characters/"

DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Referer": "https://lootandwaifus.com/"
}


def create_session() -> requests.Session:
    """Create a robust requests Session with automatic retries."""
    session = requests.Session()
    retries = Retry(
        total=4,
        backoff_factor=0.6,
        status_forcelist=[500, 502, 503, 504, 429],
        raise_on_status=False
    )
    adapter = HTTPAdapter(max_retries=retries, pool_connections=20, pool_maxsize=20)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    session.headers.update(DEFAULT_HEADERS)
    return session


def sanitize_folder_name(name: str) -> str:
    """Sanitize character name for safe filesystem directory creation."""
    clean = re.sub(r'[\\/*?:"<>|]', "", name).strip()
    return clean or "Unnamed_Character"


def parse_character_classes(classes_str: str) -> Dict[str, str]:
    """Parse class attribute tags for personality, rarity, race, position, damage, server, etc."""
    tokens = set(classes_str.lower().split())
    
    # Rarity
    rarity = "SSR"
    if "ssr" in tokens:
        rarity = "SSR"
    elif "sr" in tokens:
        rarity = "SR"
    elif "r" in tokens:
        rarity = "R"
        
    # Personality / Element
    personalities = ["composed", "gloomy", "vivacious", "mad", "pure", "cool", "jolly"]
    personality = "Other"
    for p in personalities:
        if p in tokens or f"element-{p}" in tokens:
            personality = p.capitalize()
            break
            
    # Position
    positions = ["front", "middle", "back"]
    position = "Middle"
    for pos in positions:
        if pos in tokens:
            position = pos.capitalize()
            break
            
    # Damage Type
    damage = "Physical"
    if "magic" in tokens:
        damage = "Magic"
    elif "physical" in tokens:
        damage = "Physical"
        
    # Role
    roles = ["support", "tank", "dealer", "warrior", "mage", "ranger", "assassin"]
    role = "Dealer"
    for r in roles:
        if r in tokens:
            role = r.capitalize()
            break
            
    # Race
    races = ["elves", "dragons", "witches", "spirits", "furry", "ghosts", "fairies", "monsters", "beast", "undead", "human"]
    race = "Unknown"
    for rc in races:
        if rc in tokens:
            race = rc.capitalize()
            break
            
    # Server
    server = "Global & KR"
    if "global" in tokens and "kr" not in tokens:
        server = "Global"
    elif "kr" in tokens and "global" not in tokens:
        server = "KR"

    return {
        "rarity": rarity,
        "personality": personality,
        "position": position,
        "damage": damage,
        "role": role,
        "race": race,
        "server": server
    }


def scan_character_roster(session: requests.Session) -> List[Dict]:
    """Scan the main Trickcal roster page and return base character info list."""
    print(f"[*] Scanning character roster from {ROSTER_URL}...")
    resp = session.get(ROSTER_URL, timeout=15)
    resp.raise_for_status()

    soup = BeautifulSoup(resp.text, "html.parser")
    cards = soup.find_all("a", href=re.compile(r"/character/[^/]+-trickcal"))
    print(f"[+] Found {len(cards)} character entries.")

    characters = []
    seen_hrefs = set()

    for c in cards:
        href = c.get("href", "").strip()
        if not href or href in seen_hrefs:
            continue
        seen_hrefs.add(href)

        char_id = c.get("data-character-id", "")
        raw_name = c.get("data-character-name", "").strip()
        if not raw_name:
            h2 = c.find("h2")
            raw_name = h2.get_text(strip=True) if h2 else c.get_text(strip=True)

        classes = c.get("class", [])
        classes_str = " ".join(classes) if isinstance(classes, list) else str(classes)
        meta_tags = parse_character_classes(classes_str)

        img = c.find("img")
        avatar = img.get("src", "") if img else ""
        if avatar and not avatar.startswith("http"):
            avatar = f"{BASE_URL}{avatar}"

        characters.append({
            "id": char_id,
            "name": raw_name,
            "href": href,
            "detail_url": f"{BASE_URL}{href}" if not href.startswith("http") else href,
            "avatar": avatar,
            "classes_raw": classes_str,
            **meta_tags
        })

    return characters


def fetch_character_detail(char: Dict, session: requests.Session) -> Dict:
    """Fetch individual character page to extract data-skins and spine asset URLs."""
    url = char["detail_url"]
    try:
        r = session.get(url, timeout=12)
        if r.status_code == 200:
            match = re.search(r'data-skins="([^"]+)"', r.text)
            skins = []
            if match:
                raw_json = html.unescape(match.group(1))
                parsed_skins = json.loads(raw_json)
                for s in parsed_skins:
                    atlas = s.get("atlas", "")
                    skel = s.get("skel", "")
                    if atlas and not atlas.startswith("http"):
                        atlas = f"{BASE_URL}{atlas}"
                    if skel and not skel.startswith("http"):
                        skel = f"{BASE_URL}{skel}"
                    skins.append({
                        "id": s.get("id", "base"),
                        "label": s.get("label", "Base"),
                        "atlas": atlas,
                        "skel": skel
                    })
            char["skins"] = skins
            
            # If avatar was missing, try extracting from detail page
            if not char.get("avatar"):
                av_match = re.search(r'<img[^>]+src="([^"]+/characters/trickcal/[^"]+)"', r.text)
                if av_match:
                    av_url = av_match.group(1)
                    char["avatar"] = f"{BASE_URL}{av_url}" if not av_url.startswith("http") else av_url
        else:
            char["skins"] = []
            char["error"] = f"HTTP {r.status_code}"
    except Exception as e:
        char["skins"] = []
        char["error"] = str(e)

    return char


def scan_all_characters(max_workers: int = 10) -> List[Dict]:
    """Scan and fetch details for all Trickcal Chibi characters concurrently."""
    session = create_session()
    roster = scan_character_roster(session)

    print(f"[*] Fetching Spine model details for {len(roster)} characters (threads={max_workers})...")
    start_time = time.time()
    results = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = {executor.submit(fetch_character_detail, c, session): c for c in roster}
        completed = 0
        for future in concurrent.futures.as_completed(futures):
            completed += 1
            res = future.result()
            results.append(res)
            skin_count = len(res.get("skins", []))
            print(f"[{completed}/{len(roster)}] {res['name']}: {skin_count} skin(s)")

    # Sort characters by name
    results.sort(key=lambda x: x["name"])

    # Save to JSON
    with open(INDEX_FILE, "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    print(f"[+] Saved index to {INDEX_FILE} (took {time.time()-start_time:.2f}s)")

    # Save to JS data file for instant browser loading
    os.makedirs(os.path.dirname(JS_DATA_FILE), exist_ok=True)
    with open(JS_DATA_FILE, "w", encoding="utf-8") as f:
        f.write(f"// Trickcal Chibi Go Characters Data - Generated {time.strftime('%Y-%m-%d %H:%M:%S')}\n")
        f.write(f"window.TRICKCAL_CHARACTERS = {json.dumps(results, ensure_ascii=False, indent=2)};\n")
    print(f"[+] Saved JS data to {JS_DATA_FILE}")

    return results


def download_file(url: str, dest_path: str, session: requests.Session) -> bool:
    """Download a single file if it does not already exist."""
    if os.path.exists(dest_path) and os.path.getsize(dest_path) > 0:
        return True
    try:
        os.makedirs(os.path.dirname(dest_path), exist_ok=True)
        r = session.get(url, timeout=20)
        if r.status_code == 200:
            with open(dest_path, "wb") as f:
                f.write(r.content)
            return True
        else:
            print(f"    [!] Failed to download {url}: HTTP {r.status_code}")
            return False
    except Exception as e:
        print(f"    [!] Error downloading {url}: {e}")
        return False


def download_character_assets(char: Dict, session: requests.Session) -> Dict:
    """Download all Spine assets (atlas, skel, textures) and avatar for a single character."""
    name = char["name"]
    folder_name = sanitize_folder_name(name)
    char_dir = os.path.join(DOWNLOADS_DIR, folder_name)
    os.makedirs(char_dir, exist_ok=True)

    print(f"[*] Downloading assets for: {name} -> {char_dir}")
    skins = char.get("skins", [])
    downloaded_skins = []

    # Download avatar
    avatar_url = char.get("avatar", "")
    local_avatar = ""
    if avatar_url:
        av_ext = os.path.splitext(avatar_url.split("?")[0])[1] or ".webp"
        av_path = os.path.join(char_dir, f"avatar{av_ext}")
        if download_file(avatar_url, av_path, session):
            local_avatar = f"downloads/{folder_name}/avatar{av_ext}"

    for s in skins:
        skin_id = s.get("id", "base")
        atlas_url = s.get("atlas", "")
        skel_url = s.get("skel", "")

        local_skin = {
            "id": skin_id,
            "label": s.get("label", skin_id),
            "atlas": "",
            "skel": "",
            "textures": []
        }

        # 1. Download Atlas
        if atlas_url:
            atlas_filename = atlas_url.split("/")[-1].replace(".asset", "")
            if not atlas_filename.endswith(".atlas"):
                atlas_filename += ".atlas"
            atlas_path = os.path.join(char_dir, atlas_filename)
            if download_file(atlas_url, atlas_path, session):
                local_skin["atlas"] = f"downloads/{folder_name}/{atlas_filename}"

                # Parse texture images referenced in atlas
                try:
                    with open(atlas_path, "r", encoding="utf-8", errors="ignore") as af:
                        atlas_text = af.read()
                    png_names = [line.strip() for line in atlas_text.splitlines() if line.strip().endswith(".png")]
                    
                    base_atlas_url = atlas_url.rsplit("/", 1)[0]
                    for png_name in png_names:
                        png_url = f"{base_atlas_url}/{png_name}"
                        png_path = os.path.join(char_dir, png_name)
                        if download_file(png_url, png_path, session):
                            local_skin["textures"].append(f"downloads/{folder_name}/{png_name}")
                except Exception as ex:
                    print(f"    [!] Error parsing atlas {atlas_path}: {ex}")

        # 2. Download Skel
        if skel_url:
            skel_filename = skel_url.split("/")[-1].replace(".asset", "")
            if not skel_filename.endswith(".skel"):
                skel_filename += ".skel"
            skel_path = os.path.join(char_dir, skel_filename)
            if download_file(skel_url, skel_path, session):
                local_skin["skel"] = f"downloads/{folder_name}/{skel_filename}"

        downloaded_skins.append(local_skin)

    # Write meta.json
    meta = {
        "id": char.get("id", ""),
        "name": name,
        "rarity": char.get("rarity", ""),
        "personality": char.get("personality", ""),
        "race": char.get("race", ""),
        "role": char.get("role", ""),
        "position": char.get("position", ""),
        "damage": char.get("damage", ""),
        "server": char.get("server", ""),
        "avatar": local_avatar or avatar_url,
        "skins": downloaded_skins,
        "download_time": time.strftime("%Y-%m-%d %H:%M:%S")
    }

    with open(os.path.join(char_dir, "meta.json"), "w", encoding="utf-8") as mf:
        json.dump(meta, mf, ensure_ascii=False, indent=2)

    return meta


def download_all_characters(max_workers: int = 4):
    """Download Spine assets for all characters in the index."""
    if not os.path.exists(INDEX_FILE):
        print("[!] Index file not found. Scanning roster first...")
        scan_all_characters()

    with open(INDEX_FILE, "r", encoding="utf-8") as f:
        characters = json.load(f)

    session = create_session()
    print(f"[*] Starting batch download for {len(characters)} characters...")

    with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = {executor.submit(download_character_assets, c, session): c for c in characters}
        for future in concurrent.futures.as_completed(futures):
            c = futures[future]
            try:
                future.result()
                print(f"[+] Downloaded {c['name']}")
            except Exception as e:
                print(f"[!] Error downloading {c['name']}: {e}")


def get_download_status() -> Dict[str, bool]:
    """Check which characters have already been downloaded locally."""
    status = {}
    if not os.path.exists(INDEX_FILE):
        return status

    with open(INDEX_FILE, "r", encoding="utf-8") as f:
        characters = json.load(f)

    for c in characters:
        name = c["name"]
        folder = sanitize_folder_name(name)
        meta_file = os.path.join(DOWNLOADS_DIR, folder, "meta.json")
        status[name] = os.path.exists(meta_file)

    return status


def main():
    parser = argparse.ArgumentParser(description="Trickcal Chibi Go Spine Model Downloader")
    parser.add_argument("--scan", action="store_true", help="Scan full roster & metadata from lootandwaifus.com")
    parser.add_argument("--download-all", action="store_true", help="Download Spine assets for all characters")
    parser.add_argument("--download-char", type=str, help="Download assets for a specific character name")
    parser.add_argument("--threads", type=int, default=8, help="Number of concurrent download threads")

    args = parser.parse_args()

    if args.scan:
        scan_all_characters(max_workers=args.threads)
    elif args.download_all:
        download_all_characters(max_workers=args.threads)
    elif args.download_char:
        if not os.path.exists(INDEX_FILE):
            scan_all_characters()
        with open(INDEX_FILE, "r", encoding="utf-8") as f:
            characters = json.load(f)
        target = next((c for c in characters if c["name"].lower() == args.download_char.lower()), None)
        if target:
            session = create_session()
            download_character_assets(target, session)
        else:
            print(f"[!] Character '{args.download_char}' not found in index.")
    else:
        print("[*] No arguments provided. Running default scan...")
        scan_all_characters(max_workers=args.threads)


if __name__ == "__main__":
    main()
