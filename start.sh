#!/bin/bash
# ============================================================
# 🚀 DEPLOYIFY — Script de inicialização
# ============================================================
# Uso básico:
#   ./start.sh
#
# Com domínio próprio:
#   BASE_DOMAIN=meusite.com PROTOCOL=https ./start.sh
#
# Com porta diferente:
#   PORT=8080 ./start.sh
# ============================================================

cd "$(dirname "$0")/backend"

# Verifica Python
if ! command -v python3 &>/dev/null; then
  echo "❌ Python3 não encontrado. Instale com: sudo apt install python3"
  exit 1
fi

# Instala Flask se necessário
python3 -c "import flask" 2>/dev/null || {
  echo "📦 Instalando Flask..."
  pip3 install flask --break-system-packages -q
}

echo "🚀 Iniciando Deployify..."
python3 server.py
