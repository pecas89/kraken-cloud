# La página de Valentina para Cloud Run. Se construye desde valentina/, con directo/medios ya descifrado.
FROM node:22-slim
WORKDIR /app
COPY cabeza.js caracter.js memoria.js edificio.js pensar.js reflexion.js ./
COPY directo/package.json directo/package-lock.json directo/
RUN cd directo && npm ci --omit=dev --no-audit --no-fund
COPY directo/servidor.js directo/
COPY directo/web directo/web
COPY directo/medios directo/medios
RUN test -s directo/medios/habla.webm
USER node
ENV PORT=8080 NODE_ENV=production
CMD ["node", "directo/servidor.js"]
