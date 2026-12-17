FROM node:22-alpine

ENV NODE_ENV=production \
    AEGIS_HOST=0.0.0.0 \
    AEGIS_PORT=8080 \
    AEGIS_DATA_DIR=/var/lib/aegis \
    AEGIS_DB_PATH=/var/lib/aegis/aegis.db \
    AEGIS_DEMO_MODE=false \
    AEGIS_ALLOW_LOOPBACK_SANDBOX=false

RUN addgroup -S aegis && adduser -S -G aegis aegis \
    && mkdir -p /app /var/lib/aegis \
    && chown -R aegis:aegis /app /var/lib/aegis

WORKDIR /app

COPY --chown=aegis:aegis package.json LICENSE README.md SECURITY.md ./
COPY --chown=aegis:aegis bin ./bin
COPY --chown=aegis:aegis sdk ./sdk
COPY --chown=aegis:aegis src ./src
COPY --chown=aegis:aegis public ./public

USER aegis

EXPOSE 8080

VOLUME ["/var/lib/aegis"]

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1

CMD ["node", "--no-warnings", "./src/index.mjs"]
