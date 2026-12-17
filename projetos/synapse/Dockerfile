FROM node:22-alpine

ENV NODE_ENV=production \
    SYNAPSE_HOST=0.0.0.0 \
    SYNAPSE_PORT=8090 \
    SYNAPSE_DATA_DIR=/var/lib/synapse \
    SYNAPSE_DB_PATH=/var/lib/synapse/synapse.db \
    SYNAPSE_LOCAL_MODE=false

RUN addgroup -S synapse && adduser -S -G synapse synapse \
    && mkdir -p /app /var/lib/synapse \
    && chown -R synapse:synapse /app /var/lib/synapse

WORKDIR /app
COPY --chown=synapse:synapse package.json LICENSE README.md SECURITY.md ./
COPY --chown=synapse:synapse bin ./bin
COPY --chown=synapse:synapse sdk ./sdk
COPY --chown=synapse:synapse src ./src
COPY --chown=synapse:synapse public ./public

USER synapse
EXPOSE 8090
VOLUME ["/var/lib/synapse"]

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8090/healthz || exit 1

CMD ["node", "--no-warnings", "./src/index.mjs"]
