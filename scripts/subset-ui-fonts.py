"""선택 실행. npm ci 후 저장소 루트에서 python3 scripts/subset-ui-fonts.py.

fontTools[woff]로 정적 화면 문구에 쓰이는 한글만 묶는다. 빌드에는 Python이
필요 없다. 사용자 입력과 빠진 글자는 globals.css에서 원본 글꼴로 대체한다.
"""

import re
import shutil
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont


SOURCE = Path("node_modules/@fontsource/ibm-plex-sans-kr")
TARGET = Path("src/app/fonts")
STYLES = {400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold"}


def make_weight(weight, style, characters):
    original = SOURCE / "files" / f"ibm-plex-sans-kr-korean-{weight}-normal.woff2"
    font = TTFont(original, recalcTimestamp=False)
    options = subset.Options()
    options.name_IDs = ["*"]
    cutter = subset.Subsetter(options=options)
    cutter.populate(text=characters)
    cutter.subset(font)

    # OFL의 예약 이름을 사용하지 않는다. 원 저작권과 라이선스는 보존한다.
    names = font["name"]
    family_ids = {1, 2, 3, 4, 6, 16, 17, 18, 21, 22, 25}
    names.names = [name for name in names.names if name.nameID not in family_ids]
    new_names = {
        1: "Trip UI KR",
        2: style,
        3: f"TripUIKR-{style}-1",
        4: f"Trip UI KR {style}",
        6: f"TripUIKR-{style}",
    }
    for name_id, value in new_names.items():
        names.setName(value, name_id, 3, 1, 0x409)

    output = TARGET / f"ui-{weight}.woff2"
    font.save(output)
    with TTFont(output) as check:
        assert set(check.getBestCmap()) == set(map(ord, characters))


def main():
    TARGET.mkdir(exist_ok=True)
    shutil.copyfile(SOURCE / "LICENSE", TARGET / "OFL.txt")
    pages = sorted(Path("src/app").rglob("*.tsx"))
    text = "".join(page.read_text(encoding="utf-8") for page in pages)
    content = re.sub(r"/\*.*?\*/|//[^\n]*", "", text, flags=re.S)
    characters = "".join(sorted(set(re.findall("[가-힣]", content))))
    for weight, style in STYLES.items():
        make_weight(weight, style, characters)


if __name__ == "__main__":
    main()
