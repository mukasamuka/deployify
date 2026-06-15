import os, json, uuid, mimetypes, shutil
from pathlib import Path
from flask import Flask, request, jsonify, send_file, send_from_directory, abort

app = Flask(__name__, static_folder=None)

# ============================================================
# ⚙️  CONFIGURAÇÕES — edite aqui do jeito que quiser
# ============================================================
CONFIG = {
    "PORT":             int(os.environ.get("PORT", 3001)),
    "BASE_DOMAIN":      os.environ.get("BASE_DOMAIN", "localhost:3001"),
    "PROTOCOL":         os.environ.get("PROTOCOL", "http"),
    "SUBDOMAIN_PREFIX": os.environ.get("SUBDOMAIN_PREFIX", ""),
    "SITES_DIR":        Path(os.environ.get("SITES_DIR", Path(__file__).parent / "sites")),
    "MAX_UPLOAD_MB":    int(os.environ.get("MAX_UPLOAD_MB", 100)),
}
# ============================================================

CONFIG["SITES_DIR"].mkdir(parents=True, exist_ok=True)
DB_PATH   = Path(__file__).parent / "db.json"
FRONTEND  = Path(__file__).parent.parent / "frontend" / "public"

app.config["MAX_CONTENT_LENGTH"] = CONFIG["MAX_UPLOAD_MB"] * 1024 * 1024

def load_db():
    if not DB_PATH.exists():
        return {"projects": []}
    return json.loads(DB_PATH.read_text())

def save_db(data):
    DB_PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False))

def build_link(slug):
    proto  = CONFIG["PROTOCOL"]
    domain = CONFIG["BASE_DOMAIN"]
    prefix = CONFIG["SUBDOMAIN_PREFIX"]
    if prefix:
        return f"{proto}://{prefix}.{domain}/s/{slug}"
    return f"{proto}://{domain}/s/{slug}"

def format_slug(name):
    import re
    return re.sub(r"(^-|-$)", "", re.sub(r"[^a-z0-9]+", "-", name.lower()))

# ── Serve frontend ──────────────────────────────────────────
@app.route("/")
def index():
    return send_from_directory(str(FRONTEND), "index.html")

@app.route("/<path:filename>")
def static_files(filename):
    fp = FRONTEND / filename
    if fp.exists() and fp.is_file():
        return send_from_directory(str(FRONTEND), filename)
    return send_from_directory(str(FRONTEND), "index.html")

# ── POST /api/deploy ────────────────────────────────────────
@app.route("/api/deploy", methods=["POST"])
def deploy():
    files      = request.files.getlist("files")
    file_paths = request.form.getlist("filePaths")
    proj_name  = request.form.get("projectName", "").strip()

    if not files:
        return jsonify({"error": "Nenhum arquivo enviado."}), 400

    db = load_db()

    raw_slug = format_slug(proj_name) if proj_name else uuid.uuid4().hex[:8]
    slug, i  = raw_slug, 1
    existing = {p["slug"] for p in db["projects"]}
    while slug in existing:
        slug = f"{raw_slug}-{i}"; i += 1

    project_dir = CONFIG["SITES_DIR"] / slug
    project_dir.mkdir(parents=True, exist_ok=True)

    total_size = 0
    for idx, file in enumerate(files):
        rel = file_paths[idx] if idx < len(file_paths) else file.filename
        dest = project_dir / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        data = file.read()
        dest.write_bytes(data)
        total_size += len(data)

    project = {
        "id":        str(uuid.uuid4()),
        "slug":      slug,
        "name":      proj_name or slug,
        "link":      build_link(slug),
        "files":     len(files),
        "size":      total_size,
        "createdAt": __import__("datetime").datetime.utcnow().isoformat() + "Z",
        "updatedAt": __import__("datetime").datetime.utcnow().isoformat() + "Z",
    }
    db["projects"].insert(0, project)
    save_db(db)

    return jsonify({"success": True, "project": project})

# ── GET /api/projects ───────────────────────────────────────
@app.route("/api/projects")
def list_projects():
    return jsonify(load_db()["projects"])

# ── DELETE /api/projects/<id> ───────────────────────────────
@app.route("/api/projects/<pid>", methods=["DELETE"])
def delete_project(pid):
    db  = load_db()
    idx = next((i for i, p in enumerate(db["projects"]) if p["id"] == pid), None)
    if idx is None:
        return jsonify({"error": "Projeto não encontrado."}), 404
    proj = db["projects"].pop(idx)
    d    = CONFIG["SITES_DIR"] / proj["slug"]
    if d.exists():
        shutil.rmtree(d)
    save_db(db)
    return jsonify({"success": True})

# ── GET /api/projects/<id>/files ────────────────────────────
@app.route("/api/projects/<pid>/files")
def project_files(pid):
    db   = load_db()
    proj = next((p for p in db["projects"] if p["id"] == pid), None)
    if not proj:
        return jsonify({"error": "Não encontrado."}), 404
    base = CONFIG["SITES_DIR"] / proj["slug"]
    result = []
    for f in base.rglob("*"):
        if f.is_file():
            result.append({"name": str(f.relative_to(base)), "size": f.stat().st_size})
    return jsonify(result)

# ── GET /s/<slug>  —  serve o site hospedado ───────────────
@app.route("/s/<slug>")
@app.route("/s/<slug>/")
def serve_site_root(slug):
    project_dir = CONFIG["SITES_DIR"] / slug
    if not project_dir.exists():
        abort(404, "Site não encontrado.")
    index = project_dir / "index.html"
    if index.exists():
        return send_file(str(index))
    # Listagem simples
    files = [f.name for f in project_dir.iterdir() if f.is_file()]
    links = "".join(f'<li><a href="/s/{slug}/{f}">{f}</a></li>' for f in files)
    return f"<h2>{slug}</h2><ul>{links}</ul>"

@app.route("/s/<slug>/<path:filepath>")
def serve_site_file(slug, filepath):
    project_dir = CONFIG["SITES_DIR"] / slug
    full = (project_dir / filepath).resolve()
    # Segurança: evita path traversal
    if not str(full).startswith(str(project_dir.resolve())):
        abort(403)
    if not full.exists():
        abort(404)
    mime, _ = mimetypes.guess_type(str(full))
    return send_file(str(full), mimetype=mime or "application/octet-stream")

if __name__ == "__main__":
    print(f"\n🚀 Deployify rodando em {CONFIG['PROTOCOL']}://{CONFIG['BASE_DOMAIN']}")
    print(f"   Pasta de sites : {CONFIG['SITES_DIR']}")
    print(f"   Porta          : {CONFIG['PORT']}\n")
    app.run(host="0.0.0.0", port=CONFIG["PORT"], debug=False)
