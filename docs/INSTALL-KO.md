# After Effects MCP Max 설치 가이드

이 문서는 기존 After Effects MCP를 보존하면서 `AfterEffectsMCPMax`를 나란히 설치하는 절차입니다. 먼저 새 서버와 Max 패널을 검증한 뒤 기존 항목을 끄세요.

## 1. 준비 사항

- macOS 또는 Windows
- Adobe After Effects 2022 이상
- Node.js 20 이상과 npm
- Git
- After Effects를 종료한 상태에서 패널 설치 권장

현재 열려 있는 실제 `.aep` 프로젝트에는 테스트하지 마세요. 설치 후 빈 프로젝트를 새로 만들어 확인합니다.

## 2. 저장소와 빌드

```bash
git clone https://github.com/keemyschmidt/AE-MCP-TEST.git
cd AE-MCP-TEST
git switch agent/after-effects-mcp-max
npm ci
npm run build
npm test
npm run doctor
```

`npm run doctor -- --json`은 같은 결과를 JSON으로 출력합니다. Node, 서버 번들, Max 패널, 브리지 디렉터리, After Effects 설치, raw script 상태, 허용 경로를 읽기 전용으로 점검합니다.

### Codex 데스크톱 번들 런타임을 사용할 때

Codex 작업 환경이 제공하는 Node와 패키지 매니저 경로는 앱 버전마다 달라질 수 있으므로 저장소에 절대 경로를 기록하지 마세요. Codex에게 “workspace dependencies를 불러오고 보고된 Node/패키지 매니저로 이 저장소를 빌드해 달라”고 요청한 뒤, 그 작업에서 보고된 경로만 사용합니다. 일반 사용자 설치에는 공개적으로 지원되는 Node.js 20+와 npm을 권장합니다.

## 3. 패널 설치

먼저 실제 복사 없이 목적지를 확인합니다.

```bash
npm run install-bridge -- --dry-run
```

여러 After Effects 버전 중 하나를 선택하려면:

```bash
npm run install-bridge -- --dry-run --version 2026
npm run install-bridge -- --version 2026
```

자동 탐지가 안 되면 ScriptUI Panels 디렉터리를 직접 지정합니다.

macOS 예시:

```bash
npm run install-bridge -- --target "/Applications/Adobe After Effects 2026/Scripts/ScriptUI Panels"
```

Windows PowerShell 예시:

```powershell
npm run install-bridge -- --target "C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\Scripts\ScriptUI Panels"
```

설치기는 `build/scripts/mcp-bridge-max.jsx` 하나만 복사하며 관리자 권한을 자동 요청하지 않습니다. 권한 오류가 나면 출력된 Source, Destination, 수동 복사 명령을 검토한 뒤 Finder/File Explorer 또는 사용자가 승인한 관리자 터미널에서 직접 실행하세요.

기존 `mcp-bridge-auto.jsx`는 삭제하거나 덮어쓰지 않습니다.

## 4. After Effects 설정

1. After Effects를 시작합니다.
2. macOS는 After Effects > Settings > Scripting & Expressions, Windows는 Edit > Preferences > Scripting & Expressions를 엽니다.
3. “Allow Scripts to Write Files and Access Network”를 켭니다. 이 프로젝트는 네트워크를 사용하지 않지만 브리지 JSON/PNG 파일 접근에 이 After Effects 권한이 필요합니다.
4. After Effects를 재시작합니다.
5. Window > `mcp-bridge-max.jsx`를 엽니다.
6. 패널에서 “Auto-run commands”가 켜져 있는지 확인합니다.

중요: `mcp-bridge-auto.jsx`와 `mcp-bridge-max.jsx`는 같은 기본 명령 파일을 감시합니다. 서버 등록은 나란히 유지할 수 있지만 두 패널을 동시에 Auto-run 상태로 열지 마세요.

## 5. Codex 등록

Codex 앱, CLI, IDE 확장은 같은 호스트의 `config.toml` MCP 설정을 공유합니다. 프로젝트 전용 설정은 신뢰된 저장소의 `.codex/config.toml`, 개인 전역 설정은 `~/.codex/config.toml`에 둡니다.

```bash
cp .codex/config.toml.example .codex/config.toml
```

복사한 파일에서 `/ABSOLUTE/PATH/TO/AE-MCP-TEST`와 허용 디렉터리를 실제 절대 경로로 바꿉니다. 프로젝트 설정은 저장소를 Codex에서 신뢰한 경우에만 로드됩니다.

CLI로 등록하려면 다음 형태를 사용합니다.

