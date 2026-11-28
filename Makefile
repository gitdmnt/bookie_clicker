.PHONY: frontend dev deploy test

frontend:
	cd frontend && npm install && npm run build

# 1 プロセスでフロントと API を http://localhost:1430 に起動
dev: frontend
	cd apps/backend-web && wrangler dev --local

deploy: frontend
	cd apps/backend-web && wrangler deploy

test:
	cargo test --manifest-path apps/backend-web/Cargo.toml
	cd frontend && npx vitest run
