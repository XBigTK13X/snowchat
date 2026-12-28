FROM python:3.12-trixie

COPY docker/debian.sources /etc/apt/sources.list.d/debian.sources
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends supervisor nginx && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.11.6 /uv /uvx /bin/
COPY docker/nginx.conf /etc/nginx/nginx.conf

WORKDIR /app
COPY ./web-server /app
RUN rm -rf /app/.venv /app/.snowchat && uv sync --no-dev
COPY ./docker /app/docker
COPY ./script /app/script
COPY ./expo/dist /app/prod-frontend
RUN mkdir -p /app/logs /app/.snowchat

VOLUME ["/app/.snowchat"]
EXPOSE 13063 13064 13065
CMD ["/usr/bin/supervisord", "-c", "/app/docker/supervisord-full.conf"]
