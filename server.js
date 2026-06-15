const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const mime = require('mime-types');

const app = express();

// ============================================================
// ⚙️  CONFIGURAÇÕES — edite aqui do jeito que quiser
// ============================================================
const CONFIG = {
  // Porta do servidor
  PORT: process.env.PORT || 3001,

  // Domínio base dos links gerados (troque pelo seu domínio real)
  // Exemplos: 'meusite.com', 'deployify.online', 'host.com.br'
  BASE_DOMAIN: process.env.BASE_DOMAIN || 'localhost:3001',

  // Protocolo: 'http' local, 'https' em produção
  PROTOCOL: process.env.PROTOCOL || 'http',

  // Subdomínio fixo antes do slug do projeto (deixe '' para desabilitar)
  // Exemplo: 'app' → link: app.meusite.com/projeto-abc123
  // Exemplo: '' → link: meusite.com/s/projeto-abc123
  SUBDOMAIN_PREFIX: process.env.SUBDOMAIN_PREFIX || '',

  // Pasta onde os sites ficam salvos no servidor
  SITES_DIR: process.env.SITES_DIR || path.join(__dirname, 'sites'),

  // Tamanho máximo por upload (em bytes). Padrão: 100MB
  MAX_UPLOAD_SIZE: parseInt(process.env.MAX_UPLOAD_SIZE) || 100 * 1024 * 1024,

  // Extensões de arquivo permitidas (null = todas)
  ALLOWED_EXTENSIONS: null,
};
// ============================================================

// Garante que a pasta de sites existe
if (!fs.existsSync(CONFIG.SITES_DIR)) {
  fs.mkdirSync(CONFIG.SITES_DIR, { recursive: true });
}

// Banco de dados simples em JSON
const DB_PATH = path.join(__dirname, 'db.json');
function loadDB() {
  if (!fs.existsSync(DB_PATH)) return { projects: [] };
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
}
function saveDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

// Gera o link público do projeto
function buildLink(slug) {
  const domain = CONFIG.BASE_DOMAIN;
  const proto = CONFIG.PROTOCOL;
  if (CONFIG.SUBDOMAIN_PREFIX) {
    return `${proto}://${CONFIG.SUBDOMAIN_PREFIX}.${domain}/s/${slug}`;
  }
  return `${proto}://${domain}/s/${slug}`;
}

// Middleware
app.use(cors());
app.use(express.json());

// Serve o frontend estático
app.use(express.static(path.join(__dirname, '../frontend/public')));

// Multer — armazenamento em memória para processar antes de salvar
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: CONFIG.MAX_UPLOAD_SIZE },
});

// ──────────────────────────────────────────────────────────────
// POST /api/deploy  — faz o deploy de um site
// ──────────────────────────────────────────────────────────────
app.post('/api/deploy', upload.array('files', 500), (req, res) => {
  try {
    const files = req.files;
    const projectName = (req.body.projectName || '').trim();
    const filePaths = req.body.filePaths; // array com caminho relativo de cada arquivo

    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
    }

    const db = loadDB();

    // Slug baseado no nome do projeto ou UUID
    const rawSlug = projectName
      ? projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
      : uuidv4().split('-')[0];

    // Garante slug único
    let slug = rawSlug;
    let counter = 1;
    while (db.projects.find(p => p.slug === slug)) {
      slug = `${rawSlug}-${counter++}`;
    }

    // Cria pasta do projeto
    const projectDir = path.join(CONFIG.SITES_DIR, slug);
    fs.mkdirSync(projectDir, { recursive: true });

    // Salva cada arquivo mantendo a estrutura de pastas
    const paths = Array.isArray(filePaths) ? filePaths : [filePaths];
    files.forEach((file, i) => {
      const relativePath = paths[i] || file.originalname;
      const destPath = path.join(projectDir, relativePath);
      const destDir = path.dirname(destPath);
      if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
      fs.writeFileSync(destPath, file.buffer);
    });

    // Salva no banco
    const project = {
      id: uuidv4(),
      slug,
      name: projectName || slug,
      link: buildLink(slug),
      files: files.length,
      size: files.reduce((acc, f) => acc + f.size, 0),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.projects.unshift(project);
    saveDB(db);

    res.json({ success: true, project });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao fazer deploy.' });
  }
});

