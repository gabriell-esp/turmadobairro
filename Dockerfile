# Imagem de produção do site Turma do Bairro
# Debian 13 (trixie): traz o libvips 8.16, necessário para compilar o sharp (veja o estágio "deps").
FROM node:22-trixie-slim AS base
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# O sharp (processa as fotos enviadas) vem pré-compilado e EXIGE CPU x86-64-v2 (SSSE3/SSE4.2/POPCNT).
# Em VMs com CPU virtual antiga o envio de fotos falha. Aqui ele é compilado na própria máquina contra o
# libvips do Debian (compilação genérica, roda em qualquer CPU x86-64). Fica numa pasta isolada para não mexer
# nas outras dependências; só a pasta do sharp é trocada. (0.33.5 = a versão que o libvips 8.16 suporta.)
ARG SHARP_VERSION=0.33.5
RUN apt-get update -y && apt-get install -y --no-install-recommends build-essential python3 pkg-config libvips-dev \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir /tmp/sb && cd /tmp/sb && npm init -y >/dev/null \
 && npm_config_build_from_source=true npm install --no-audit --no-fund "sharp@${SHARP_VERSION}" node-gyp node-addon-api@7.1.1 \
 && cd /app && rm -rf node_modules/sharp node_modules/@img/sharp-* \
 && cp -r /tmp/sb/node_modules/sharp node_modules/sharp \
 && mkdir node_modules/sharp/node_modules \
 && for d in @img/colour color color-string color-convert color-name simple-swizzle is-arrayish detect-libc semver; do \
      if [ -e "/tmp/sb/node_modules/$d" ]; then mkdir -p "node_modules/sharp/node_modules/$(dirname "$d")" && cp -r "/tmp/sb/node_modules/$d" "node_modules/sharp/node_modules/$d"; fi; \
    done \
 && rm -rf /tmp/sb /root/.npm /root/.cache \
 && node -e "require('sharp')({create:{width:8,height:8,channels:3,background:'#0a5ab0'}}).webp().toBuffer().then(b=>console.log('sharp OK',b.length))"

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# (o build baixa as fontes do Google Fonts: precisa de internet)
RUN npx prisma generate && npx next build

FROM base AS run
# biblioteca do libvips usada pelo sharp compilado acima
RUN apt-get update -y && apt-get install -y --no-install-recommends libvips42t64 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app ./
RUN mkdir -p storage/uploads && chown -R node:node /app/storage /app/.next
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# aplica migrations pendentes e sobe o servidor (exec: o Node recebe os sinais de parada)
CMD ["sh", "-c", "npx prisma migrate deploy && exec node node_modules/next/dist/bin/next start -p 3000"]
