# After Effects MCP Max

Adobe After Effects를 Codex, ChatGPT 데스크톱, Claude Code/Desktop, Cursor 같은 MCP 클라이언트에서 제어하는 최대 확장판입니다. Dakkshin의 `after-effects-mcp`를 기준으로 요청 상관관계, 13개 도메인 도구, 렌더 프레임 검증, 안전 설치기와 진단기를 추가했습니다.

> 현재 자동 검증 범위는 TypeScript, 전송 프로토콜, 도구 등록, 입력 안전성, 설치기, 문서 및 ExtendScript 정적 계약입니다. 실제 After Effects UI 검증은 프로젝트 보호를 위해 설치 후 사용자가 빈 프로젝트에서 수행합니다.

## 핵심 기능

- Protocol V2 `requestId` 일치와 원자적 JSON 교체로 오래된 결과·동시 요청 혼선을 차단합니다.
- 프로젝트, 에셋, 컴포지션, 레이어, 속성, 애니메이션, 효과, 마스크, 마커, 렌더, 배치, 제한적 스크립트를 13개 `ae_*` 도구로 제공합니다.
- `ae_render.render_frame`은 현재 프레임을 PNG로 저장하고 MCP 이미지 콘텐츠로 반환할 수 있습니다.
- 파일 경로 허용 목록, 파괴적 작업의 `dryRun`, 중첩 배치 차단, raw script 이중 잠금을 제공합니다.
- 설치기는 자동으로 관리자 권한을 얻거나 외부 프로세스를 실행하지 않습니다.
- 기존 `AfterEffectsMCP`와 새 `AfterEffectsMCPMax`를 나란히 등록해 안전하게 전환할 수 있습니다.

## 빠른 설치

요구 사항은 After Effects 2022 이상, Node.js 20 이상, npm입니다.

```bash
git clone https://github.com/keemyschmidt/AE-MCP-TEST.git
cd AE-MCP-TEST
git switch agent/after-effects-mcp-max
npm ci
npm run check
npm run install-bridge -- --dry-run
npm run install-bridge
npm run doctor
```

그다음 After Effects에서 파일 접근 허용 설정을 켜고 재시작한 뒤 `Window > mcp-bridge-max.jsx`를 엽니다. 기존 `mcp-bridge-auto.jsx` 패널과 동시에 열지 마세요. 두 서버를 함께 등록할 수는 있지만, 명령을 처리하는 패널은 한 번에 하나만 활성화하는 것이 안전합니다.

전체 절차는 [한국어 설치 가이드](docs/INSTALL-KO.md), 영어는 [Installation guide](docs/INSTALL.md)를 참고하세요.

## MCP 설정

- Codex: 프로젝트의 `.codex/config.toml` 또는 전역 `~/.codex/config.toml`에 [예제](.codex/config.toml.example)를 복사합니다.
- Claude Code/Desktop·Cursor: [JSON 예제](.mcp.json.example)를 복사하고 절대 경로를 수정합니다.
- Codex 앱에서는 Settings > MCP servers > Add server에서 STDIO 서버로 같은 `node` 명령과 `build/index.js` 인수를 등록할 수도 있습니다.

모든 예제는 실제 사용자 경로 대신 자리표시자를 사용합니다. 경로와 파일 허용 범위는 각 컴퓨터에서 반드시 수정하세요.

## 도구 표면

| 도구 | 범위 |
|---|---|
| `ae_health` | 연결, capability, 최근 결과 |
| `ae_project` | 프로젝트 열기·저장·닫기·정보 |
| `ae_assets` | 가져오기·폴더·재연결·프록시 |
| `ae_composition` | 컴포지션 CRUD·활성화·프리컴프 |
| `ae_layer` | 일반 레이어 생성·수정·정렬·부모·매트 |
| `ae_property` | 일반 속성 읽기·쓰기·트리 탐색 |
| `ae_animation` | 키프레임·보간·ease·표현식·타임 리맵 |
| `ae_effect` | 효과·파라미터·프리셋·템플릿 |
| `ae_mask` | 마스크 CRUD |
| `ae_marker` | 컴프/레이어 마커 CRUD |
| `ae_render` | 렌더 큐·일시정지·프레임 PNG |
| `ae_batch` | 하나의 undo group에서 다중 작업 |
| `ae_script` | 명시적으로 잠금을 해제한 raw ExtendScript |

정확한 operation과 입력은 [API 가이드](docs/API.md)에 있습니다.

## 안전 기본값

- raw script는 기본 비활성화입니다.
- 파일 작업은 기본적으로 사용자의 Documents와 Movies 아래만 허용됩니다.
- 네트워크 요청, 텔레메트리, 자동 업데이트, 자동 권한 상승이 없습니다.
- 설치 전 `--dry-run`, 삭제·교체 전 도구의 `dryRun: true`를 권장합니다.
- 열려 있는 실제 작업 프로젝트 대신 빈 테스트 프로젝트에서 먼저 확인하세요.

## 브랜치

변경은 검토하기 쉽도록 `main` → `agent/transport-v2` → `agent/max-tool-surface` → `agent/install-docs` → `agent/after-effects-mcp-max` 순으로 쌓여 있습니다. 자세한 목적과 설치 대상은 [브랜치 가이드](docs/BRANCHES.md)에 있습니다.

## 문서

- [한국어 설치](docs/INSTALL-KO.md)
- [English installation](docs/INSTALL.md)
- [API](docs/API.md)
- [기존 버전에서 마이그레이션/rollback](docs/MIGRATION.md)
- [문제 해결](docs/TROUBLESHOOTING.md)
- [변경 내역](CHANGELOG.md)
- [제3자 고지](THIRD_PARTY_NOTICES.md)

## 라이선스와 출처

MIT 라이선스입니다. 업스트림 저작권과 조사한 저장소에 대한 고지는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 보존했습니다. 조사 저장소의 코드는 이 프로젝트에 복사하지 않았습니다.
