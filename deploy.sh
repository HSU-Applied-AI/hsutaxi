#!/usr/bin/env bash
# 세 저장소가 나란히 있는 폴더에서: ./deploy.sh prod.tfvars
# 바뀌는 내용을 먼저 보여 주고, yes를 입력해야 배포한다.
set -euo pipefail
cd "$(dirname "$0")"
vars=${1:?"쓰는 법: ./deploy.sh prod.tfvars"}
value() { sed -nE "s/^$1[[:space:]]*=[[:space:]]*\"([^\"]*)\".*/\1/p" "$vars"; }
profile=$(value aws_profile); client=$(value google_client_id)
: "${profile:?aws_profile이 비었습니다}" "${client:?google_client_id가 비었습니다}"
: "${VITE_OPERATOR_NAME:?화면에 나올 운영자 이름을 정해 주세요}" "${VITE_OPERATOR_CONTACT:?문의 받을 곳을 정해 주세요}"
back=../hansung-motsun-backend front=../hansung-motsun-frontend

(cd "$back" && npm ci && npm run typecheck && npm run build)
mkdir -p build && rm -f build/api.zip && zip -qj build/api.zip "$back/dist/index.mjs"
(cd "$front" && npm ci && VITE_GOOGLE_CLIENT_ID="$client" npm run build)

terraform init -input=false
terraform apply -var-file="$vars"

bucket=$(terraform output -raw web_bucket)
# 이름에 지문이 붙은 파일은 오래, 첫 화면은 매번 새로 받게 한다.
aws --profile "$profile" s3 sync "$front/dist" "s3://$bucket" --exclude index.html --cache-control "public,max-age=31536000,immutable"
aws --profile "$profile" s3 cp "$front/dist/index.html" "s3://$bucket/index.html" --cache-control "no-cache"
aws --profile "$profile" cloudfront create-invalidation --distribution-id "$(terraform output -raw distribution_id)" --paths "/index.html" "/" >/dev/null
echo "열린 주소: $(terraform output -raw url)"
