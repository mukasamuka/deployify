# 🚀 Deployify — Hospedador de Sites Estáticos

Plataforma completa para hospedar sites estáticos com link público, igual ao Netlify/GitHub Pages.

---

## 📁 Estrutura do projeto

```
deployify/
├── backend/
│   ├── server.js       ← servidor principal (edite o CONFIG aqui)
│   ├── package.json
│   ├── sites/          ← criado automaticamente (sites hospedados)
│   └── db.json         ← criado automaticamente (banco de dados)
└── frontend/
    └── public/
        └── index.html  ← interface web completa
```

---

## ⚡ Instalação e uso

```bash
# 1. Entrar na pasta do backend
cd backend

# 2. Instalar dependências
npm install

# 3. Rodar em desenvolvimento
npm run dev

# 4. Acessar no navegador
# http://localhost:3001
```

---

## 🌐 Configurar seu próprio domínio

Edite o bloco `CONFIG` no início do `backend/server.js`:

```js
const CONFIG = {
  PORT: 3001,

  // 👇 Coloque seu domínio aqui
  BASE_DOMAIN: 'meusite.com',         // pode ser .com, .online, .com.br, etc.

  // 👇 'https' em produção, 'http' local
  PROTOCOL: 'https',

  // 👇 Subdomínio antes do link (deixe '' para desabilitar)
  // Com 'app' → links ficam: app.meusite.com/s/projeto
  // Com ''    → links ficam: meusite.com/s/projeto
  SUBDOMAIN_PREFIX: '',

  // Pasta onde os sites são salvos
  SITES_DIR: './sites',

  // Tamanho máximo por upload (bytes). Padrão: 100 MB
  MAX_UPLOAD_SIZE: 100 * 1024 * 1024,
};
```

Ou via **variáveis de ambiente** (sem alterar o código):

```bash
BASE_DOMAIN=meusite.online \
PROTOCOL=https \
PORT=3001 \
npm start
```

---

## ☁️ Deploy em produção

### Railway (gratuito)
```bash
npm install -g @railway/cli
railway login
railway init
railway up
# Defina as variáveis de ambiente no painel do Railway
```

### Render (gratuito)
- Conecte o repositório no painel do Render
- Root Directory: `backend`
- Build Command: `npm install`
- Start Command: `npm start`
- Adicione as variáveis de ambiente no painel

### VPS (DigitalOcean, Contabo, etc.)
```bash
# Instalar Node.js
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# Clonar/copiar o projeto
cd /var/deployify/backend
npm install

# Rodar com PM2 (mantém rodando sempre)
npm install -g pm2
BASE_DOMAIN=meusite.com PROTOCOL=https pm2 start server.js --name deployify
pm2 save
pm2 startup
```

### Nginx (proxy reverso com domínio próprio)
```nginx
server {
    server_name meusite.com;

    location / {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        client_max_body_size 200M;
    }

    # SSL — use o Certbot:
    # sudo certbot --nginx -d meusite.com
}
```

---

## 🔗 Como os links funcionam

Após o deploy, cada site recebe um link único:

```
http://localhost:3001/s/meu-projeto
```

Em produção com domínio próprio:
```
https://meusite.com/s/meu-projeto
https://app.meusite.online/s/meu-projeto
```

O slug (`meu-projeto`) é gerado automaticamente a partir do nome que você digitar. Se já existir um projeto com o mesmo nome, é adicionado um número ao final automaticamente.

---

## 🛠 API (para integrações)

| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/api/deploy` | Faz o deploy de um site |
| GET | `/api/projects` | Lista todos os projetos |
| DELETE | `/api/projects/:id` | Deleta um projeto |
| GET | `/api/projects/:id/files` | Lista arquivos de um projeto |
| GET | `/s/:slug/*` | Serve o site hospedado |

---

## 📝 Licença
MIT — use, modifique e distribua livremente.
