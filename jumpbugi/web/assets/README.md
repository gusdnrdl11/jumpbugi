# 웹 자산 구분

2026-12-29 웹0.5.0은 `audio/ambience/jumpbugi_{spring_rain,spring_cold,summer_rain,autumn_wind}.mp3`와 `audio/sfx/jumpbugi_{parry_flight,ice_slip}.mp3`를 사용합니다. 제공 원본과 동일한 6 MP3 합계248,732 bytes이며 편집/공개 재배포 권한을 사용자에게 확인받았습니다. 기존 `audio/sfx/parry.wav`는 웹에 올리지 않도록 `tools/fixtures/audio/parry-legacy.wav`로 원본 bytes를 보존했습니다. 생성 모델 상태나 중복 WAV는 새로 포함하지 않았습니다. [매핑·루프/페이드·실제 검사](../../docs/AUDIO_INTRO_RELEASE_2026-12-29.md)를 따릅니다.

실제 게임에서 쓰는 파일은 `manifest.json`, `parry/manifest.json`과 `src/app.js`·`seasonal-vfx.js`·`audio.js`의 경로를 기준으로 확인합니다. 이 폴더에 이미지가 있다는 이유만으로 게임에서 사용 중인 것은 아닙니다.

| 경로 | 용도 |
| --- | --- |
| `manifest.json`·`backgrounds/`·`player/`·`obstacles/` | 기존 배경·캐릭터·장애물 런타임 이미지와 충돌 마스크 |
| `parry/` | 실제 등딱지 기본 이미지·5개 회전 프레임·고정 마스크 manifest |
| `패링기본.png`·`패링회전.png` | 패링 런타임 자산 생성에 사용한 원본. `tools/prepare_parry_assets.py`로 처리하며 원본을 덮어쓰지 않음 |
| `앉기.png` | 사용자 작업 폴더에 남아 있던 참고 원본. 2026-12-29 최종 파일 정리에서 원래 경로·내용을 보존해 Git에 포함. 현재 게임에서 로드하거나 충돌/연출에 사용하지 않음 |
| `v2/runtime/` | 실제 계절 이벤트 PNG 9종 |
| `v2/`의 나머지 원본 | 계절 런타임 복사본을 준비할 때 보존한 원본 |
| `audio/` | 기존 인트로 음악·효과음. 재생·음소거 정책은 `src/audio.js`에서 관리 |

`앉기.png`는 644,457 bytes이며 보존 시 SHA256은 `61e25900c110306b20c7578ddec7772ad7c9965ee859d0213e058a96125253cb`입니다. 원본을 게임 동작에 연결하는 변경은 이번 파일 정리에 포함하지 않습니다. 상세 구현·검증·GitHub 반영 결과는 [패링 관리본](../../docs/PARRY.md)을 따릅니다.
