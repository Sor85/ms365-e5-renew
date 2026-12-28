FROM --platform=$BUILDPLATFORM node:24-alpine AS frontend
WORKDIR /build/web
RUN npm install -g pnpm@10.33.2
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
COPY docs/help.md ../docs/help.md
RUN pnpm build

FROM --platform=$BUILDPLATFORM golang:1.27.5-alpine AS backend
WORKDIR /build
COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
COPY migrations ./migrations
COPY web/embed.go ./web/embed.go
COPY --from=frontend /build/web/dist ./web/dist
ARG TARGETOS TARGETARCH
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags='-s -w' -o /renew ./cmd/server

FROM alpine:3.23
RUN apk add --no-cache ca-certificates tzdata && mkdir /data && chown 65532:65532 /data
COPY --from=backend /renew /usr/local/bin/renew
ENV DATA_DIR=/data LISTEN_ADDR=:1069
USER 65532:65532
EXPOSE 1069
ENTRYPOINT ["/usr/local/bin/renew"]
