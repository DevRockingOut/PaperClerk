# One image per service, built from the whole workspace: core and the use
# cases are consumed as TypeScript source, so there is no separate build step.

FROM node:24-slim AS workspace
# Prisma's migration engine needs OpenSSL, which the slim image leaves out.
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/* \
  && npm install --global pnpm@12.23.0
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile

# API: migrate, load the saved eval runs into an empty database, then serve.
FROM workspace AS api
# With no ANTHROPIC_API_KEY, FakeProvider answers any sample or eval invoice
# uploaded under its original name (e.g. 001.pdf).
RUN mkdir /app/fake-answers \
  && cp samples/*.fake.json evals/invoice/*.fake.json /app/fake-answers/
ENV FAKE_ANSWERS_DIR=/app/fake-answers
EXPOSE 3000
CMD ["sh", "-c", "pnpm --filter @paperclerk/api exec prisma migrate deploy && pnpm seed-evals && exec pnpm --filter @paperclerk/api start"]

FROM workspace AS web-build
RUN pnpm --filter @paperclerk/web build

# Web: the built app behind nginx, which also proxies /api to the API.
FROM nginx:1.29-alpine AS web
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-build /app/apps/web/dist /usr/share/nginx/html
