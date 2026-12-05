"""한성런(현재 점프부기) 프로토타입 실행 파일."""
from pathlib import Path
import sys


# 실행 위치와 관계없이 상위 폴더의 게임 패키지를 찾는다.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

# 현재 메인과 이미지 설정을 사용하고, 이전 클래스 이름도 유지한다.
from jumpbugi.desktop_prototype.main import JumpBugi, main

HansungRun = JumpBugi


if __name__ == '__main__':
    main()
