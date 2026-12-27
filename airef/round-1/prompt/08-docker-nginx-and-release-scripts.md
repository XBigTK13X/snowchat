Read `airef/round-1/task/08-docker-nginx-and-release-scripts.md` and `design/agent.md` carefully, then execute every unchecked implementation and verification item.

Requirements:
- Create the lean `Dockerfile`, `docker/` configs (`debian.sources`, `nginx.conf`, `nginx.sh`, `snowchat-server.sh`, `supervisord-full.conf`, `uvicorn-log.yaml`), and `script/` dev helpers (`dev-first-setup.sh`, `dev-run-server.sh`).
- Follow all shell conventions strictly (no `${VAR:-default}` parameter expansion defaults, no comments in new scripts, executable permissions on all `.sh` files).
- Run all syntax checks, config validations, and the live server smoke test listed in the task file, fixing any failures until all pass.
- Update `airef/round-1/task/08-docker-nginx-and-release-scripts.md` to mark every completed item with `- [x]` before finishing.