// ──────────────────────────────────────────────────────────────
// GET /api/projects  — lista todos os projetos
// ──────────────────────────────────────────────────────────────
app.get('/api/projects', (req, res) => {
  const db = loadDB();
  res.json(db.projects);
});

// ──────────────────────────────────────────────────────────────
// DELETE /api/projects/:id  — deleta um projeto
// ──────────────────────────────────────────────────────────────
app.delete('/api/projects/:id', (req, res) => {
  const db = loadDB();
  const idx = db.projects.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Projeto não encontrado.' });

  const project = db.projects[idx];
  const projectDir = path.join(CONFIG.SITES_DIR, project.slug);
  if (fs.existsSync(projectDir)) fs.rmSync(projectDir, { recursive: true });

  db.projects.splice(idx, 1);
  saveDB(db);
  res.json({ success: true });
});

// ──────────────────────────────────────────────────────────────
// GET /api/projects/:id/files  — lista arquivos de um projeto
// ──────────────────────────────────────────────────────────────
app.get('/api/projects/:id/files', (req, res) => {
  const db = loadDB();
  const project = db.projects.find(p => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: 'Projeto não encontrado.' });

  const projectDir = path.join(CONFIG.SITES_DIR, project.slug);
  const fileList = [];
  function walk(dir, base = '') {
    if (!fs.existsSync(dir)) return;
    fs.readdirSync(dir).forEach(f => {
      const full = path.join(dir, f);
      const rel = base ? `${base}/${f}` : f;
      if (fs.statSync(full).isDirectory()) {
        walk(full, rel);
      } else {
        fileList.push({ name: rel, size: fs.statSync(full).size });
      }
    });
  }
  walk(projectDir);
  res.json(fileList);
});

// ──────────────────────────────────────────────────────────────
// GET /s/:slug/*  — serve o site hospedado
// ──────────────────────────────────────────────────────────────
app.get('/s/:slug', (req, res) => {
  const projectDir = path.join(CONFIG.SITES_DIR, req.params.slug);
  if (!fs.existsSync(projectDir)) return res.status(404).send('<h1>Site não encontrado.</h1>');
  const indexFile = path.join(projectDir, 'index.html');
  if (fs.existsSync(indexFile)) return res.sendFile(indexFile);
  // Se não tem index.html, mostra listagem
  const files = fs.readdirSync(projectDir);
  const links = files.map(f => `<li><a href="/s/${req.params.slug}/${f}">${f}</a></li>`).join('');
  res.send(`<!DOCTYPE html><html><body><h2>${req.params.slug}</h2><ul>${links}</ul></body></html>`);
});

app.get('/s/:slug/*', (req, res) => {
  const slug = req.params.slug;
  const filePath = req.params[0];
  const projectDir = path.join(CONFIG.SITES_DIR, slug);
  const fullPath = path.join(projectDir, filePath);

  if (!fullPath.startsWith(projectDir)) return res.status(403).send('Acesso negado.');
  if (!fs.existsSync(fullPath)) return res.status(404).send('Arquivo não encontrado.');

  const mimeType = mime.lookup(fullPath) || 'application/octet-stream';
  res.setHeader('Content-Type', mimeType);
  res.sendFile(fullPath);
});

// Fallback — serve o frontend para qualquer rota não mapeada
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/public/index.html'));
});

app.listen(CONFIG.PORT, () => {
  console.log(`\n🚀 Deployify rodando em ${CONFIG.PROTOCOL}://${CONFIG.BASE_DOMAIN}`);
  console.log(`   Pasta de sites: ${CONFIG.SITES_DIR}`);
  console.log(`   Porta: ${CONFIG.PORT}\n`);
});
