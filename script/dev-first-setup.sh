#! /bin/bash
set -eu
cd "$(dirname "$(realpath "$0")")/../web-server"
uv sync
cd ../expo
npx yarn install
