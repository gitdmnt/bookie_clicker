.PHONY: frontend dev deploy test

frontend:
	cd frontend && bun install --frozen-lockfile && bun run build

# 1 プロセスでフロントと API を http://localhost:1430 に起動
dev: frontend
	cd apps/backend-web && wrangler dev --local

deploy: frontend
	cd apps/backend-web && wrangler deploy

test:
	cargo test --manifest-path apps/backend-web/Cargo.toml
	cd frontend && bun run test --run
