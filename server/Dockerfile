# Image de l'API des rendez-vous (EN1.1). Construction : docker build -t garage-rabat-api .
FROM node:20-alpine

WORKDIR /app

# Dépendances de production seulement, installées depuis le verrou.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src

ENV NODE_ENV=production \
    PORT=3000

EXPOSE 3000

# Les secrets ne sont jamais copiés dans l'image : ils arrivent par l'environnement à l'exécution.
USER node

CMD ["node", "src/server.js"]
