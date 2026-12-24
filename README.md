# 부기택시

총회 날 밤 귀가 택시비가 필요한 재학생과 도와줄 선배를 잇는 서비스. 아직 배포하지 않았다.

| 폴더 | 내용 |
|---|---|
| `frontend/` | 화면 (React + Vite) |
| `backend/` | API (AWS Lambda + DynamoDB + S3 Presigned URL) |
| `infra/` | AWS 서버리스 인프라 및 배포 자동화 (Terraform + Ansible) |

실행과 배포 방법은 각 폴더의 README에 있다. 백엔드에 남은 일은 [backend/TODO.md](backend/TODO.md)에 있다.

개인정보를 받을 때 지킬 법과 남은 일은 [docs/개인정보-법률-점검.md](docs/개인정보-법률-점검.md)에 있다.
