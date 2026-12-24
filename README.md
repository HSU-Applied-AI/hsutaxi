# 부기택시

총회에 오가는 택시비가 필요한 재학생과 도와줄 선배를 잇는 서비스.  
라이브 주소: **https://hsutaxi.site**

## 전체 인프라 아키텍처

![부기택시 전체 인프라 아키텍처](docs/images/infra-architecture.png)

상세 구성 설명과 운영 체크리스트는 [docs/인프라-아키텍처.md](docs/인프라-아키텍처.md)에 있다.

## 저장소 구조

| 폴더 | 내용 |
|---|---|
| `frontend/` | 화면 (React + Vite) |
| `backend/` | API (AWS Lambda + DynamoDB + S3 Presigned URL) |
| `infra/` | AWS 서버리스 인프라 및 배포 자동화 (Terraform + Ansible) |
| `docs/` | 인프라 아키텍처 및 개인정보·법률 점검 문서 |

실행과 배포 방법은 각 폴더의 README([frontend/README.md](frontend/README.md), [backend/README.md](backend/README.md), [infra/README.md](infra/README.md))에 있다. 백엔드에 남은 일은 [backend/TODO.md](backend/TODO.md)에 있다.

개인정보를 받을 때 지킬 법과 남은 일은 [docs/개인정보-법률-점검.md](docs/개인정보-법률-점검.md)에 있다.
