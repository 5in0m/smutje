# Runs Smutje: interface and API in one unprivileged Node process on port 8080 (ADR-003, ADR-006).
FROM node:26.11.1-alpine
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY dist/ ./dist/
COPY dist-server/ ./dist-server/
ENV NODE_ENV=production SMUTJE_PORT=8080 SMUTJE_HOST=0.0.0.0 SMUTJE_DATA_DIR=/data SMUTJE_STATIC_DIR=/app/dist
USER node
VOLUME /data
EXPOSE 8080
CMD ["node", "dist-server/main.js"]
