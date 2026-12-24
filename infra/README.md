# 한성멋선(가칭) 인프라

AWS 서울 리전 배포 코드(Terraform). **문법 검증만 했고 실제로 배포한 적은 없다.**

CloudFront 주소 하나로 들어와서 화면은 S3, `/api/*`는 API Gateway → Lambda → DynamoDB로 간다. 영수증 사진은 비공개 S3에 있다.

## 배포

세 저장소를 같은 폴더에 나란히 받고, Terraform·AWS CLI·Node 24·zip을 설치한다.

```sh
cp example.tfvars prod.tfvars   # 프로필, 계정 번호, 구글 클라이언트 ID, 운영자 메일
VITE_OPERATOR_NAME="..." VITE_OPERATOR_CONTACT="..." ./deploy.sh prod.tfvars
```

`aws_account_id`가 프로필의 계정과 다르면 배포가 멈춘다. 나온 주소를 구글 로그인 클라이언트의 "승인된 자바스크립트 원본"에 넣어야 로그인이 된다.

## 행사 전에 볼 것

- 새 AWS 계정은 Lambda 동시 실행 한도가 10일 수 있다. Service Quotas에서 확인하고 낮으면 늘려 달라고 신청한다.
- 비용 알림 메일(5·20·50달러)의 구독 확인을 누른다.
- 상태 파일: 기본은 배포한 사람 컴퓨터에만 남고 로그인 비밀 값이 들어 있다. 저장소에 올리지 말고, 여럿이 배포할 거면 비공개 S3 backend로 옮긴다.