```bash
codex mcp add AfterEffectsMCPMax --env AE_MCP_ALLOWED_ROOTS=/ABSOLUTE/MEDIA:/ABSOLUTE/RENDERS -- node /ABSOLUTE/PATH/TO/AE-MCP-TEST/build/index.js
codex mcp list
```

Windows에서 `AE_MCP_ALLOWED_ROOTS` 구분자는 콜론이 아니라 세미콜론입니다. Codex 앱에서는 Settings > MCP servers > Add server > STDIO를 선택해 command `node`, args에 절대 `build/index.js` 경로를 넣고 Restart를 누를 수도 있습니다. 현재 Codex 형식은 [공식 MCP 문서](https://developers.openai.com/codex/mcp/)에서 확인할 수 있습니다.

## 6. Claude Code/Desktop와 Cursor 등록

```bash
cp .mcp.json.example .mcp.json
```

JSON의 절대 경로와 허용 루트를 수정합니다. Claude Code의 프로젝트 범위 `.mcp.json`은 처음 사용할 때 승인을 요구할 수 있습니다. CLI를 선호하면:

```bash
claude mcp add AfterEffectsMCPMax --scope project -- node /ABSOLUTE/PATH/TO/AE-MCP-TEST/build/index.js
claude mcp list
```

Cursor에서는 프로젝트의 `.cursor/mcp.json` 또는 MCP 설정 UI에 같은 `mcpServers` JSON을 넣습니다. 제품 UI와 위치가 바뀌면 [Claude Code MCP 문서](https://docs.anthropic.com/en/docs/claude-code/mcp)와 [Cursor MCP 문서](https://docs.cursor.com/context/model-context-protocol)를 우선 확인하세요.

## 7. 환경 변수

기본 설정은 안전한 값입니다.

- `AE_MCP_BRIDGE_DIR`: 명령/결과 JSON 디렉터리. 기본 `~/Documents/ae-mcp-bridge`.
- `AE_MCP_ALLOWED_ROOTS`: 파일 입력·출력을 허용할 절대 디렉터리 목록. macOS/Linux는 `:`, Windows는 `;`로 구분.
- `AE_MCP_MAX_IMAGE_BYTES`: MCP로 반환할 PNG 최대 바이트. 기본 10 MiB.
- `AE_MCP_ALLOW_UNSAFE_SCRIPT`: `1`일 때만 raw script 첫 번째 잠금 해제. 일반 설치에서는 설정하지 마세요.

raw script를 꼭 써야 할 때도 API 문서의 정확한 확인 문자열과 비어 있지 않은 사유가 추가로 필요합니다.

## 8. 빈 프로젝트 smoke test

1. After Effects에서 새 빈 프로젝트를 만듭니다.
2. Max 패널만 Auto-run으로 엽니다.
3. MCP 클라이언트를 재시작하고 `ae_health`의 `capabilities`, `ping`을 호출합니다.
4. `ae_project`의 `info`를 호출합니다.
5. `ae_composition.create`로 짧은 테스트 컴프를 만듭니다.
6. `ae_layer.create`로 텍스트 또는 shape 레이어를 만듭니다.
7. 허용된 렌더 디렉터리에 `ae_render.render_frame`을 실행하고 반환된 PNG를 직접 확인합니다.
8. 테스트 프로젝트를 저장하지 않고 닫습니다.

시각적 결과를 확인하기 전에는 실제 프로젝트 자동화가 성공했다고 간주하지 마세요.

## 9. 업데이트

```bash
git fetch origin
git switch agent/after-effects-mcp-max
git pull --ff-only
npm ci
npm run check
npm run install-bridge -- --dry-run
npm run install-bridge
npm run doctor
```

After Effects와 MCP 클라이언트를 재시작한 뒤 smoke test를 반복합니다.

## 10. 제거와 rollback

- MCP 설정에서 `AfterEffectsMCPMax`를 비활성화하거나 제거합니다.
- After Effects를 종료하고 설치된 `mcp-bridge-max.jsx`를 ScriptUI Panels 폴더에서 제거합니다.
- 기존 `AfterEffectsMCP` 설정을 다시 활성화하고 `mcp-bridge-auto.jsx`만 엽니다.
- `.aep` 파일 형식이나 프로젝트 데이터는 마이그레이션하지 않았으므로 프로젝트 rollback은 필요하지 않습니다.

세부 절차는 [MIGRATION.md](MIGRATION.md), 오류별 진단은 [TROUBLESHOOTING.md](TROUBLESHOOTING.md)를 참고하세요.
